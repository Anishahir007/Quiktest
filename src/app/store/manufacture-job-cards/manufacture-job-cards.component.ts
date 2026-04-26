import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  addDoc,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  limit,
  updateDoc
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

type JobStage = 'Cutting' | 'Dyeing' | 'Sublimation' | 'Embroidery' | 'Stitching' | 'Finishing' | 'Packing';
type JobStatus = 'Issued' | 'In-Progress' | 'Completed';
type Priority = 'Low' | 'Medium' | 'High';
type AgentType = 'Internal Unit' | 'External Vendor';

/** Process-wise production flow: issue unit vs receive unit (see business rules per stage). */
type FlowCompleteMode = 'received_matches_issued' | 'received_meets_planned';

interface ProcessFlowMeta {
  issueLabel: string;
  receiveLabel: string;
  sameUnit: boolean;
  trackShrinkage: boolean;
  completeWhen: FlowCompleteMode;
}

interface MaterialRow {
  id: string;
  materialName: string;
  unit?: string;
  stock?: number;
}

interface JobCardDoc {
  id: string;
  slipNumber: string;
  slipDate: string;
  salesOrderId: string;
  salesOrderNumber: string;
  styleId: string;
  styleNo: string;
  styleName?: string;
  jobStage: JobStage;
  location: string;
  priority: Priority;
  agentType: AgentType;
  agentId?: string;
  agentName?: string;
  karigarId?: string;
  karigarName?: string;
  allowedShrinkagePct?: number;
  extraFabricIssuedPct?: number;
  plannedQty: number;
  ratePerPiece: number;
  estLabourCost: number;
  uom: string;
  effectiveStartDate?: string;
  deliveryDeadline?: string;
  instructions?: string;
  issuedQty: number;
  receivedQty: number;
  wastageQty: number;
  status: JobStatus;
  source?: string;
  createdAt?: any;
}

interface IssueItemRow {
  materialId: string;
  materialName: string;
  partOf: string;
  quantity: number | null;
  uom: string;
}

