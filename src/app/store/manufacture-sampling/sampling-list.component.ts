import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  addDoc,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  Timestamp,
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface MaterialEntry {
  id: string;
  name: string;
  details: string;
  uom: string;
  unitPrice: number;
  // If this row comes from Fabric Master dropdown
  fabricMasterId?: string;
}

export interface TimelineEvent {
  step: number;
  title: string;
  date: string;
  owner: string;
  description: string;
  status: 'completed' | 'in-progress' | 'pending';
}

export interface SizeBreakdownRow {
  sizeLabel: string;
  quantity: number;
}

export interface SampleRecord {
  id: string;
  styleNo: string;
  sampleName: string;
  sku: string;
  image: string;
  buyer: string;
  initiatedBy: string;
  cuttingQty: number;
  stitchingQty: number;
  patternInput: string;
  qcResult: string;
  feasibilityStatus: string;
  buyerStatus: string;
  fabrics: MaterialEntry[];
  trims: MaterialEntry[];
  accessories: MaterialEntry[];
  colours: string;
  sizeChart: string;
  sizeChartId: string | null;
  feasibility: 'Feasible' | 'Not Feasible' | 'Under Review';
  costEstimate: string;
  designApproval: 'Pending' | 'Approved' | 'Rejected';
  internalQC: 'Pass' | 'Fail' | 'Recheck';
  buyerComments: string;
  date: string;
  sizeBreakdown: SizeBreakdownRow[];
  totalQty: number;
  timeline: TimelineEvent[];
  createdAt?: Date;
  updatedAt?: Date;
  /** Optional fields from create wizard / extended form */
  category?: string;
  season?: string;
  targetPrice?: number;
  samplingEntryStatus?: string;
  productComponents?: { name: string; colour: string }[];
  workflowStage?: string;
  workflowStatus?: string;
  workflowTimeline?: any[];
}

interface WorkflowTimelineEntry {
  action?: string;
  byLabel?: string;
  note?: string;
  at?: any;
  createdAt?: any;
}

interface FabricMasterEntry {
  id: string;
  fabricCode: string;
  fabricName: string;
  color: string;
  fabricType: 'Woven' | 'Knit' | 'Other';
  composition: string;
  gsm: number;
  width: number;
  uom: string;
  status: 'ACTIVE' | 'INACTIVE';
}

const BASE_TIMELINE_META: { title: string; owner: string; description: string }[] = [
  { title: 'Style Created', owner: 'Merchandiser', description: 'Style created with buyer specs' },
  { title: 'Inputs Submitted', owner: 'Designer', description: 'Pattern and construction details submitted' },
  { title: 'Feasibility Review', owner: 'Production Head', description: 'Technical feasibility check' },
  { title: 'Sampling In Progress', owner: 'Sample Master', description: 'Prototype construction' },
  { title: 'Sample Q C', owner: 'QC Team', description: 'Internal quality inspection' },
  { title: 'Buyer Approval', owner: 'Buyer', description: 'Final buyer sign-off' },
];

