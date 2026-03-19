import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  addDoc,
  collection,
  collectionData,
  doc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where
} from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

type JobStage = 'Cutting' | 'Dyeing' | 'Sublimation' | 'Embroidery' | 'Stitching' | 'Finishing' | 'Packing';
type JobStatus = 'Issued' | 'In-Progress' | 'Completed';
type Priority = 'Low' | 'Medium' | 'High';
type AgentType = 'Internal Unit' | 'External Vendor';

interface SalesOrderStyle {
  sampleId: string;
  styleNo: string;
  sampleName?: string;
  totalQty: number;
}

interface SalesOrderRow {
  id: string;
  soNumber: string;
  buyerName: string;
  orderQty: number;
  styles: SalesOrderStyle[];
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

  // Data
  jobCards: JobCardDoc[] = [];
  salesOrders: SalesOrderRow[] = [];
  materials: MaterialRow[] = [];
  agents: any[] = [];
  karigars: any[] = [];
  locations: string[] = ['Main store'];

  // UI state
  showRaiseModal = false;
  showIssueModal = false;
  showReceiveModal = false;
  activeJobCard: JobCardDoc | null = null;

  // Filters
  filterStage: 'All' | JobStage = 'All';
  filterStatus: 'All' | JobStatus = 'All';
  filterQuery = '';

  // Raise Job Card form
  slipNumber = '';
  slipDate = new Date().toISOString().split('T')[0];
  selectedSalesOrderId = '';
  selectedStyleId = '';
  priority: Priority = 'Medium';
  jobStage: JobStage = 'Dyeing';
  location = 'Main store';
  agentType: AgentType = 'Internal Unit';
  agentId = '';
  karigarId = '';
  extraFabricIssuedPct: number | null = 0;
  allowedShrinkagePct: number | null = 0;
  plannedQty: number | null = 0;
  ratePerPiece: number | null = 0;
  uom = 'Meters';
  effectiveStartDate = new Date().toISOString().split('T')[0];
  deliveryDeadline = '';
  instructions = '';
  issueRows: IssueItemRow[] = [
    { materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }
  ];

  // Issue modal
  issueDate = new Date().toISOString().split('T')[0];
  issueModalRows: IssueItemRow[] = [
    { materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }
  ];

  // Receive modal
  receiveQty: number | null = null;
  wastageQty: number | null = null;
  receiveNote = '';

  readonly stages: JobStage[] = ['Cutting', 'Dyeing', 'Sublimation', 'Embroidery', 'Stitching', 'Finishing', 'Packing'];
  readonly statuses: JobStatus[] = ['Issued', 'In-Progress', 'Completed'];
  readonly priorities: Priority[] = ['Low', 'Medium', 'High'];

  constructor(
    private route: ActivatedRoute,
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
    this.storeId = slug;
    this.bootstrap();
  }

  private bootstrap(): void {
    this.loadSalesOrders();
    this.loadMaterials();
    this.loadAgentsAndKarigars();
    this.loadJobCards();
    this.generateSlipNumber();
  }