@Component({
  selector: 'app-manufacture-job-cards',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './manufacture-job-cards.component.html',
  styleUrls: ['./manufacture-job-cards.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufactureJobCardsComponent implements OnInit {
  storeId = '';
  loading = true;
  isSamplingJobCardView = false;

  // Data
  jobCards: JobCardDoc[] = [];
  materials: MaterialRow[] = [];

  // UI state
  showIssueModal = false;
  showReceiveModal = false;
  activeJobCard: JobCardDoc | null = null;

  // Filters
  filterStage: 'All' | JobStage = 'All';
  filterStatus: 'All' | JobStatus = 'All';
  filterQuery = '';

  // Issue modal
  issueDate = new Date().toISOString().split('T')[0];
  /** Quantity issued *to the process* (lots/rolls/pieces per process flow), not material line totals. */
  issueProcessQty: number | null = null;
  issueModalRows: IssueItemRow[] = [
    { materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }
  ];

  // Receive modal
  receiveQty: number | null = null;
  wastageQty: number | null = null;
  receiveNote = '';

  readonly stages: JobStage[] = ['Cutting', 'Dyeing', 'Sublimation', 'Embroidery', 'Stitching', 'Finishing', 'Packing'];
  readonly statuses: JobStatus[] = ['Issued', 'In-Progress', 'Completed'];

  /** Per-stage Issue → Receive tracking (QC/Packing mapped to Packing). */
  getProcessFlowMeta(stage: JobStage): ProcessFlowMeta {
    switch (stage) {
      case 'Dyeing':
        return {
          issueLabel: 'Lot / Roll',
          receiveLabel: 'Lot / Roll',
          sameUnit: true,
          trackShrinkage: true,
          completeWhen: 'received_matches_issued'
        };
      case 'Embroidery':
      case 'Sublimation':
        return {
          issueLabel: 'Lot / Roll',
          receiveLabel: 'Lot / Roll',
          sameUnit: true,
          trackShrinkage: false,
          completeWhen: 'received_matches_issued'
        };
      case 'Cutting':
        return {
          issueLabel: 'Lot / Roll',
          receiveLabel: 'Pieces',
          sameUnit: false,
          trackShrinkage: false,
          completeWhen: 'received_meets_planned'
        };
      case 'Stitching':
      case 'Finishing':
        return {
          issueLabel: 'Pieces',
          receiveLabel: 'Pieces',
          sameUnit: true,
          trackShrinkage: false,
          completeWhen: 'received_matches_issued'
        };
      case 'Packing':
        return {
          issueLabel: 'Pieces',
          receiveLabel: 'Sets',
          sameUnit: false,
          trackShrinkage: false,
          completeWhen: 'received_meets_planned'
        };
      default:
        return {
          issueLabel: 'Units',
          receiveLabel: 'Units',
          sameUnit: true,
          trackShrinkage: false,
          completeWhen: 'received_matches_issued'
        };
    }
  }

  flowShortage(j: JobCardDoc): { title: string; value: number; unit: string } {
    const m = this.getProcessFlowMeta(j.jobStage);
    if (m.completeWhen === 'received_meets_planned') {
      const target = Number(j.plannedQty || 0);
      const gap = Math.max(0, target - Number(j.receivedQty || 0));
      return { title: 'Output gap (vs planned)', value: gap, unit: m.receiveLabel };
    }
    if (m.sameUnit) {
      const gap = Math.max(0, Number(j.issuedQty || 0) - Number(j.receivedQty || 0));
      return { title: 'Pending receive', value: gap, unit: m.receiveLabel };
    }
    return { title: 'Cross-unit flow', value: Math.max(0, Number(j.plannedQty || 0) - Number(j.receivedQty || 0)), unit: m.receiveLabel };
  }

  /** Cumulative shrinkage % for dyeing (issue vs receive in same UOM). Null if not applicable or no issue yet. */
  dyeingShrinkagePct(j: JobCardDoc): number | null {
    const m = this.getProcessFlowMeta(j.jobStage);
    if (!m.trackShrinkage) return null;
    const iss = Number(j.issuedQty || 0);
    if (iss <= 0) return null;
    const rec = Number(j.receivedQty || 0);
    return ((iss - rec) / iss) * 100;
  }

  /** Preview cumulative shrinkage after posting `additionalReceive` (Dyeing only). */
  previewDyeingShrinkage(j: JobCardDoc, additionalReceive: number | null): number | null {
    const m = this.getProcessFlowMeta(j.jobStage);
    if (!m.trackShrinkage) return null;
    const iss = Number(j.issuedQty || 0);
    if (iss <= 0) return null;
    const rec = Number(j.receivedQty || 0) + Math.max(0, Number(additionalReceive || 0));
    return ((iss - rec) / iss) * 100;
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.isSamplingJobCardView = this.router.url.includes('/manufacture-job-requirement');
    this.storeId = slug;
    this.bootstrap();
  }

  private bootstrap(): void {
    this.loadMaterials();
    this.loadJobCards();
  }

  private async loadJobCards(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
      const q = query(ref, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      this.jobCards = snap.docs.map(d => this.mapJobCard({ id: d.id, ...d.data() as any }));
      this.loading = false;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load job cards', 'error');
      this.loading = false;
    }
  }

  private mapJobCard(d: any): JobCardDoc {
    return {
      id: String(d['id']),
      slipNumber: String(d['slipNumber'] ?? ''),
      slipDate: String(d['slipDate'] ?? ''),
      salesOrderId: String(d['salesOrderId'] ?? ''),
      salesOrderNumber: String(d['salesOrderNumber'] ?? ''),
      styleId: String(d['styleId'] ?? ''),
      styleNo: String(d['styleNo'] ?? ''),
      styleName: String(d['styleName'] ?? ''),
      jobStage: (d['jobStage'] as JobStage) || 'Stitching',
      location: String(d['location'] ?? 'Main store'),
      priority: (d['priority'] as Priority) || 'Medium',
      agentType: (d['agentType'] as AgentType) || 'Internal Unit',
      agentId: d['agentId'] ? String(d['agentId']) : undefined,
      agentName: d['agentName'] ? String(d['agentName']) : undefined,
      karigarId: d['karigarId'] ? String(d['karigarId']) : undefined,
      karigarName: d['karigarName'] ? String(d['karigarName']) : undefined,
      allowedShrinkagePct: d['allowedShrinkagePct'] != null ? Number(d['allowedShrinkagePct']) : undefined,
      extraFabricIssuedPct: d['extraFabricIssuedPct'] != null ? Number(d['extraFabricIssuedPct']) : undefined,
      plannedQty: Number(d['plannedQty'] || 0),
      ratePerPiece: Number(d['ratePerPiece'] || 0),
      estLabourCost: Number(d['estLabourCost'] || 0),
      uom: String(d['uom'] ?? 'Meters'),
      effectiveStartDate: d['effectiveStartDate'] ? String(d['effectiveStartDate']) : undefined,
      deliveryDeadline: d['deliveryDeadline'] ? String(d['deliveryDeadline']) : undefined,
      instructions: d['instructions'] ? String(d['instructions']) : undefined,
      issuedQty: Number(d['issuedQty'] || 0),
      receivedQty: Number(d['receivedQty'] || 0),
      wastageQty: Number(d['wastageQty'] || 0),
      status: (d['status'] as JobStatus) || 'Issued',
      source: String(d['source'] ?? ''),
      createdAt: d['createdAt']
    };
  }

  private async loadMaterials(): Promise<void> {
    try {
      // Preferred source: Product Master -> Fabric Master (ACTIVE only).
      const fabricsRef = collection(this.firestore, `stores/${this.storeId}/manufactureMasterFabrics`);
      const fabricsSnap = await getDocs(query(fabricsRef, limit(300)));
      const fromFabricMaster = fabricsSnap.docs
        .map(d => {
          const data = d.data() as any;
          return {
            id: d.id,
            materialName: String(data['fabricName'] ?? data['itemName'] ?? data['materialName'] ?? data['name'] ?? '').trim(),
            unit: String(data['uom'] ?? data['unit'] ?? ''),
            stock: undefined as number | undefined,
            status: String(data['status'] ?? 'ACTIVE').toUpperCase()
          };
        })
        .filter((m) => !!m.materialName && m.status === 'ACTIVE')
        .map(({ id, materialName, unit, stock }) => ({ id, materialName, unit, stock }));

      if (fromFabricMaster.length > 0) {
        this.materials = fromFabricMaster;
        return;
      }

      // Manufacturer flow: prefer manufacture inventory items as material source.
      const invRef = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
      const invSnap = await getDocs(query(invRef, limit(200)));
      const fromInventory = invSnap.docs
        .map(d => {
          const data = d.data() as any;
          return {
            id: d.id,
            materialName: String(data['itemName'] ?? data['materialName'] ?? data['name'] ?? '').trim(),
            unit: String(data['unit'] ?? ''),
            stock: data['available'] != null ? Number(data['available']) : (data['stock'] != null ? Number(data['stock']) : undefined)
          };
        })
        .filter((m) => !!m.materialName);

      if (fromInventory.length > 0) {
        this.materials = fromInventory;
        return;
      }

      // Fallback for old stores that still use `materials` collection.
      const matRef = collection(this.firestore, `stores/${this.storeId}/materials`);
      const matSnap = await getDocs(query(matRef, limit(200)));
      this.materials = matSnap.docs.map(d => {
        const data = d.data() as any;
        return {
          id: d.id,
          materialName: String(data['materialName'] ?? data['name'] ?? '').trim(),
          unit: String(data['unit'] ?? ''),
          stock: data['stock'] != null ? Number(data['stock']) : undefined
        };
      });
    } catch (e) {
      console.error(e);
    }
  }

  get filteredJobCards(): JobCardDoc[] {
    let list = [...this.jobCards];
    if (this.isSamplingJobCardView) {
      list = list.filter((j) => (j.source || '').trim().toLowerCase() === 'sampling_job_card');
    }
    if (this.filterStage !== 'All') list = list.filter((j) => j.jobStage === this.filterStage);
    if (this.filterStatus !== 'All') list = list.filter((j) => j.status === this.filterStatus);
    if (this.filterQuery.trim()) {
      const q = this.filterQuery.trim().toLowerCase();
      list = list.filter((j) => (j.slipNumber || '').toLowerCase().includes(q) || (j.styleNo || '').toLowerCase().includes(q));
    }
    return list;
  }

  goToRaisePage(): void {
    if (this.isSamplingJobCardView && this.storeId) {
      void this.router.navigate(['/stores', this.storeId, 'manufacture-job-requirement', 'raise']);
      return;
    }
    // Use absolute navigation so Raise always opens as a dedicated routed page.
    if (this.storeId) {
      void this.router.navigate(['/stores', this.storeId, 'manufacture-job-cards', 'raise']);
      return;
    }
    void this.router.navigate(['raise'], { relativeTo: this.route });
  }

  addIssueModalRow(): void {
    this.issueModalRows.push({
      materialId: '',
      materialName: '',
      partOf: 'N/A',
      quantity: null,
      uom: '-- UNIT --'
    });
  }

  removeIssueModalRow(idx: number): void {
    if (this.issueModalRows.length <= 1) return;
    this.issueModalRows.splice(idx, 1);
  }

  onIssueModalMaterialPick(idx: number): void {
    const row = this.issueModalRows[idx];
    const m = this.materials.find((x) => x.id === row.materialId);
    row.materialName = m?.materialName || '';
    row.uom = m?.unit || row.uom;
  }

  openIssueModal(j: JobCardDoc): void {
    this.activeJobCard = j;
    this.issueDate = new Date().toISOString().split('T')[0];
    this.issueProcessQty = null;
    this.issueModalRows = [{ materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }];
    this.showIssueModal = true;
  }

  closeIssueModal(): void {
    this.showIssueModal = false;
    this.activeJobCard = null;
  }

  async confirmIssueMaterials(): Promise<void> {
    if (!this.storeId || !this.activeJobCard) return;
    const flow = this.getProcessFlowMeta(this.activeJobCard.jobStage);
    const processQty = Number(this.issueProcessQty || 0);
    if (processQty <= 0) {
      return this.toast.show(`Enter process issue qty (${flow.issueLabel})`, 'error');
    }

    const items = this.issueModalRows
      .filter((r) => r.materialId && Number(r.quantity || 0) > 0)
      .map((r) => ({
        materialId: r.materialId,
        materialName: r.materialName,
        partOf: r.partOf,
        quantity: Number(r.quantity || 0),
        uom: r.uom
      }));

    try {
      const issueRef = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}/issues`);
      await addDoc(issueRef, {
        issueDate: this.issueDate,
        processInputQty: processQty,
        processInputUnit: flow.issueLabel,
        items,
        createdAt: new Date()
      });

      const newIssued = Number(this.activeJobCard.issuedQty || 0) + processQty;
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}`), {
        issuedQty: newIssued,
        status: 'In-Progress'
      });

      this.toast.show('Issue logged (materials + process qty)', 'success');
      this.closeIssueModal();
      await this.loadJobCards();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to issue materials', 'error');
    }
  }

  openReceiveModal(j: JobCardDoc): void {
    this.activeJobCard = j;
    this.receiveQty = null;
    this.wastageQty = null;
    this.receiveNote = '';
    this.showReceiveModal = true;
  }

  closeReceiveModal(): void {
    this.showReceiveModal = false;
    this.activeJobCard = null;
  }

  async confirmReceiveOutput(): Promise<void> {
    if (!this.storeId || !this.activeJobCard) return;
    const qty = Number(this.receiveQty || 0);
    if (qty <= 0) return this.toast.show('Enter received qty', 'error');
    const wastage = Number(this.wastageQty || 0);
    const flow = this.getProcessFlowMeta(this.activeJobCard.jobStage);
    const issued = Number(this.activeJobCard.issuedQty || 0);
    const planned = Number(this.activeJobCard.plannedQty || 0);

    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}/receipts`);
      const newReceived = Number(this.activeJobCard.receivedQty || 0) + qty;
      let shrinkagePct: number | undefined;
      if (flow.trackShrinkage && issued > 0) {
        shrinkagePct = ((issued - newReceived) / issued) * 100;
      }
      await addDoc(ref, {
        qty,
        wastage,
        note: this.receiveNote,
        receiveUnit: flow.receiveLabel,
        shrinkagePct,
        createdAt: new Date()
      });

      const newWastage = Number(this.activeJobCard.wastageQty || 0) + wastage;

      let status: JobStatus = 'In-Progress';
      const infos: string[] = [];

      if (flow.completeWhen === 'received_matches_issued' && issued <= 0) {
        infos.push('Process issue qty is 0 — reconcile issue log if this receive is valid.');
      }

      if (flow.completeWhen === 'received_matches_issued') {
        if (issued > 0 && newReceived >= issued) status = 'Completed';
        if (issued > 0 && newReceived > issued) {
          infos.push(
            `Receive total (${newReceived}) exceeds issued (${issued}) ${flow.receiveLabel} — recorded; check splits or units.`
          );
        }
      } else {
        if (planned > 0 && newReceived >= planned) status = 'Completed';
        if (planned > 0 && newReceived > planned) {
          infos.push(
            `Receive total (${newReceived}) is above planned output (${planned}) ${flow.receiveLabel} — recorded.`
          );
        }
      }

      if (flow.trackShrinkage && this.activeJobCard.allowedShrinkagePct != null && shrinkagePct != null) {
        const allowed = Number(this.activeJobCard.allowedShrinkagePct);
        if (shrinkagePct - allowed > 0.0001) {
          infos.push(`Shrinkage ${shrinkagePct.toFixed(2)}% is above allowed ${allowed}% (after this receipt).`);
        }
      }

      await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}`), {
        receivedQty: newReceived,
        wastageQty: newWastage,
        status
      });

      this.toast.show('Output received', 'success');
      if (infos.length) {
        this.toast.show(infos.join(' '), 'info');
      }
      this.closeReceiveModal();
      await this.loadJobCards();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to receive output', 'error');
    }
  }

  /** Hide production actions once the card is completed; Issued jobs still need Issue Material first. */
  showIssueReceiveActions(j: JobCardDoc): boolean {
    return j.status !== 'Completed';
  }

  jobStageLabel(stage: JobStage): string {
    return String(stage || '').toUpperCase();
  }

  statusDisplay(s: JobStatus): string {
    switch (s) {
      case 'Completed':
        return 'COMPLETED';
      case 'In-Progress':
        return 'IN-PROGRESS';
      default:
        return 'ISSUED';
    }
  }

  statusPillClass(s: JobStatus): string {
    if (s === 'Completed') return 'is-done';
    if (s === 'In-Progress') return 'is-active';
    return 'is-issued';
  }

  priorityDisplay(p: Priority): string {
    return `${String(p || '').toUpperCase()} PRIORITY`;
  }

  priorityPillClass(p: Priority): string {
    if (p === 'High') return 'is-high';
    if (p === 'Medium') return 'is-medium';
    return 'is-low';
  }

  locationDisplay(loc: string): string {
    return (loc || '—').toUpperCase();
  }

  agentMetaLine(j: JobCardDoc): string {
    const tag = j.agentType === 'External Vendor' ? 'EXTERNAL' : 'INTERNAL';
    const name = (j.agentName || '').trim();
    if (!name) return `— (${tag})`;
    return `${name} (${tag})`;
  }

  /** Primary UOM label for metric tiles (matches card UOM). */
  metricUomDisplay(j: JobCardDoc): string {
    const u = String(j.uom || '').trim();
    if (!u) return '—';
    if (/^meters?$/i.test(u)) return 'METERS';
    if (/^pcs?$/i.test(u)) return 'PCS';
    return u.toUpperCase();
  }

  onEditJobCard(j: JobCardDoc): void {
    this.toast.show(`Edit ${j.slipNumber} — coming soon`, 'info');
  }

  onViewJobCard(j: JobCardDoc): void {
    this.toast.show(`View ${j.slipNumber} — coming soon`, 'info');
  }
}