function deriveTimeline(sample: Partial<SampleRecord>): TimelineEvent[] {
  const today = new Date().toISOString().split('T')[0].replace(/-/g, '/').split('/').reverse().join('/');
  return BASE_TIMELINE_META.map((meta, i) => {
    let status: 'completed' | 'in-progress' | 'pending' = 'pending';
    const step = i + 1;
    if (step <= 2) status = 'completed';
    if (step === 3) {
      if (sample.feasibility === 'Feasible') status = 'completed';
      else if (sample.feasibility === 'Under Review') status = 'in-progress';
    }
    if (step === 4) {
      if (sample.feasibility === 'Feasible')
        status = sample.internalQC === 'Pass' ? 'completed' : 'in-progress';
    }
    if (step === 5) {
      if (sample.internalQC === 'Pass') status = 'completed';
      else if (sample.internalQC === 'Recheck') status = 'in-progress';
    }
    if (step === 6) {
      if (sample.designApproval === 'Approved') status = 'completed';
      else if (sample.designApproval === 'Pending' && sample.internalQC === 'Pass') status = 'in-progress';
    }
    return {
      step,
      title: meta.title,
      date: today,
      owner: meta.owner,
      description: meta.description,
      status,
    };
  });
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

@Component({
  selector: 'app-sampling-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sampling-list.component.html',
  styleUrls: ['./sampling-list.component.css'],
})
export class SamplingListComponent implements OnInit {
  storeId = '';
  loading = false;
  samples: SampleRecord[] = [];
  selectedSample: SampleRecord | null = null;
  selectedSampleIds = new Set<string>();
  bulkStatusValue: 'Draft' | 'In Progress' | 'Submitted' = 'Draft';
  sizeCharts: { id: string; brandName: string; category: string; rows: { label: string; measurement: string }[] }[] = [];

  showModal = false;
  modalMode: 'create' | 'edit' | 'view' = 'create';
  saving = false;
  currentSample: Partial<SampleRecord> = {};
  isBreakdownOpen = true;

  showCostSheet = false;
  costSheetSample: SampleRecord | null = null;
  supposedQty = 1000;

  fabricMasters: FabricMasterEntry[] = [];

  uploadingImage = false;
  imagePreviewUrl = '';
  showTimelineModal = false;
  timelineSample: SampleRecord | null = null;
  canCreateSamplingEntry = true;
  @ViewChild('fileInput') fileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('costSheetPdfContent') costSheetPdfRef?: ElementRef<HTMLElement>;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private storage: Storage,
    private toast: ToastService,
    private authService: AuthService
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
    void this.resolveRolePermissions();
    this.loadSizeCharts();
    this.loadFabricMasters();
    this.loadSamples();
  }

  private normalizeRole(value: string | null | undefined): string {
    return String(value || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private isDesignerMasterRole(role: string): boolean {
    return role === 'designer master' || role === 'desinger master';
  }

  private isDesignerRole(role: string): boolean {
    return role === 'designer' || role === 'desinger';
  }

  private isProductionManagerRole(role: string): boolean {
    return role === 'production master' || role === 'production manager';
  }

  private isAdminRole(role: string): boolean {
    return role === 'admin' || role === 'administrator' || role.includes('admin');
  }

  private async resolveRolePermissions(): Promise<void> {
    try {
      const uid = await this.authService.getCurrentUserId();
      let role = this.normalizeRole(await this.authService.getCurrentUserRole());
      if (uid) {
        const rootUserSnap = await getDoc(doc(this.firestore, `Users/${uid}`));
        if (rootUserSnap.exists()) {
          const rootData = rootUserSnap.data() as any;
          const rootRole = this.normalizeRole(String(rootData?.['roleProfileName'] || rootData?.['role'] || rootData?.['userRole'] || ''));
          if (rootRole) role = rootRole;
        }
        const storeUserSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/users/${uid}`));
        if (storeUserSnap.exists()) {
          const data = storeUserSnap.data() as any;
          const storeRole = this.normalizeRole(String(data?.['roleProfileName'] || data?.['role'] || data?.['userRole'] || ''));
          if (storeRole) role = storeRole;
        }
      }
      // Create is allowed for Designer Master, Production Manager, and Admin panel users.
      this.canCreateSamplingEntry =
        this.isDesignerMasterRole(role) || this.isProductionManagerRole(role) || this.isAdminRole(role);
    } catch {
      this.canCreateSamplingEntry = false;
    }
  }

  private async loadFabricMasters(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureMasterFabrics`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.fabricMasters = (rows || []).map((d) => ({
        id: String(d.id),
        fabricCode: String(d.fabricCode ?? ''),
        fabricName: String(d.fabricName ?? ''),
        color: String(d.color ?? ''),
        fabricType: (String(d.fabricType ?? 'Woven') as any) || 'Woven',
        composition: String(d.composition ?? ''),
        gsm: Number(d.gsm || 0),
        width: Number(d.width || 0),
        uom: String(d.uom ?? 'METER'),
        status: (String(d.status ?? 'ACTIVE') as any) || 'ACTIVE',
      }));
      // If modal is open, sync dropdown selection from stored fabric names.
      this.syncFabricMasterIds();
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load fabric master', 'error');
    }
  }

  private syncFabricMasterIds(): void {
    if (!this.currentSample) return;
    const mastersByName = new Map<string, FabricMasterEntry>(
      this.fabricMasters.map((m) => [String(m.fabricName || '').toLowerCase(), m])
    );
    (this.currentSample.fabrics || []).forEach((f: MaterialEntry) => {
      if (f.fabricMasterId) return;
      const key = String(f.name || '').toLowerCase();
      if (!key) return;
      const master = mastersByName.get(key);
      if (!master) return;
      f.fabricMasterId = master.id;
      if (!f.uom) f.uom = master.uom || f.uom;
    });
  }

  onFabricMasterChange(rowId: string, masterId: string): void {
    if (this.modalMode === 'view') return;
    const row = (this.currentSample.fabrics || []).find((x: MaterialEntry) => x.id === rowId);
    if (!row) return;
    row.fabricMasterId = masterId;
    if (masterId) {
      const master = this.fabricMasters.find((m) => m.id === masterId);
      if (master) {
        row.name = master.fabricName;
        if (!row.uom) row.uom = master.uom || row.uom;
      }
    } else {
      row.name = '';
    }
    this.currentSample = { ...this.currentSample };
  }

  /** Returns true if the sample has at least one real identifier (not a placeholder). */
  private isRealSample(s: SampleRecord): boolean {
    const hasStyle = !!s.styleNo?.trim();
    const hasName = !!s.sampleName?.trim();
    return hasStyle || hasName;
  }

  async loadSamples(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      const mapped = rows.map((d) => this.mapDocToSample(d));
      this.samples = mapped
        .filter((s) => this.isRealSample(s))
        .sort((a, b) => {
          const aTime = a.updatedAt?.getTime() || a.createdAt?.getTime() || 0;
          const bTime = b.updatedAt?.getTime() || b.createdAt?.getTime() || 0;
          return bTime - aTime;
        });
      this.retainSelectedRowsAfterReload();
      if (!this.selectedSample && this.samples.length) this.selectedSample = this.samples[0];
      else if (this.selectedSample) {
        const match = this.samples.find((s) => s.id === this.selectedSample!.id);
        if (match) this.selectedSample = match;
      } else {
        this.selectedSample = null;
      }
      this.loading = false;
    } catch(e) {
      console.error(e);
      this.toast.show('Failed to load samples', 'error');
      this.loading = false;
    }
  }

  private mapDocToSample(d: any): SampleRecord {
    const created = d['createdAt']?.toDate?.() ?? d['createdAt'] ?? null;
    const updated = d['updatedAt']?.toDate?.() ?? d['updatedAt'] ?? null;
    const mapMat = (list: any[]): MaterialEntry[] =>
      (list || []).map((m: any) => ({
        id: m.id || genId(),
        name: String(m.name ?? ''),
        details: String(m.details ?? ''),
        uom: String(m.uom ?? ''),
        unitPrice: Number(m.unitPrice) || 0,
        fabricMasterId: m.fabricMasterId ? String(m.fabricMasterId) : undefined,
      }));
    const mapSize = (list: any[]): SizeBreakdownRow[] =>
      (list || []).map((r: any) => ({
        sizeLabel: String(r.sizeLabel ?? ''),
        quantity: Number(r.quantity) || 0,
      }));
    const sizeBreakdown = mapSize(d['sizeBreakdown'] || []);
    const totalQty = sizeBreakdown.reduce((s, r) => s + r.quantity, 0);
    const sample: SampleRecord = {
      id: d['id'],
      styleNo: String(d['styleNo'] ?? ''),
      sampleName: String(d['sampleName'] ?? ''),
      sku: String(d['sku'] ?? ''),
      image: String(d['image'] ?? ''),
      buyer: String(d['buyer'] ?? ''),
      initiatedBy: String(d['initiatedBy'] ?? ''),
      cuttingQty: Number(d['cuttingQty']) || 0,
      stitchingQty: Number(d['stitchingQty']) || 0,
      patternInput: String(d['patternInput'] ?? ''),
      qcResult: String(d['qcResult'] ?? ''),
      feasibilityStatus: String(d['feasibilityStatus'] ?? ''),
      buyerStatus: String(d['buyerStatus'] ?? ''),
      fabrics: mapMat(d['fabrics'] || []),
      trims: mapMat(d['trims'] || []),
      accessories: mapMat(d['accessories'] || []),
      colours: String(d['colours'] ?? ''),
      sizeChart: String(d['sizeChart'] ?? ''),
      sizeChartId: d['sizeChartId'] || null,
      feasibility: (d['feasibility'] as any) || 'Under Review',
      costEstimate: String(d['costEstimate'] ?? ''),
      designApproval: (d['designApproval'] as any) || 'Pending',
      internalQC: (d['internalQC'] as any) || 'Recheck',
      buyerComments: String(d['buyerComments'] ?? ''),
      date: String(d['date'] ?? ''),
      sizeBreakdown,
      totalQty,
      timeline: [],
      createdAt: created ? new Date(created) : undefined,
      updatedAt: updated ? new Date(updated) : undefined,
      category: d['category'] != null ? String(d['category']) : undefined,
      season: d['season'] != null ? String(d['season']) : undefined,
      targetPrice: d['targetPrice'] != null ? Number(d['targetPrice']) : undefined,
      samplingEntryStatus: d['samplingEntryStatus'] != null ? String(d['samplingEntryStatus']) : undefined,
      productComponents: Array.isArray(d['productComponents'])
        ? (d['productComponents'] as any[]).map((p) => ({
            name: String(p['name'] ?? ''),
            colour: String(p['colour'] ?? ''),
          }))
        : undefined,
      workflowStage: d['workflowStage'] != null ? String(d['workflowStage']) : undefined,
      workflowStatus: d['workflowStatus'] != null ? String(d['workflowStatus']) : undefined,
      workflowTimeline: Array.isArray(d['workflowTimeline']) ? d['workflowTimeline'] : undefined,
    };
    sample.timeline = deriveTimeline(sample);
    return sample;
  }

  getWorkflowStatusLabel(sample: SampleRecord): string {
    const stage = String(sample.workflowStage || '').toLowerCase();
    const status = String(sample.workflowStatus || '').toLowerCase();
    const timeline = Array.isArray(sample.workflowTimeline) ? sample.workflowTimeline : [];
    const lastAction = timeline.length ? String(timeline[timeline.length - 1]?.action || '').toLowerCase() : '';

    if (lastAction === 'submitted_for_designer_master' || status.includes('pending_designer_master')) {
      return 'BOM Approval Submitted';
    }
    if (lastAction === 'submitted_for_production_master' || status.includes('pending_production_master')) {
      return 'BOM Approved';
    }
    if (lastAction === 'submitted_for_founder' || status.includes('pending_founder')) {
      return 'Awaiting Founder Approval';
    }
    if (lastAction === 'final_approved' || stage === 'completed' || status === 'approved') {
      return 'Completed';
    }
    if (stage === 'color_update_requested' || status.includes('color_update')) {
      return 'Color Update Required';
    }
    if ((sample.samplingEntryStatus || '').trim()) return String(sample.samplingEntryStatus);
    if (sample.designApproval === 'Approved') return 'Completed';
    return 'In Progress';
  }

  getWorkflowStatusClass(sample: SampleRecord): 'done' | 'progress' {
    const label = this.getWorkflowStatusLabel(sample).toLowerCase();
    if (label === 'completed' || label === 'bom approved') return 'done';
    return 'progress';
  }

  goToCreateWizard(): void {
    if (!this.storeId) return;
    if (!this.canCreateSamplingEntry) {
      this.toast.show('Only Designer / Designer Master can create a new sample entry', 'error');
      return;
    }
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'create']);
  }

  goToTimelineTab(): void {
    if (!this.storeId) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'timeline']);
  }

  goToUpdateWizard(sample: SampleRecord): void {
    if (!this.storeId || !sample?.id) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'update', sample.id]);
  }

  async loadSizeCharts(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSizeCharts`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.sizeCharts = rows.map((d: any) => ({
        id: d['id'],
        brandName: String(d['brandName'] ?? ''),
        category: String(d['category'] ?? ''),
        rows: (d['rows'] || []).map((r: any) => ({
          label: String(r.label ?? '').trim(),
          measurement: String(r.measurement ?? '').trim(),
        })),
      }));
    } catch(e) { console.error(e); }
  }

  selectSample(sample: SampleRecord): void {
    this.selectedSample = sample;
  }

  private retainSelectedRowsAfterReload(): void {
    if (!this.selectedSampleIds.size) return;
    const valid = new Set(this.samples.map((s) => s.id));
    this.selectedSampleIds = new Set([...this.selectedSampleIds].filter((id) => valid.has(id)));
  }

  isRowSelected(sampleId: string): boolean {
    return this.selectedSampleIds.has(sampleId);
  }

  get isAllRowsSelected(): boolean {
    return this.samples.length > 0 && this.selectedSampleIds.size === this.samples.length;
  }

  toggleSelectAllRows(checked: boolean): void {
    if (!checked) {
      this.selectedSampleIds.clear();
      return;
    }
    this.selectedSampleIds = new Set(this.samples.map((s) => s.id));
  }

  toggleRowSelection(sampleId: string, checked: boolean): void {
    if (checked) {
      this.selectedSampleIds.add(sampleId);
    } else {
      this.selectedSampleIds.delete(sampleId);
    }
  }

  get selectedCount(): number {
    return this.selectedSampleIds.size;
  }

  async deleteSelectedRows(): Promise<void> {
    if (!this.storeId || !this.selectedSampleIds.size) return;
    const count = this.selectedSampleIds.size;
    const ok = window.confirm(`Delete ${count} selected sample(s)?`);
    if (!ok) return;
    try {
      const ids = [...this.selectedSampleIds];
      await Promise.all(ids.map((id) => deleteDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${id}`))));
      this.selectedSampleIds.clear();
      this.toast.show(`${count} sample(s) deleted`, 'success');
      await this.loadSamples();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to delete selected samples', 'error');
    }
  }

  async applyBulkStatusUpdate(): Promise<void> {
    if (!this.storeId || !this.selectedSampleIds.size) return;
    try {
      const ids = [...this.selectedSampleIds];
      const status = this.bulkStatusValue;
      await Promise.all(
        ids.map((id) =>
          setDoc(
            doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${id}`),
            { samplingEntryStatus: status, updatedAt: Timestamp.now() },
            { merge: true }
          )
        )
      );
      this.toast.show(`Status updated for ${ids.length} sample(s)`, 'success');
      await this.loadSamples();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to update selected samples', 'error');
    }
  }

  openModal(mode: 'create' | 'edit' | 'view', sample?: SampleRecord): void {
    this.modalMode = mode;
    if (sample) {
      this.currentSample = {
        ...sample,
        fabrics: sample.fabrics.map((f) => ({ ...f })),
        trims: sample.trims.map((t) => ({ ...t })),
        accessories: sample.accessories.map((a) => ({ ...a })),
        sizeBreakdown: sample.sizeBreakdown.map((r) => ({ ...r })),
      };
    } else {
      const defSize = this.getDefaultSizeBreakdown();
      this.currentSample = {
        styleNo: '',
        sampleName: '',
        sku: `SKU-${Math.floor(Math.random() * 9000) + 1000}`,
        buyer: '',
        initiatedBy: 'Admin User',
        fabrics: [{ id: genId(), name: '', details: '', uom: 'Meters', unitPrice: 0, fabricMasterId: '' }],
        trims: [{ id: genId(), name: '', details: '', uom: 'Pcs', unitPrice: 0 }],
        accessories: [{ id: genId(), name: '', details: '', uom: 'Pcs', unitPrice: 0 }],
        colours: '',
        sizeChart: '',
        sizeChartId: null,
        feasibility: 'Under Review',
        costEstimate: '',
        designApproval: 'Pending',
        internalQC: 'Recheck',
        buyerComments: '',
        image: '',
        cuttingQty: 0,
        stitchingQty: 0,
        patternInput: '',
        qcResult: 'Pending',
        feasibilityStatus: 'pending',
        buyerStatus: 'Buyer: pending',
        date: new Date().toISOString().split('T')[0],
        sizeBreakdown: defSize,
        totalQty: 0,
        timeline: [],
      };
    }
    this.syncFabricMasterIds();
    this.showModal = true;
  }

  getDefaultSizeBreakdown(): SizeBreakdownRow[] {
    const chart = this.sizeCharts.find((c) => c.id === this.currentSample.sizeChartId);
    if (chart?.rows?.length) return chart.rows.map((r) => ({ sizeLabel: r.label, quantity: 0 }));
    return [
      { sizeLabel: 'XS', quantity: 0 },
      { sizeLabel: 'S', quantity: 0 },
      { sizeLabel: 'M', quantity: 0 },
      { sizeLabel: 'L', quantity: 0 },
      { sizeLabel: 'XL', quantity: 0 },
      { sizeLabel: 'XXL', quantity: 0 },
    ];
  }

  /** Called when user selects a size chart; updates breakdown columns to match that chart. */
  onSizeChartChange(chartId: string | null): void {
    const chart = chartId ? this.sizeCharts.find((c) => c.id === chartId) : null;
    if (chart?.rows?.length) {
      const sizeChart = `${chart.brandName}${chart.category ? ' · ' + chart.category : ''}`;
      const sizeBreakdown = chart.rows.map((r) => ({ sizeLabel: (r.label && r.label.trim()) ? r.label.trim() : r.label, quantity: 0 }));
      this.currentSample = {
        ...this.currentSample,
        sizeChart,
        sizeChartId: chart.id,
        sizeBreakdown,
        totalQty: 0,
      };
    } else {
      const defaultSizes = [
        { sizeLabel: 'XS', quantity: 0 },
        { sizeLabel: 'S', quantity: 0 },
        { sizeLabel: 'M', quantity: 0 },
        { sizeLabel: 'L', quantity: 0 },
        { sizeLabel: 'XL', quantity: 0 },
        { sizeLabel: 'XXL', quantity: 0 },
      ];
      this.currentSample = {
        ...this.currentSample,
        sizeChart: '',
        sizeChartId: chartId || null,
        sizeBreakdown: defaultSizes,
        totalQty: 0,
      };
    }
  }

  onSizeChartSelect(): void {
    this.onSizeChartChange(this.currentSample.sizeChartId ?? null);
  }

  closeModal(): void {
    if (this.saving) return;
    this.showModal = false;
    this.closeImagePreview();
  }

  openImagePreview(url: string | null | undefined): void {
    const safe = String(url || '').trim();
    if (!safe) return;
    this.imagePreviewUrl = safe;
  }

  closeImagePreview(): void {
    this.imagePreviewUrl = '';
  }

  openWorkflowTimeline(sample: SampleRecord): void {
    this.goToTimelineModule(sample);
  }

  closeWorkflowTimeline(): void {
    this.showTimelineModal = false;
    this.timelineSample = null;
  }

  goToTimelineModule(sample: SampleRecord): void {
    if (!this.storeId || !sample?.id) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'timeline', sample.id]);
  }

  get timelineEntriesForUi(): WorkflowTimelineEntry[] {
    const list = Array.isArray(this.timelineSample?.workflowTimeline) ? [...this.timelineSample!.workflowTimeline] : [];
    list.sort((a: any, b: any) => this.timelineAtMs(b) - this.timelineAtMs(a));
    return list;
  }

  formatTimelineAt(entry: WorkflowTimelineEntry): string {
    const raw = entry?.at ?? entry?.createdAt ?? null;
    if (!raw) return '—';
    if (raw?.toDate && typeof raw.toDate === 'function') {
      const d = raw.toDate();
      return this.formatDateTime(d);
    }
    if (typeof raw === 'number') {
      return this.formatDateTime(new Date(raw));
    }
    if (typeof raw === 'string') {
      const dt = new Date(raw);
      if (!Number.isNaN(dt.getTime())) return this.formatDateTime(dt);
      return raw;
    }
    if (typeof raw === 'object' && typeof (raw as any).seconds === 'number') {
      return this.formatDateTime(new Date((raw as any).seconds * 1000));
    }
    return '—';
  }

  formatTimelineAction(action: string | null | undefined): string {
    const normalized = String(action || '').trim().toLowerCase();
    if (!normalized) return 'Updated';
    const map: Record<string, string> = {
      created: 'Sample Created',
      updated: 'Sample Updated',
      submitted_for_designer_master: 'Sent To Designer Master',
      submitted_for_production_master: 'Sent To Production Manager',
      submitted_for_founder: 'Sent To Founder',
      sent_for_updation: 'Send For Updation',
      color_update_requested: 'Color Update Requested',
      color_updated: 'Color Updated',
      final_approved: 'Final Approved',
      final_rejected: 'Final Rejected',
      draft_saved: 'Draft Saved',
    };
    if (map[normalized]) return map[normalized];
    return normalized
      .split('_')
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  }

  private formatDateTime(d: Date): string {
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }

  private timelineAtMs(entry: any): number {
    const raw = entry?.at ?? entry?.createdAt ?? null;
    if (!raw) return 0;
    if (raw?.toDate && typeof raw.toDate === 'function') return raw.toDate().getTime() || 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'string') {
      const dt = new Date(raw);
      return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
    }
    if (typeof raw === 'object' && typeof raw.seconds === 'number') return raw.seconds * 1000;
    return 0;
  }

  addMaterial(type: 'fabrics' | 'trims' | 'accessories'): void {
    const list = [...(this.currentSample[type] || [])];
    const uom = type === 'fabrics' ? 'Meters' : 'Pcs';
    list.push({ id: genId(), name: '', details: '', uom, unitPrice: 0, fabricMasterId: '' });
    this.currentSample = { ...this.currentSample, [type]: list };
  }

  removeMaterial(type: 'fabrics' | 'trims' | 'accessories', id: string): void {
    const list = (this.currentSample[type] || []).filter((m) => m.id !== id);
    this.currentSample = { ...this.currentSample, [type]: list };
  }

  updateMaterial(
    type: 'fabrics' | 'trims' | 'accessories',
    id: string,
    field: keyof MaterialEntry,
    val: string | number
  ): void {
    const list = (this.currentSample[type] || []).map((m) =>
      m.id === id ? { ...m, [field]: val } : m
    );
    this.currentSample = { ...this.currentSample, [type]: list };
  }

  updateSizeQty(index: number, val: number | string): void {
    const qty = Number(val) || 0;
    const breakdown = [...(this.currentSample.sizeBreakdown || [])];
    if (breakdown[index]) {
      breakdown[index] = { ...breakdown[index], quantity: qty };
      this.currentSample = {
        ...this.currentSample,
        sizeBreakdown: breakdown,
        totalQty: breakdown.reduce((s, r) => s + r.quantity, 0),
      };
    }
  }

  get aggregatedPcCost(): number {
    const sum = (list: MaterialEntry[]) =>
      list.reduce((a, c) => a + (parseFloat(c.details) || 0) * (c.unitPrice || 0), 0);
    return (
      sum(this.currentSample.fabrics || []) +
      sum(this.currentSample.trims || []) +
      sum(this.currentSample.accessories || [])
    );
  }

  triggerImageUpload(): void {
    this.fileInputRef?.nativeElement?.click();
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    this.uploadingImage = true;
    const path = `stores/${this.storeId}/sampling/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        this.currentSample = { ...this.currentSample, image: url };
        this.toast.show('Image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Upload failed', 'error');
      })
      .finally(() => {
        this.uploadingImage = false;
        input.value = '';
      });
  }

  removeCurrentSampleImage(): void {
    const currentImage = String(this.currentSample.image || '').trim();
    if (!currentImage) return;
    if (this.imagePreviewUrl === currentImage) this.closeImagePreview();
    this.currentSample = { ...this.currentSample, image: '' };
    this.toast.show('Image removed', 'info');
  }

  save(): void {
    if (this.modalMode === 'view') {
      this.closeModal();
      return;
    }
    if (!this.currentSample.styleNo?.trim() || !this.currentSample.sampleName?.trim()) {
      this.toast.show('Style Number and Sample Name are required', 'error');
      return;
    }

    // Fabrics: Material Name must come from Fabric Master (no manual option).
    const fabrics = (this.currentSample.fabrics || []) as MaterialEntry[];
    if (fabrics.length) {
      const anyMissing = fabrics.some((f) => !String(f.fabricMasterId || '').trim());
      if (anyMissing) {
        this.toast.show('Please select Fabric from Fabric Master for all fabric rows', 'error');
        return;
      }
    }
    const payload: any = {
      styleNo: this.currentSample.styleNo.trim(),
      sampleName: this.currentSample.sampleName.trim(),
      sku: (this.currentSample.sku || '').trim(),
      image: (this.currentSample.image || '').trim(),
      buyer: (this.currentSample.buyer || '').trim(),
      initiatedBy: this.currentSample.initiatedBy || 'Admin User',
      cuttingQty: Number(this.currentSample.cuttingQty) || 0,
      stitchingQty: Number(this.currentSample.stitchingQty) || 0,
      patternInput: (this.currentSample.patternInput || '').trim(),
      qcResult: (this.currentSample.qcResult || '').trim(),
      feasibilityStatus: (this.currentSample.feasibility || '').toLowerCase() || 'pending',
      buyerStatus: `Buyer: ${(this.currentSample.designApproval || 'pending').toLowerCase()}`,
      fabrics: this.currentSample.fabrics || [],
      trims: this.currentSample.trims || [],
      accessories: this.currentSample.accessories || [],
      colours: (this.currentSample.colours || '').trim(),
      sizeChart: (this.currentSample.sizeChart || '').trim(),
      sizeChartId: this.currentSample.sizeChartId || null,
      feasibility: this.currentSample.feasibility || 'Under Review',
      costEstimate: this.aggregatedPcCost.toFixed(2),
      designApproval: this.currentSample.designApproval || 'Pending',
      internalQC: this.currentSample.internalQC || 'Recheck',
      buyerComments: (this.currentSample.buyerComments || '').trim(),
      date: this.currentSample.date || new Date().toISOString().split('T')[0],
      sizeBreakdown: this.currentSample.sizeBreakdown || [],
      totalQty: this.currentSample.totalQty || 0,
      createdAt: Timestamp.now(),
    };

    // Firestore doesn't allow `undefined` values inside objects.
    const payloadToSave = this.stripUndefinedDeep(payload);
    this.saving = true;
    if (this.modalMode === 'create') {
      addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`), payloadToSave)
        .then(() => {
          this.toast.show('Sample created', 'success');
          this.closeModal();
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to create sample', 'error');
        })
        .finally(() => (this.saving = false));
    } else {
      const id = this.currentSample.id;
      if (!id) {
        this.saving = false;
        return;
      }
      delete payloadToSave.createdAt;
      setDoc(
        doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${id}`),
        payloadToSave,
        { merge: true }
      )
        .then(() => {
          this.toast.show('Sample updated', 'success');
          this.closeModal();
        })
        .catch((e) => {
          console.error(e);
          this.toast.show('Failed to update sample', 'error');
        })
        .finally(() => (this.saving = false));
    }
  }

  openCostSheet(): void {
    if (!this.selectedSample) return;
    this.costSheetSample = this.selectedSample;
    this.supposedQty = this.selectedSample.totalQty || 1000;
    this.showCostSheet = true;
  }

  closeCostSheet(): void {
    this.showCostSheet = false;
  }

  get costBreakdown(): {
    fabricCostPerPiece: number;
    trimCostPerPiece: number;
    accessoryCostPerPiece: number;
    materialCostPerPiece: number;
    cmCost: number;
    overheads: number;
    washCost: number;
    totalFactoryCostPerPiece: number;
    marginPerPiece: number;
    finalPricePerPiece: number;
  } | null {
    if (!this.costSheetSample) return null;
    const s = this.costSheetSample;
    const fabricCostPerPiece = s.fabrics.reduce(
      (a, f) => a + (parseFloat(f.details) || 0) * (f.unitPrice || 0),
      0
    );
    const trimCostPerPiece = s.trims.reduce(
      (a, t) => a + (parseFloat(t.details) || 0) * (t.unitPrice || 0),
      0
    );
    const accessoryCostPerPiece = (s.accessories || []).reduce(
      (a, x) => a + (parseFloat(x.details) || 0) * (x.unitPrice || 0),
      0
    );
    const materialCostPerPiece = fabricCostPerPiece + trimCostPerPiece + accessoryCostPerPiece;
    const cmCost = 1.5;
    const overheads = 0.45;
    const washCost = s.sampleName?.toLowerCase().includes('denim') ? 2.5 : 0.3;
    const totalFactoryCostPerPiece = materialCostPerPiece + cmCost + overheads + washCost;
    const marginPerPiece = totalFactoryCostPerPiece * 0.25;
    const finalPricePerPiece = totalFactoryCostPerPiece + marginPerPiece;
    return {
      fabricCostPerPiece,
      trimCostPerPiece,
      accessoryCostPerPiece,
      materialCostPerPiece,
      cmCost,
      overheads,
      washCost,
      totalFactoryCostPerPiece,
      marginPerPiece,
      finalPricePerPiece,
    };
  }

  async exportCostSheetPdf(): Promise<void> {
    if (!this.costSheetPdfRef?.nativeElement || !this.costSheetSample) return;
    try {
      const el = this.costSheetPdfRef.nativeElement;
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageW = pdf.internal.pageSize.getWidth();
      const imgH = (canvas.height * pageW) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pageW, imgH);
      const name = `Production-Cost-${this.costSheetSample.styleNo || 'Analysis'}-${Date.now()}.pdf`;
      pdf.save(name);
      this.toast.show('PDF exported', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to export PDF', 'error');
    }
  }

  approveBudget(): void {
    if (!this.costSheetSample || !this.costBreakdown) return;
    const approved = this.costBreakdown.finalPricePerPiece.toFixed(2);
    const docRef = doc(
      this.firestore,
      `stores/${this.storeId}/manufactureSamples/${this.costSheetSample.id}`
    );
    setDoc(
      docRef,
      { costEstimate: approved, feasibility: 'Feasible' },
      { merge: true }
    )
      .then(() => {
        this.toast.show(`Budget approved. Target unit cost set to ₹${approved}`, 'success');
        this.closeCostSheet();
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Failed to approve budget', 'error');
      });
  }

  getTimelineEvents(): TimelineEvent[] {
    return this.selectedSample?.timeline || [];
  }

  /** QC Result on card: prefer internalQC (Pass/Fail) so approved samples show Pass, not Pending; else qcResult text or Recheck/— */
  getQcResultDisplay(sample: SampleRecord): string {
    if (sample.internalQC === 'Pass') return 'Pass';
    if (sample.internalQC === 'Fail') return 'Fail';
    const text = sample.qcResult?.trim();
    if (text && text.toLowerCase() !== 'pending') return text;
    return sample.internalQC === 'Recheck' ? 'Recheck' : '—';
  }

  /** Use in template instead of parseFloat (Angular templates cannot call globals). */
  parseNum(val: string | number): number {
    return (typeof val === 'number' ? val : parseFloat(String(val))) || 0;
  }

  getLineTotal(details: string | number, unitPrice: number): number {
    return this.parseNum(details) * (Number(unitPrice) || 0);
  }

  getAggregatedQty(details: string | number, qty: number): number {
    return this.parseNum(details) * (Number(qty) || 0);
  }

  private stripUndefinedDeep<T>(value: T): T {
    if (value === undefined) return value;
    if (value === null) return value;

    if (Array.isArray(value)) {
      return value.map((v) => this.stripUndefinedDeep(v)) as unknown as T;
    }

    if (typeof value === 'object') {
      // Keep non-plain objects intact (e.g., Firestore Timestamp, Date)
      const proto = Object.getPrototypeOf(value);
      const isPlainObject = proto === Object.prototype || proto === null;
      if (!isPlainObject) return value;

      const out: any = {};
      for (const [k, v] of Object.entries(value as any)) {
        if (v === undefined) continue;
        out[k] = this.stripUndefinedDeep(v);
      }
      return out;
    }

    return value;
  }
}