  private stripUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
  }

  private loadJobCards(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
    const q = query(ref, orderBy('createdAt', 'desc'));
    collectionData(q, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.jobCards = (rows || []).map((d) => this.mapJobCard(d));
        this.loading = false;
      },
      error: (e) => {
        console.error(e);
        this.toast.show('Failed to load job cards', 'error');
        this.loading = false;
      }
    });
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
      createdAt: d['createdAt']
    };
  }

  private loadSalesOrders(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.salesOrders = (rows || []).map((d) => ({
          id: String(d['id']),
          soNumber: String(d['soNumber'] ?? ''),
          buyerName: String(d['buyerName'] ?? d['buyerEntity'] ?? ''),
          orderQty: Number(d['orderQty'] || 0),
          styles: (d['styles'] || []).map((s: any) => ({
            sampleId: String(s['sampleId'] ?? ''),
            styleNo: String(s['styleNo'] ?? ''),
            sampleName: String(s['sampleName'] ?? ''),
            totalQty: Number(s['totalQty'] || 0)
          }))
        }));
      }
    });
  }

  private loadMaterials(): void {
    // Manufacturer flow: prefer manufacture inventory items as material source.
    const invRef = collection(this.firestore, `stores/${this.storeId}/manufactureInventoryItems`);
    collectionData(invRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        const fromInventory = (rows || [])
          .map((d: any) => ({
            id: String(d['id']),
            materialName: String(d['itemName'] ?? d['materialName'] ?? d['name'] ?? '').trim(),
            unit: String(d['unit'] ?? ''),
            stock: d['available'] != null ? Number(d['available']) : (d['stock'] != null ? Number(d['stock']) : undefined)
          }))
          .filter((m) => !!m.materialName);

        if (fromInventory.length > 0) {
          this.materials = fromInventory;
          return;
        }

        // Fallback for old stores that still use `materials` collection.
        const matRef = collection(this.firestore, `stores/${this.storeId}/materials`);
        collectionData(matRef, { idField: 'id' }).subscribe({
          next: (legacyRows: any[]) => {
            this.materials = (legacyRows || []).map((d: any) => ({
              id: String(d['id']),
              materialName: String(d['materialName'] ?? d['name'] ?? '').trim(),
              unit: String(d['unit'] ?? ''),
              stock: d['stock'] != null ? Number(d['stock']) : undefined
            }));
          }
        });
      }
    });
  }

  private async loadAgentsAndKarigars(): Promise<void> {
    try {
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      const [aSnap, kSnap] = await Promise.all([getDocs(agentsRef), getDocs(karigarsRef)]);
      this.agents = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.karigars = kSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.error(e);
    }
  }

  private async generateSlipNumber(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
      const q = query(ref, orderBy('slipNumber', 'desc'));
      const snap = await getDocs(q);
      let nextNum = 9001;
      if (!snap.empty) {
        const last = String(snap.docs[0].data()['slipNumber'] ?? '');
        const m = last.match(/SLIP-(\d+)/);
        if (m) nextNum = Number(m[1]) + 1;
      }
      this.slipNumber = `SLIP-${nextNum}`;
    } catch {
      this.slipNumber = `SLIP-${Date.now()}`;
    }
  }

  get filteredJobCards(): JobCardDoc[] {
    let list = [...this.jobCards];
    if (this.filterStage !== 'All') list = list.filter((j) => j.jobStage === this.filterStage);
    if (this.filterStatus !== 'All') list = list.filter((j) => j.status === this.filterStatus);
    if (this.filterQuery.trim()) {
      const q = this.filterQuery.trim().toLowerCase();
      list = list.filter((j) => (j.slipNumber || '').toLowerCase().includes(q) || (j.styleNo || '').toLowerCase().includes(q));
    }
    return list;
  }

  pendingQty(j: JobCardDoc): number {
    return Math.max(0, (Number(j.issuedQty || 0) - Number(j.receivedQty || 0)));
  }

  openRaiseModal(): void {
    this.showRaiseModal = true;
    this.resetRaiseForm();
  }

  closeRaiseModal(): void {
    this.showRaiseModal = false;
  }

  private resetRaiseForm(): void {
    this.slipDate = new Date().toISOString().split('T')[0];
    this.selectedSalesOrderId = '';
    this.selectedStyleId = '';
    this.priority = 'Medium';
    this.jobStage = 'Dyeing';
    this.location = 'Main store';
    this.agentType = 'Internal Unit';
    this.agentId = '';
    this.karigarId = '';
    this.extraFabricIssuedPct = 0;
    this.allowedShrinkagePct = 0;
    this.plannedQty = 0;
    this.ratePerPiece = 0;
    this.uom = 'Meters';
    this.effectiveStartDate = new Date().toISOString().split('T')[0];
    this.deliveryDeadline = '';
    this.instructions = '';
    this.issueRows = [{ materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }];
    this.generateSlipNumber();
  }

  get selectedSalesOrder(): SalesOrderRow | null {
    return this.salesOrders.find((s) => s.id === this.selectedSalesOrderId) ?? null;
  }

  onSalesOrderSelect(): void {
    this.selectedStyleId = '';
  }

  onStyleSelect(): void {
    const st = this.selectedSalesOrder?.styles.find((x) => x.sampleId === this.selectedStyleId);
    if (st) {
      this.plannedQty = st.totalQty;
    }
    this.calculateEstLabour();
  }

  calculateEstLabour(): void {
    const qty = Number(this.plannedQty || 0);
    const rate = Number(this.ratePerPiece || 0);
    // keep in sync with screenshots: est labour cost = qty * rate
    // store as number
  }

  get estLabourCost(): number {
    return (Number(this.plannedQty || 0) * Number(this.ratePerPiece || 0)) || 0;
  }

  addIssueRow(target: 'raise' | 'issue'): void {
    const row: IssueItemRow = { materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' };
    if (target === 'raise') this.issueRows.push(row);
    else this.issueModalRows.push(row);
  }

  removeIssueRow(target: 'raise' | 'issue', idx: number): void {
    const list = target === 'raise' ? this.issueRows : this.issueModalRows;
    if (list.length <= 1) return;
    list.splice(idx, 1);
  }

  onMaterialPick(target: 'raise' | 'issue', idx: number): void {
    const list = target === 'raise' ? this.issueRows : this.issueModalRows;
    const row = list[idx];
    const m = this.materials.find((x) => x.id === row.materialId);
    row.materialName = m?.materialName || '';
    row.uom = m?.unit || row.uom;
  }

  async confirmRaiseJobCard(): Promise<void> {
    if (!this.storeId) return;
    if (!this.selectedSalesOrderId) return this.toast.show('Select sales order', 'error');
    if (!this.selectedStyleId) return this.toast.show('Select style', 'error');
    if (!this.plannedQty || Number(this.plannedQty) <= 0) return this.toast.show('Enter planned qty', 'error');

    const so = this.selectedSalesOrder;
    const st = so?.styles.find((x) => x.sampleId === this.selectedStyleId);
    const agent = this.agents.find((a) => a.id === this.agentId);
    const karigar = this.karigars.find((k) => k.id === this.karigarId);

    const payload = this.stripUndefined({
      slipNumber: this.slipNumber,
      slipDate: this.slipDate,
      salesOrderId: this.selectedSalesOrderId,
      salesOrderNumber: so?.soNumber || '',
      styleId: this.selectedStyleId,
      styleNo: st?.styleNo || '',
      styleName: st?.sampleName || '',
      jobStage: this.jobStage,
      location: this.location,
      priority: this.priority,
      agentType: this.agentType,
      agentId: this.agentId || undefined,
      agentName: agent ? (agent.name || agent.fullName || '') : undefined,
      karigarId: this.karigarId || undefined,
      karigarName: karigar ? (karigar.fullName || karigar.name || '') : undefined,
      extraFabricIssuedPct: Number(this.extraFabricIssuedPct || 0),
      allowedShrinkagePct: Number(this.allowedShrinkagePct || 0),
      plannedQty: Number(this.plannedQty || 0),
      ratePerPiece: Number(this.ratePerPiece || 0),
      estLabourCost: this.estLabourCost,
      uom: this.uom,
      effectiveStartDate: this.effectiveStartDate,
      deliveryDeadline: this.deliveryDeadline || undefined,
      instructions: this.instructions || undefined,
      issuedQty: 0,
      receivedQty: 0,
      wastageQty: 0,
      status: 'Issued' as JobStatus,
      createdAt: new Date()
    });

    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
      const docRef = await addDoc(ref, payload);

      // Save initial material plan as subcollection (optional)
      const planned = this.issueRows
        .filter((r) => r.materialId && Number(r.quantity || 0) > 0)
        .map((r) => ({
          materialId: r.materialId,
          materialName: r.materialName,
          partOf: r.partOf,
          quantity: Number(r.quantity || 0),
          uom: r.uom,
          createdAt: new Date()
        }));
      if (planned.length) {
        const subRef = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${docRef.id}/plannedMaterials`);
        await Promise.all(planned.map((p) => addDoc(subRef, p)));
      }

      this.toast.show('Job card raised', 'success');
      this.showRaiseModal = false;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to raise job card', 'error');
    }
  }

  openIssueModal(j: JobCardDoc): void {
    this.activeJobCard = j;
    this.issueDate = new Date().toISOString().split('T')[0];
    this.issueModalRows = [{ materialId: '', materialName: '', partOf: 'N/A', quantity: null, uom: '-- UNIT --' }];
    this.showIssueModal = true;
  }

  closeIssueModal(): void {
    this.showIssueModal = false;
    this.activeJobCard = null;
  }

  async confirmIssueMaterials(): Promise<void> {
    if (!this.storeId || !this.activeJobCard) return;
    const items = this.issueModalRows
      .filter((r) => r.materialId && Number(r.quantity || 0) > 0)
      .map((r) => ({
        materialId: r.materialId,
        materialName: r.materialName,
        partOf: r.partOf,
        quantity: Number(r.quantity || 0),
        uom: r.uom
      }));
    if (!items.length) return this.toast.show('Add at least one material item', 'error');

    try {
      const issueRef = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}/issues`);
      await addDoc(issueRef, { issueDate: this.issueDate, items, createdAt: new Date() });

      // Increment issuedQty as simple proxy (optional). In real system this could be style-wise.
      const newIssued = Number(this.activeJobCard.issuedQty || 0) + Number(this.activeJobCard.plannedQty || 0);
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}`), {
        issuedQty: newIssued,
        status: 'In-Progress'
      });

      this.toast.show('Materials issued', 'success');
      this.closeIssueModal();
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

    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}/receipts`);
      await addDoc(ref, { qty, wastage, note: this.receiveNote, createdAt: new Date() });

      const newReceived = Number(this.activeJobCard.receivedQty || 0) + qty;
      const newWastage = Number(this.activeJobCard.wastageQty || 0) + wastage;
      const status: JobStatus = newReceived >= Number(this.activeJobCard.issuedQty || 0) ? 'Completed' : 'In-Progress';
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureJobCards/${this.activeJobCard.id}`), {
        receivedQty: newReceived,
        wastageQty: newWastage,
        status
      });

      this.toast.show('Output received', 'success');
      this.closeReceiveModal();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to receive output', 'error');
    }
  }
}

