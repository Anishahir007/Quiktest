import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, addDoc, collection, getDocs, limit, orderBy, query } from '@angular/fire/firestore';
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

interface RaiseIssueItemRow {
  materialId: string;
  materialName: string;
  partOf: string;
  processColour: string;
  quantity: number | null;
  uom: string;
}

interface SublimationSizeAllocation {
  xs: number | null;
  s: number | null;
  m: number | null;
  l: number | null;
  xl: number | null;
  xxl: number | null;
}

interface LotRollRow {
  lotNo: string;
  rolls: number | null;
}

@Component({
  selector: 'app-manufacture-job-card-raise',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './manufacture-job-card-raise.component.html',
  styleUrls: ['./manufacture-job-card-raise.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufactureJobCardRaiseComponent implements OnInit {
  storeId = '';
  saving = false;

  salesOrders: SalesOrderRow[] = [];
  materials: MaterialRow[] = [];
  agents: any[] = [];
  karigars: any[] = [];
  locations: string[] = ['Main store'];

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
  acceptQty: number | null = 0;
  rejectQty: number | null = 0;
  lotRollRows: LotRollRow[] = [
    { lotNo: 'L001', rolls: 0 }
  ];
  effectiveStartDate = new Date().toISOString().split('T')[0];
  deliveryDeadline = '';
  instructions = '';
  sublimationSizeAllocation: SublimationSizeAllocation = {
    xs: 0,
    s: 0,
    m: 0,
    l: 0,
    xl: 0,
    xxl: 0
  };
  issueRows: RaiseIssueItemRow[] = [
    {
      materialId: '',
      materialName: '',
      partOf: 'N/A',
      processColour: '',
      quantity: null,
      uom: '-- UNIT --'
    }
  ];

  readonly stages: JobStage[] = ['Cutting', 'Dyeing', 'Sublimation', 'Embroidery', 'Stitching', 'Finishing'];
  readonly priorities: Priority[] = ['Low', 'Medium', 'High'];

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
    this.storeId = slug;
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    await Promise.all([this.loadSalesOrders(), this.loadMaterials(), this.loadAgentsAndKarigars()]);
    await this.generateSlipNumber();
  }

  private stripUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
  }

  private async loadSalesOrders(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
      const snap = await getDocs(query(ref, limit(500)));
      this.salesOrders = snap.docs.map(d => {
        const data = d.data() as any;
        return {
          id: d.id,
          soNumber: String(data['soNumber'] ?? ''),
          buyerName: String(data['buyerName'] ?? data['buyerEntity'] ?? ''),
          orderQty: Number(data['orderQty'] || 0),
          styles: (data['styles'] || []).map((s: any) => ({
            sampleId: String(s['sampleId'] ?? ''),
            styleNo: String(s['styleNo'] ?? ''),
            sampleName: String(s['sampleName'] ?? ''),
            totalQty: Number(s['totalQty'] || 0)
          }))
        };
      });
    } catch (e) {
      console.error(e);
    }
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

  private async loadAgentsAndKarigars(): Promise<void> {
    try {
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      const [aSnap, kSnap] = await Promise.all([getDocs(query(agentsRef, limit(100))), getDocs(query(karigarsRef, limit(100)))]);
      this.agents = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.karigars = kSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.error(e);
    }
  }

  private async generateSlipNumber(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
      const q = query(ref, orderBy('slipNumber', 'desc'), limit(1));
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
  }

  onJobStageChange(): void {
    if (this.jobStage !== 'Sublimation') {
      this.resetSublimationSizeAllocation();
    }
  }

  get isSublimationStage(): boolean {
    return this.jobStage === 'Sublimation';
  }

  get showSizeAllocationTable(): boolean {
    return this.jobStage === 'Sublimation' || this.jobStage === 'Stitching';
  }

  get isLotRollUom(): boolean {
    return this.uom === 'Lots' || this.uom === 'Rolls';
  }

  get sublimationTotalQty(): number {
    const a = this.sublimationSizeAllocation;
    return Number(a.xs || 0) + Number(a.s || 0) + Number(a.m || 0) + Number(a.l || 0) + Number(a.xl || 0) + Number(a.xxl || 0);
  }

  private resetSublimationSizeAllocation(): void {
    this.sublimationSizeAllocation = {
      xs: 0,
      s: 0,
      m: 0,
      l: 0,
      xl: 0,
      xxl: 0
    };
  }

  get estLabourCost(): number {
    return (Number(this.plannedQty || 0) * Number(this.ratePerPiece || 0)) || 0;
  }

  onUomChange(): void {
    if (!this.isLotRollUom) {
      this.acceptQty = 0;
      this.rejectQty = 0;
      this.lotRollRows = [{ lotNo: 'L001', rolls: 0 }];
    }
  }

  addLotRollRow(): void {
    const next = this.lotRollRows.length + 1;
    const lotNo = `L${String(next).padStart(3, '0')}`;
    this.lotRollRows.push({ lotNo, rolls: 0 });
  }

  removeLotRollRow(idx: number): void {
    if (this.lotRollRows.length <= 1) return;
    this.lotRollRows.splice(idx, 1);
  }

  addIssueRow(): void {
    this.issueRows.push({
      materialId: '',
      materialName: '',
      partOf: 'N/A',
      processColour: '',
      quantity: null,
      uom: '-- UNIT --'
    });
  }

  removeIssueRow(idx: number): void {
    if (this.issueRows.length <= 1) return;
    this.issueRows.splice(idx, 1);
  }

  onMaterialPick(idx: number): void {
    const row = this.issueRows[idx];
    const m = this.materials.find((x) => x.id === row.materialId);
    row.materialName = m?.materialName || '';
    row.uom = m?.unit || row.uom;
  }

  cancel(): void {
    void this.router.navigate(['..'], { relativeTo: this.route });
  }

  async confirmRaiseJobCard(): Promise<void> {
    if (!this.storeId || this.saving) return;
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
      lotRollTracking: this.isLotRollUom
        ? {
            acceptQty: Number(this.acceptQty || 0),
            rejectQty: Number(this.rejectQty || 0),
            rows: this.lotRollRows
              .filter((x) => (x.lotNo || '').trim() || Number(x.rolls || 0) > 0)
              .map((x) => ({
                lotNo: (x.lotNo || '').trim(),
                rolls: Number(x.rolls || 0)
              }))
          }
        : undefined,
      effectiveStartDate: this.effectiveStartDate,
      deliveryDeadline: this.deliveryDeadline || undefined,
      instructions: this.instructions || undefined,
      sublimationSizeAllocation: this.jobStage === 'Sublimation'
        ? this.stripUndefined({
            xs: Number(this.sublimationSizeAllocation.xs || 0),
            s: Number(this.sublimationSizeAllocation.s || 0),
            m: Number(this.sublimationSizeAllocation.m || 0),
            l: Number(this.sublimationSizeAllocation.l || 0),
            xl: Number(this.sublimationSizeAllocation.xl || 0),
            xxl: Number(this.sublimationSizeAllocation.xxl || 0),
            total: this.sublimationTotalQty
          })
        : undefined,
      issuedQty: 0,
      receivedQty: 0,
      wastageQty: 0,
      status: 'Issued' as JobStatus,
      createdAt: new Date()
    });

    this.saving = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards`);
      const docRef = await addDoc(ref, payload);

      const planned = this.issueRows
        .filter((r) => r.materialId && Number(r.quantity || 0) > 0)
        .map((r) => ({
          materialId: r.materialId,
          materialName: r.materialName,
          partOf: r.partOf,
          processColour: (r.processColour || '').trim() || undefined,
          quantity: Number(r.quantity || 0),
          uom: r.uom,
          createdAt: new Date()
        }));
      if (planned.length) {
        const subRef = collection(this.firestore, `stores/${this.storeId}/manufactureJobCards/${docRef.id}/plannedMaterials`);
        await Promise.all(planned.map((p) => addDoc(subRef, p)));
      }

      this.toast.show('Job card raised', 'success');
      await this.router.navigate(['..'], { relativeTo: this.route });
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to raise job card', 'error');
    } finally {
      this.saving = false;
    }
  }
}
