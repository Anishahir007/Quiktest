import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  addDoc,
  getDoc,
  setDoc,
  doc,
  query,
  limit,
  Timestamp,
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ToastService } from '../../services/toast.service';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

/** Mirrors sampling list material row shape for Firestore compatibility. */
export interface MaterialEntry {
  id: string;
  name: string;
  details: string;
  uom: string;
  unitPrice: number;
  fabricMasterId?: string;
}

export interface SizeBreakdownRow {
  sizeLabel: string;
  quantity: number;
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

interface ProductComponentRow {
  id: string;
  componentName: string;
  colour: string;
}

interface CustomStyleDetailRow {
  id: string;
  label: string;
  value: string;
}

interface RawMaterialCostRow {
  id: string;
  type: 'Fabric' | 'Trim' | 'Accessory' | 'Packaging' | 'Other';
  partComponent: string;
  materialName: string;
  usagePerPc: number;
  uom: string;
  extraFabricPct: number;
  rate: number;
}

interface ProcessCostRow {
  id: string;
  processName: string;
  costPerPc: number;
}

interface PriceListRow {
  id: string;
  grade: string;
  size: string;
  orderStart: number;
  orderEnd: number;
  sellingPrice: number;
}

type ApprovalState = 'APPROVED' | 'REJECTED' | 'REWORK';
type ProcessTab = 'pattern' | 'embroidery' | 'mockPunch' | 'jobCard';

interface MaterialsIssuedRow {
  id: string;
  materialName: string;
  quantity: number;
  uom: string;
}

interface ProcessCustomDetailRow {
  id: string;
  label: string;
  value: string;
}

type ProcessCustomDetailTarget = 'pattern' | 'embroidery' | 'mockPunch';

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

@Component({
  selector: 'app-sampling-create-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sampling-create-wizard.component.html',
  styleUrls: ['./sampling-create-wizard.component.css'],
})
export class SamplingCreateWizardComponent implements OnInit {
  storeId = '';
  currentStep = 1;
  updateSampleId = '';
  isUpdateMode = false;
  readonly steps = [
    { n: 1, label: 'Request' },
    { n: 2, label: 'Design' },
    { n: 3, label: 'Materials' },
    { n: 4, label: 'Process' },
    { n: 5, label: 'Finish' },
  ];

  saving = false;
  uploadingImage = false;
  uploadingDesignSketch = false;
  uploadingFinishedImage = false;
  uploadingPatternImage = false;
  uploadingEmbroideryImage = false;
  uploadingMockPunchImage = false;
  isBreakdownOpen = true;

  @ViewChild('fileInput') fileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('designSketchInput') designSketchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('finishedImageInput') finishedImageInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('patternImageInput') patternImageInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('embroideryImageInput') embroideryImageInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('mockPunchImageInput') mockPunchImageInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('stepPrintArea') stepPrintAreaRef?: ElementRef<HTMLElement>;

  sizeCharts: { id: string; brandName: string; category: string; rows: { label: string; measurement: string }[] }[] =
    [];
  fabricMasters: FabricMasterEntry[] = [];

  readonly categories = [
    'Women\'s Wear',
    'Men\'s Wear',
    'Kids',
    'Accessories',
    'Home Textile',
    'Other',
  ];

  readonly entryStatuses = ['Draft', 'In Progress', 'Submitted'];

  category = '';
  samplingEntryStatus = 'Draft';
  targetPrice: number | null = 0;
  season = '';

  styleNo = '';
  sampleName = '';
  initiatedBy = '';
  sku = '';
  buyer = '';
  image = '';
  colours = '';
  patternInput = '';
  designSketchUrl = '';
  finishedSampleImage = '';
  neckType = '';
  sleeveType = '';
  garmentLength = '';
  fitType = '';
  buyerComments = '';
  readonly qcResult = 'Pending';
  feasibility: 'Feasible' | 'Not Feasible' | 'Under Review' = 'Under Review';
  designApproval: 'Pending' | 'Approved' | 'Rejected' = 'Pending';
  internalQC: 'Pass' | 'Fail' | 'Recheck' = 'Recheck';

  sizeChart = '';
  sizeChartId: string | null = null;
  sizeBreakdown: SizeBreakdownRow[] = [];
  totalQty = 0;

  productComponents: ProductComponentRow[] = [{ id: genId(), componentName: '', colour: '' }];
  customStyleDetails: CustomStyleDetailRow[] = [];
  rawMaterialRows: RawMaterialCostRow[] = [
    {
      id: genId(),
      type: 'Fabric',
      partComponent: '',
      materialName: '',
      usagePerPc: 0,
      uom: 'Meters',
      extraFabricPct: 0,
      rate: 0,
    },
  ];
  processCostRows: ProcessCostRow[] = [];
  priceListRows: PriceListRow[] = [];
  activeProcessTab: ProcessTab = 'pattern';
  patternImage = '';
  patternDetails = '';
  patternApproval: ApprovalState = 'APPROVED';
  embroideryImage = '';
  embroideryDetails = '';
  embroideryApproval: ApprovalState = 'APPROVED';
  mockPunchImage = '';
  mockPunchDetails = '';
  mockPunchApproval: ApprovalState = 'APPROVED';
  jobCardStatus = 'Draft';
  jobSlipNumber = '';
  jobSlipDate = '';
  jobPriority: 'Low' | 'Medium' | 'High' = 'Medium';
  jobAssignedProcess = 'Stitching';
  jobAgentType = 'Internal';
  jobAgentName = '';
  fabricGsm: number | null = null;
  fabricWidth: number | null = null;
  jobEstLabourCost: number | null = 0;
  materialsIssuedRows: MaterialsIssuedRow[] = [];
  jobSpecialInstructions = '';
  patternCustomDetails: ProcessCustomDetailRow[] = [];
  embroideryCustomDetails: ProcessCustomDetailRow[] = [];
  mockPunchCustomDetails: ProcessCustomDetailRow[] = [];

  fabrics: MaterialEntry[] = [
    { id: genId(), name: '', details: '', uom: 'Meters', unitPrice: 0, fabricMasterId: '' },
  ];
  trims: MaterialEntry[] = [{ id: genId(), name: '', details: '', uom: 'Pcs', unitPrice: 0 }];
  accessories: MaterialEntry[] = [{ id: genId(), name: '', details: '', uom: 'Pcs', unitPrice: 0 }];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private storage: Storage,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.storeId = this.resolveStoreSlug();
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.regenerateStyleCode();
    this.jobSlipDate = new Date().toISOString().split('T')[0];
    this.sku = `SKU-${Math.floor(Math.random() * 9000) + 1000}`;
    this.loadSizeCharts();
    this.loadFabricMasters();

    const sampleId = this.route.snapshot.paramMap.get('id');
    if (sampleId) {
      this.isUpdateMode = true;
      this.updateSampleId = sampleId;
      this.currentStep = 5;
      this.loadSampleForUpdate(sampleId);
    }
  }

  private async loadSampleForUpdate(sampleId: string): Promise<void> {
    if (!this.storeId) return;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${sampleId}`));
      if (!snap.exists()) {
        this.toast.show('Sample not found', 'error');
        this.goBackToList();
        return;
      }
      const d = snap.data() as any;
      this.styleNo = String(d['styleNo'] ?? this.styleNo);
      this.sampleName = String(d['sampleName'] ?? this.sampleName);
      this.sku = String(d['sku'] ?? this.sku);
      this.buyer = String(d['buyer'] ?? this.buyer);
      this.initiatedBy = String(d['initiatedBy'] ?? this.initiatedBy);
      this.image = String(d['image'] ?? this.image);
      this.designSketchUrl = String(d['designSketch'] ?? '');
      this.finishedSampleImage = String(d['finishedSampleImage'] ?? '');
      this.patternInput = String(d['patternInput'] ?? '');
      this.patternImage = String(d['patternImage'] ?? '');
      this.patternDetails = String(d['patternDetails'] ?? '');
      this.patternApproval = (String(d['patternApproval'] ?? 'APPROVED') as ApprovalState);
      this.embroideryImage = String(d['embroideryImage'] ?? '');
      this.embroideryDetails = String(d['embroideryDetails'] ?? '');
      this.embroideryApproval = (String(d['embroideryApproval'] ?? 'APPROVED') as ApprovalState);
      this.mockPunchImage = String(d['mockPunchImage'] ?? '');
      this.mockPunchDetails = String(d['mockPunchDetails'] ?? '');
      this.mockPunchApproval = (String(d['mockPunchApproval'] ?? 'APPROVED') as ApprovalState);
      this.neckType = String(d['neckType'] ?? '');
      this.sleeveType = String(d['sleeveType'] ?? '');
      this.garmentLength = String(d['garmentLength'] ?? '');
      this.fitType = String(d['fitType'] ?? '');
      this.buyerComments = String(d['buyerComments'] ?? '');
      this.feasibility = (d['feasibility'] as any) || 'Under Review';
      this.designApproval = (d['designApproval'] as any) || 'Pending';
      this.internalQC = (d['internalQC'] as any) || 'Recheck';
      this.category = String(d['category'] ?? this.category);
      this.samplingEntryStatus = String(d['samplingEntryStatus'] ?? this.samplingEntryStatus);
      this.season = String(d['season'] ?? this.season);
      this.targetPrice = d['targetPrice'] != null ? Number(d['targetPrice']) : this.targetPrice;
      this.sizeChart = String(d['sizeChart'] ?? this.sizeChart);
      this.sizeChartId = d['sizeChartId'] ?? this.sizeChartId;
      this.sizeBreakdown = Array.isArray(d['sizeBreakdown']) ? d['sizeBreakdown'] : this.sizeBreakdown;
      this.totalQty = Number(d['totalQty'] || this.totalQty);
      const processCustomDetails = Array.isArray(d['processCustomDetails']) ? d['processCustomDetails'] : [];
      const patternCustomDetails = Array.isArray(d['patternCustomDetails']) ? d['patternCustomDetails'] : processCustomDetails;
      const embroideryCustomDetails = Array.isArray(d['embroideryCustomDetails']) ? d['embroideryCustomDetails'] : [];
      const mockPunchCustomDetails = Array.isArray(d['mockPunchCustomDetails']) ? d['mockPunchCustomDetails'] : [];
      this.patternCustomDetails = patternCustomDetails.map((x: any) => ({
        id: genId(),
        label: String(x['label'] ?? ''),
        value: String(x['value'] ?? ''),
      }));
      this.embroideryCustomDetails = embroideryCustomDetails.map((x: any) => ({
        id: genId(),
        label: String(x['label'] ?? ''),
        value: String(x['value'] ?? ''),
      }));
      this.mockPunchCustomDetails = mockPunchCustomDetails.map((x: any) => ({
        id: genId(),
        label: String(x['label'] ?? ''),
        value: String(x['value'] ?? ''),
      }));
      this.jobCardStatus = String(d['jobCardStatus'] ?? this.jobCardStatus);
      this.jobSlipNumber = String(d['jobSlipNumber'] ?? this.jobSlipNumber);
      this.jobSlipDate = String(d['jobSlipDate'] ?? this.jobSlipDate);
      this.jobPriority = (String(d['jobPriority'] ?? this.jobPriority) as any) || 'Medium';
      this.jobAssignedProcess = String(d['jobAssignedProcess'] ?? this.jobAssignedProcess);
      this.jobAgentType = String(d['jobAgentType'] ?? this.jobAgentType);
      this.jobAgentName = String(d['jobAgentName'] ?? this.jobAgentName);
      this.fabricGsm = d['fabricGsm'] != null ? Number(d['fabricGsm']) : this.fabricGsm;
      this.fabricWidth = d['fabricWidth'] != null ? Number(d['fabricWidth']) : this.fabricWidth;
      this.jobEstLabourCost = d['jobEstLabourCost'] != null ? Number(d['jobEstLabourCost']) : this.jobEstLabourCost;
      this.jobSpecialInstructions = String(d['jobSpecialInstructions'] ?? this.jobSpecialInstructions);
      const materialsIssued = Array.isArray(d['materialsIssued']) ? d['materialsIssued'] : [];
      this.materialsIssuedRows = materialsIssued.map((m: any) => ({
        id: genId(),
        materialName: String(m['materialName'] ?? ''),
        quantity: Number(m['quantity'] || 0),
        uom: String(m['uom'] ?? 'Mtrs'),
      }));

      const productComponents = Array.isArray(d['productComponents']) ? d['productComponents'] : [];
      this.productComponents = productComponents.length
        ? productComponents.map((p: any) => ({
            id: genId(),
            componentName: String(p['name'] ?? p['componentName'] ?? ''),
            colour: String(p['colour'] ?? p['color'] ?? ''),
          }))
        : this.productComponents;

      const customStyleDetails = Array.isArray(d['customStyleDetails']) ? d['customStyleDetails'] : [];
      this.customStyleDetails = customStyleDetails.map((x: any) => ({
        id: genId(),
        label: String(x['label'] ?? ''),
        value: String(x['value'] ?? ''),
      }));

      const rawMaterialCosting = Array.isArray(d['rawMaterialCosting']) ? d['rawMaterialCosting'] : [];
      if (rawMaterialCosting.length) {
        this.rawMaterialRows = rawMaterialCosting.map((r: any) => ({
          id: genId(),
          type: (String(r['type'] ?? 'Fabric') as any) || 'Fabric',
          partComponent: String(r['partComponent'] ?? ''),
          materialName: String(r['materialName'] ?? ''),
          usagePerPc: Number(r['usagePerPc'] || 0),
          uom: String(r['uom'] ?? 'Meters'),
          extraFabricPct: Number(r['extraFabricPct'] || 0),
          rate: Number(r['rate'] || 0),
        }));
      } else {
        // Fallback for older docs that only have fabrics/trims/accessories arrays.
        const fromLegacy = [
          ...(Array.isArray(d['fabrics']) ? d['fabrics'].map((x: any) => ({ ...x, type: 'Fabric' })) : []),
          ...(Array.isArray(d['trims']) ? d['trims'].map((x: any) => ({ ...x, type: 'Trim' })) : []),
          ...(Array.isArray(d['accessories']) ? d['accessories'].map((x: any) => ({ ...x, type: 'Accessory' })) : []),
        ];
        if (fromLegacy.length) {
          this.rawMaterialRows = fromLegacy.map((r: any) => ({
            id: genId(),
            type: (String(r['type'] ?? 'Fabric') as any) || 'Fabric',
            partComponent: '',
            materialName: String(r['name'] ?? ''),
            usagePerPc: Number(r['details'] || 0),
            uom: String(r['uom'] ?? (r['type'] === 'Fabric' ? 'Meters' : 'Pcs')),
            extraFabricPct: 0,
            rate: Number(r['unitPrice'] || 0),
          }));
        }
      }

      const processCosting = Array.isArray(d['processCosting']) ? d['processCosting'] : [];
      this.processCostRows = processCosting.map((p: any) => ({
        id: genId(),
        processName: String(p['processName'] ?? ''),
        costPerPc: Number(p['costPerPc'] || 0),
      }));

      const priceList = Array.isArray(d['priceList']) ? d['priceList'] : [];
      this.priceListRows = priceList.map((p: any) => ({
        id: genId(),
        grade: String(p['grade'] ?? ''),
        size: String(p['size'] ?? ''),
        orderStart: Number(p['orderStart'] || 0),
        orderEnd: Number(p['orderEnd'] || 0),
        sellingPrice: Number(p['sellingPrice'] || 0),
      }));
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load sample', 'error');
    }
  }

  private resolveStoreSlug(): string {
    let r: ActivatedRoute | null = this.route;
    while (r) {
      const slug = r.snapshot.paramMap.get('slug');
      if (slug) return slug;
      r = r.parent;
    }
    return '';
  }

  regenerateStyleCode(): void {
    const y = new Date().getFullYear();
    const r = Math.floor(1000 + Math.random() * 9000);
    this.styleNo = `DSG-${y}-${r}`;
  }

  private async loadFabricMasters(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureMasterFabrics`);
    try {
      const snap = await getDocs(ref);
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() as any }));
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
      this.syncFabricMasterIds();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load fabric master', 'error');
    }
  }

  private syncFabricMasterIds(): void {
    const mastersByName = new Map<string, FabricMasterEntry>(
      this.fabricMasters.map((m) => [String(m.fabricName || '').toLowerCase(), m])
    );
    this.fabrics.forEach((f) => {
      if (f.fabricMasterId) return;
      const key = String(f.name || '').toLowerCase();
      if (!key) return;
      const master = mastersByName.get(key);
      if (!master) return;
      f.fabricMasterId = master.id;
      if (!f.uom) f.uom = master.uom || f.uom;
    });
  }

  async loadSizeCharts(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSizeCharts`);
    try {
      const snap = await getDocs(query(ref, limit(200)));
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() as any }));
      this.sizeCharts = rows.map((d: any) => ({
        id: d['id'],
        brandName: String(d['brandName'] ?? ''),
        category: String(d['category'] ?? ''),
        rows: (d['rows'] || []).map((r: any) => ({
          label: String(r.label ?? '').trim(),
          measurement: String(r.measurement ?? '').trim(),
        })),
      }));
      this.applyDefaultSizeBreakdown();
    } catch (e) {
      console.error(e);
    }
  }

  private applyDefaultSizeBreakdown(): void {
    this.sizeBreakdown = [
      { sizeLabel: 'XS', quantity: 0 },
      { sizeLabel: 'S', quantity: 0 },
      { sizeLabel: 'M', quantity: 0 },
      { sizeLabel: 'L', quantity: 0 },
      { sizeLabel: 'XL', quantity: 0 },
      { sizeLabel: 'XXL', quantity: 0 },
    ];
    this.totalQty = 0;
  }

  onSizeChartChange(chartId: string | null): void {
    const chart = chartId ? this.sizeCharts.find((c) => c.id === chartId) : null;
    if (chart?.rows?.length) {
      this.sizeChart = `${chart.brandName}${chart.category ? ' · ' + chart.category : ''}`;
      this.sizeChartId = chart.id;
      this.sizeBreakdown = chart.rows.map((r) => ({
        sizeLabel: (r.label && r.label.trim()) ? r.label.trim() : r.label,
        quantity: 0,
      }));
      this.totalQty = 0;
    } else {
      this.sizeChart = '';
      this.sizeChartId = chartId || null;
      this.applyDefaultSizeBreakdown();
    }
  }

  addProductComponent(): void {
    this.productComponents = [...this.productComponents, { id: genId(), componentName: '', colour: '' }];
  }

  removeProductComponent(id: string): void {
    if (this.productComponents.length <= 1) return;
    this.productComponents = this.productComponents.filter((c) => c.id !== id);
  }

  addMaterial(type: 'fabrics' | 'trims' | 'accessories'): void {
    const uom = type === 'fabrics' ? 'Meters' : 'Pcs';
    const row: MaterialEntry =
      type === 'fabrics'
        ? { id: genId(), name: '', details: '', uom, unitPrice: 0, fabricMasterId: '' }
        : { id: genId(), name: '', details: '', uom, unitPrice: 0 };
    if (type === 'fabrics') this.fabrics = [...this.fabrics, row];
    if (type === 'trims') this.trims = [...this.trims, row];
    if (type === 'accessories') this.accessories = [...this.accessories, row];
  }

  removeMaterial(type: 'fabrics' | 'trims' | 'accessories', id: string): void {
    if (type === 'fabrics') {
      if (this.fabrics.length <= 1) return;
      this.fabrics = this.fabrics.filter((m) => m.id !== id);
    }
    if (type === 'trims') {
      if (this.trims.length <= 1) return;
      this.trims = this.trims.filter((m) => m.id !== id);
    }
    if (type === 'accessories') {
      if (this.accessories.length <= 1) return;
      this.accessories = this.accessories.filter((m) => m.id !== id);
    }
  }

  updateMaterial(
    type: 'fabrics' | 'trims' | 'accessories',
    id: string,
    field: keyof MaterialEntry,
    val: string | number
  ): void {
    const patch = (list: MaterialEntry[]) =>
      list.map((m) => (m.id === id ? { ...m, [field]: val } : m));
    if (type === 'fabrics') this.fabrics = patch(this.fabrics);
    if (type === 'trims') this.trims = patch(this.trims);
    if (type === 'accessories') this.accessories = patch(this.accessories);
  }

  onFabricMasterChange(rowId: string, masterId: string): void {
    const row = this.fabrics.find((x) => x.id === rowId);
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
    this.fabrics = [...this.fabrics];
  }

  updateSizeQty(index: number, val: number | string): void {
    const qty = Number(val) || 0;
    const breakdown = [...this.sizeBreakdown];
    if (breakdown[index]) {
      breakdown[index] = { ...breakdown[index], quantity: qty };
      this.sizeBreakdown = breakdown;
      this.totalQty = breakdown.reduce((s, r) => s + r.quantity, 0);
    }
  }

  get aggregatedPcCost(): number {
    if (this.rawMaterialRows.length || this.processCostRows.length) {
      const materialCost = this.rawMaterialRows.reduce((sum, r) => sum + this.getRawMaterialTotal(r), 0);
      const processCost = this.processCostRows.reduce((sum, p) => sum + (Number(p.costPerPc) || 0), 0);
      return materialCost + processCost;
    }
    const sum = (list: MaterialEntry[]) =>
      list.reduce((a, c) => a + (parseFloat(String(c.details)) || 0) * (c.unitPrice || 0), 0);
    return sum(this.fabrics) + sum(this.trims) + sum(this.accessories);
  }

  parseNum(val: string | number): number {
    return (typeof val === 'number' ? val : parseFloat(String(val))) || 0;
  }

  getLineTotal(details: string | number, unitPrice: number): number {
    return this.parseNum(details) * (Number(unitPrice) || 0);
  }

  getRawMaterialTotal(row: RawMaterialCostRow): number {
    const usage = Number(row.usagePerPc || 0);
    const extra = Number(row.extraFabricPct || 0);
    const rate = Number(row.rate || 0);
    return usage * (1 + extra / 100) * rate;
  }

  addRawMaterialRow(): void {
    this.rawMaterialRows = [
      ...this.rawMaterialRows,
      {
        id: genId(),
        type: 'Fabric',
        partComponent: '',
        materialName: '',
        usagePerPc: 0,
        uom: 'Meters',
        extraFabricPct: 0,
        rate: 0,
      },
    ];
  }

  removeRawMaterialRow(id: string): void {
    if (this.rawMaterialRows.length <= 1) return;
    this.rawMaterialRows = this.rawMaterialRows.filter((r) => r.id !== id);
  }

  addProcessCostRow(): void {
    this.processCostRows = [...this.processCostRows, { id: genId(), processName: '', costPerPc: 0 }];
  }

  removeProcessCostRow(id: string): void {
    this.processCostRows = this.processCostRows.filter((r) => r.id !== id);
  }

  addPriceListRow(): void {
    this.priceListRows = [
      ...this.priceListRows,
      { id: genId(), grade: '', size: '', orderStart: 0, orderEnd: 0, sellingPrice: 0 },
    ];
  }

  removePriceListRow(id: string): void {
    this.priceListRows = this.priceListRows.filter((r) => r.id !== id);
  }

  triggerImageUpload(): void {
    this.fileInputRef?.nativeElement?.click();
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Image must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    this.uploadingImage = true;
    const path = `stores/${this.storeId}/sampling/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        this.image = url;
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

  triggerDesignSketchUpload(): void {
    this.designSketchInputRef?.nativeElement?.click();
  }

  onDesignSketchSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Sketch file must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    this.uploadingDesignSketch = true;
    const path = `stores/${this.storeId}/sampling/design-sketch/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        this.designSketchUrl = url;
        this.toast.show('Design sketch uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Sketch upload failed', 'error');
      })
      .finally(() => {
        this.uploadingDesignSketch = false;
        input.value = '';
      });
  }

  triggerFinishedImageUpload(): void {
    this.finishedImageInputRef?.nativeElement?.click();
  }

  onFinishedImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Finished image must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    this.uploadingFinishedImage = true;
    const path = `stores/${this.storeId}/sampling/finished/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        this.finishedSampleImage = url;
        this.toast.show('Finished sample image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Finished image upload failed', 'error');
      })
      .finally(() => {
        this.uploadingFinishedImage = false;
        input.value = '';
      });
  }

  private uploadProcessImage(
    event: Event,
    target: 'pattern' | 'embroidery' | 'mockPunch'
  ): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Image must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    if (target === 'pattern') this.uploadingPatternImage = true;
    if (target === 'embroidery') this.uploadingEmbroideryImage = true;
    if (target === 'mockPunch') this.uploadingMockPunchImage = true;
    const path = `stores/${this.storeId}/sampling/process/${target}/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        if (target === 'pattern') this.patternImage = url;
        if (target === 'embroidery') this.embroideryImage = url;
        if (target === 'mockPunch') this.mockPunchImage = url;
        this.toast.show('Process image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Upload failed', 'error');
      })
      .finally(() => {
        if (target === 'pattern') this.uploadingPatternImage = false;
        if (target === 'embroidery') this.uploadingEmbroideryImage = false;
        if (target === 'mockPunch') this.uploadingMockPunchImage = false;
        input.value = '';
      });
  }

  triggerPatternImageUpload(): void {
    this.patternImageInputRef?.nativeElement?.click();
  }

  onPatternImageSelected(event: Event): void {
    this.uploadProcessImage(event, 'pattern');
  }

  triggerEmbroideryImageUpload(): void {
    this.embroideryImageInputRef?.nativeElement?.click();
  }

  onEmbroideryImageSelected(event: Event): void {
    this.uploadProcessImage(event, 'embroidery');
  }

  triggerMockPunchImageUpload(): void {
    this.mockPunchImageInputRef?.nativeElement?.click();
  }

  onMockPunchImageSelected(event: Event): void {
    this.uploadProcessImage(event, 'mockPunch');
  }

  setProcessApproval(
    target: 'pattern' | 'embroidery' | 'mockPunch',
    value: ApprovalState
  ): void {
    if (!this.isUpdateMode) return;
    if (target === 'pattern') this.patternApproval = value;
    if (target === 'embroidery') this.embroideryApproval = value;
    if (target === 'mockPunch') this.mockPunchApproval = value;
  }

  clearFinishSelection(field: 'feasibility' | 'internalQC' | 'designApproval'): void {
    if (!this.isUpdateMode) return;
    if (field === 'feasibility') this.feasibility = 'Under Review';
    if (field === 'internalQC') this.internalQC = 'Recheck';
    if (field === 'designApproval') this.designApproval = 'Pending';
  }

  addMaterialsIssuedRow(): void {
    this.materialsIssuedRows = [
      ...this.materialsIssuedRows,
      { id: genId(), materialName: '', quantity: 0, uom: 'Mtrs' },
    ];
  }

  removeMaterialsIssuedRow(id: string): void {
    this.materialsIssuedRows = this.materialsIssuedRows.filter((x) => x.id !== id);
  }

  addProcessCustomDetail(target: ProcessCustomDetailTarget): void {
    if (target === 'pattern') {
      this.patternCustomDetails = [...this.patternCustomDetails, { id: genId(), label: '', value: '' }];
      return;
    }
    if (target === 'embroidery') {
      this.embroideryCustomDetails = [...this.embroideryCustomDetails, { id: genId(), label: '', value: '' }];
      return;
    }
    this.mockPunchCustomDetails = [...this.mockPunchCustomDetails, { id: genId(), label: '', value: '' }];
  }

  removeProcessCustomDetail(target: ProcessCustomDetailTarget, id: string): void {
    if (target === 'pattern') {
      this.patternCustomDetails = this.patternCustomDetails.filter((x) => x.id !== id);
      return;
    }
    if (target === 'embroidery') {
      this.embroideryCustomDetails = this.embroideryCustomDetails.filter((x) => x.id !== id);
      return;
    }
    this.mockPunchCustomDetails = this.mockPunchCustomDetails.filter((x) => x.id !== id);
  }

  async exportCurrentStepPdf(): Promise<void> {
    if (!this.stepPrintAreaRef?.nativeElement) return;
    try {
      const el = this.stepPrintAreaRef.nativeElement;
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (canvas.height * imgW) / canvas.width;

      let y = 0;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, y, imgW, imgH);
      while (y + imgH > pageH) {
        y -= pageH;
        pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, y, imgW, imgH);
      }

      const stepLabel = this.steps.find((s) => s.n === this.currentStep)?.label || `step-${this.currentStep}`;
      const safe = stepLabel.replace(/\s+/g, '-').toLowerCase();
      const fileName = `sampling-${safe}-${Date.now()}.pdf`;
      pdf.save(fileName);
      this.toast.show('Step PDF exported', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to export step PDF', 'error');
    }
  }

  addCustomStyleDetail(): void {
    this.customStyleDetails = [...this.customStyleDetails, { id: genId(), label: '', value: '' }];
  }

  removeCustomStyleDetail(id: string): void {
    this.customStyleDetails = this.customStyleDetails.filter((x) => x.id !== id);
  }

  goBackToList(): void {
    if (this.saving) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
  }

  goToStep(n: number): void {
    if (n < 1 || n > 5) return;
    this.currentStep = n;
  }

  validateStep(step: number): boolean {
    if (step === 1) {
      if (!this.sampleName?.trim()) {
        this.toast.show('Design name is required', 'error');
        return false;
      }
      if (!this.initiatedBy?.trim()) {
        this.toast.show('Designer name is required', 'error');
        return false;
      }
      if (!this.category?.trim()) {
        this.toast.show('Category is required', 'error');
        return false;
      }
      return true;
    }
    return true;
  }

  nextStep(): void {
    if (this.currentStep < 5) this.currentStep++;
  }

  prevStep(): void {
    if (this.currentStep > 1) this.currentStep--;
  }

  private buildColoursFromComponents(): string {
    const parts = this.productComponents
      .filter((c) => c.componentName?.trim() || c.colour?.trim())
      .map((c) => {
        const n = (c.componentName || '').trim();
        const col = (c.colour || '').trim();
        if (n && col) return `${n}: ${col}`;
        if (n) return n;
        return col;
      })
      .filter(Boolean);
    const extra = (this.colours || '').trim();
    if (extra && parts.length) return `${parts.join('; ')}; ${extra}`;
    if (extra) return extra;
    return parts.join('; ');
  }

  private buildProductComponentsPayload(): { name: string; colour: string }[] {
    return this.productComponents
      .filter((c) => c.componentName?.trim() || c.colour?.trim())
      .map((c) => ({
        name: (c.componentName || '').trim(),
        colour: (c.colour || '').trim(),
      }));
  }

  private buildCustomStyleDetailsPayload(): { label: string; value: string }[] {
    return this.customStyleDetails
      .filter((x) => x.label?.trim() || x.value?.trim())
      .map((x) => ({
        label: (x.label || '').trim(),
        value: (x.value || '').trim(),
      }));
  }

  private stripUndefinedDeep<T>(value: T): T {
    if (value === undefined) return value;
    if (value === null) return value;
    if (Array.isArray(value)) {
      return value.map((v) => this.stripUndefinedDeep(v)) as unknown as T;
    }
    if (typeof value === 'object') {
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

  async submit(): Promise<void> {
    if (!this.storeId) return;
    if (this.isUpdateMode && this.updateSampleId) {
      const mergedColours = this.buildColoursFromComponents();
      const productComponents = this.buildProductComponentsPayload();
      const customStyleDetails = this.buildCustomStyleDetailsPayload();
      const activeRaw = this.rawMaterialRows.filter((r) => (r.materialName || '').trim());
      const mappedFabrics: MaterialEntry[] = activeRaw
        .filter((r) => r.type === 'Fabric')
        .map((r) => ({
          id: r.id,
          name: r.materialName.trim(),
          details: String(r.usagePerPc || 0),
          uom: r.uom || 'Meters',
          unitPrice: Number(r.rate || 0),
        }));
      const mappedTrims: MaterialEntry[] = activeRaw
        .filter((r) => r.type === 'Trim')
        .map((r) => ({
          id: r.id,
          name: r.materialName.trim(),
          details: String(r.usagePerPc || 0),
          uom: r.uom || 'Pcs',
          unitPrice: Number(r.rate || 0),
        }));
      const mappedAccessories: MaterialEntry[] = activeRaw
        .filter((r) => r.type !== 'Fabric' && r.type !== 'Trim')
        .map((r) => ({
          id: r.id,
          name: r.materialName.trim(),
          details: String(r.usagePerPc || 0),
          uom: r.uom || 'Pcs',
          unitPrice: Number(r.rate || 0),
        }));

      this.saving = true;
      try {
        await setDoc(
          doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`),
          {
            styleNo: this.styleNo.trim(),
            sampleName: this.sampleName.trim(),
            sku: (this.sku || '').trim(),
            image: (this.image || '').trim(),
            buyer: (this.buyer || '').trim(),
            initiatedBy: this.initiatedBy?.trim() || 'Admin User',
            patternInput: (this.patternInput || '').trim(),
            patternImage: (this.patternImage || '').trim(),
            patternDetails: (this.patternDetails || '').trim(),
            patternApproval: this.patternApproval,
            embroideryImage: (this.embroideryImage || '').trim(),
            embroideryDetails: (this.embroideryDetails || '').trim(),
            embroideryApproval: this.embroideryApproval,
            mockPunchImage: (this.mockPunchImage || '').trim(),
            mockPunchDetails: (this.mockPunchDetails || '').trim(),
            mockPunchApproval: this.mockPunchApproval,
            designSketch: (this.designSketchUrl || '').trim(),
            finishedSampleImage: (this.finishedSampleImage || '').trim(),
            neckType: (this.neckType || '').trim(),
            sleeveType: (this.sleeveType || '').trim(),
            garmentLength: (this.garmentLength || '').trim(),
            fitType: (this.fitType || '').trim(),
            productComponents,
            customStyleDetails,
            colours: mergedColours,
            category: (this.category || '').trim(),
            season: (this.season || '').trim(),
            targetPrice: Number(this.targetPrice || 0),
            samplingEntryStatus: this.samplingEntryStatus || 'Draft',
            jobCardStatus: this.jobCardStatus || 'Draft',
            jobSlipNumber: (this.jobSlipNumber || '').trim(),
            jobSlipDate: (this.jobSlipDate || '').trim(),
            jobPriority: this.jobPriority || 'Medium',
            jobAssignedProcess: (this.jobAssignedProcess || '').trim(),
            jobAgentType: (this.jobAgentType || '').trim(),
            jobAgentName: (this.jobAgentName || '').trim(),
            fabricGsm: Number(this.fabricGsm || 0),
            fabricWidth: Number(this.fabricWidth || 0),
            jobEstLabourCost: Number(this.jobEstLabourCost || 0),
            materialsIssued: this.materialsIssuedRows.map((m) => ({
              materialName: (m.materialName || '').trim(),
              quantity: Number(m.quantity || 0),
              uom: (m.uom || '').trim(),
            })),
            jobSpecialInstructions: (this.jobSpecialInstructions || '').trim(),
            fabrics: mappedFabrics,
            trims: mappedTrims,
            accessories: mappedAccessories,
            rawMaterialCosting: this.rawMaterialRows.map((r) => ({
              type: r.type,
              partComponent: (r.partComponent || '').trim(),
              materialName: (r.materialName || '').trim(),
              usagePerPc: Number(r.usagePerPc || 0),
              uom: (r.uom || '').trim(),
              extraFabricPct: Number(r.extraFabricPct || 0),
              rate: Number(r.rate || 0),
              totalCostPerPc: this.getRawMaterialTotal(r),
            })),
            processCosting: this.processCostRows.map((p) => ({
              processName: (p.processName || '').trim(),
              costPerPc: Number(p.costPerPc || 0),
            })),
            processCustomDetails: this.patternCustomDetails.map((x) => ({
              label: (x.label || '').trim(),
              value: (x.value || '').trim(),
            })),
            patternCustomDetails: this.patternCustomDetails.map((x) => ({
              label: (x.label || '').trim(),
              value: (x.value || '').trim(),
            })),
            embroideryCustomDetails: this.embroideryCustomDetails.map((x) => ({
              label: (x.label || '').trim(),
              value: (x.value || '').trim(),
            })),
            mockPunchCustomDetails: this.mockPunchCustomDetails.map((x) => ({
              label: (x.label || '').trim(),
              value: (x.value || '').trim(),
            })),
            priceList: this.priceListRows.map((p) => ({
              grade: (p.grade || '').trim(),
              size: (p.size || '').trim(),
              orderStart: Number(p.orderStart || 0),
              orderEnd: Number(p.orderEnd || 0),
              sellingPrice: Number(p.sellingPrice || 0),
            })),
            sizeChart: (this.sizeChart || '').trim(),
            sizeChartId: this.sizeChartId || null,
            sizeBreakdown: this.sizeBreakdown || [],
            totalQty: this.totalQty || 0,
            feasibilityStatus: (this.feasibility || '').toLowerCase() || 'pending',
            buyerStatus: `Buyer: ${(this.designApproval || 'pending').toLowerCase()}`,
            feasibility: this.feasibility || 'Under Review',
            internalQC: this.internalQC || 'Recheck',
            designApproval: this.designApproval || 'Pending',
            buyerComments: (this.buyerComments || '').trim(),
            costEstimate: this.aggregatedPcCost.toFixed(2),
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        );
        this.toast.show('Sample updated', 'success');
        await this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
      } catch (e) {
        console.error(e);
        this.toast.show('Failed to update sample', 'error');
      } finally {
        this.saving = false;
      }
      return;
    }

    if (!this.validateStep(1)) {
      this.currentStep = 1;
      return;
    }
    if (!this.styleNo?.trim() || !this.sampleName?.trim()) {
      this.toast.show('Design code and name are required', 'error');
      return;
    }
    const mergedColours = this.buildColoursFromComponents();
    const productComponents = this.buildProductComponentsPayload();
    const customStyleDetails = this.buildCustomStyleDetailsPayload();
    const activeRaw = this.rawMaterialRows.filter((r) => (r.materialName || '').trim());

    // Backward-compatible mapping for older views (fabrics/trims/accessories arrays).
    const mappedFabrics: MaterialEntry[] = activeRaw
      .filter((r) => r.type === 'Fabric')
      .map((r) => ({
        id: r.id,
        name: r.materialName.trim(),
        details: String(r.usagePerPc || 0),
        uom: r.uom || 'Meters',
        unitPrice: Number(r.rate || 0),
      }));
    const mappedTrims: MaterialEntry[] = activeRaw
      .filter((r) => r.type === 'Trim')
      .map((r) => ({
        id: r.id,
        name: r.materialName.trim(),
        details: String(r.usagePerPc || 0),
        uom: r.uom || 'Pcs',
        unitPrice: Number(r.rate || 0),
      }));
    const mappedAccessories: MaterialEntry[] = activeRaw
      .filter((r) => r.type !== 'Fabric' && r.type !== 'Trim')
      .map((r) => ({
        id: r.id,
        name: r.materialName.trim(),
        details: String(r.usagePerPc || 0),
        uom: r.uom || 'Pcs',
        unitPrice: Number(r.rate || 0),
      }));

    const payload: any = {
      styleNo: this.styleNo.trim(),
      sampleName: this.sampleName.trim(),
      sku: (this.sku || '').trim(),
      image: (this.image || '').trim(),
      buyer: (this.buyer || '').trim(),
      initiatedBy: this.initiatedBy?.trim() || 'Admin User',
      cuttingQty: 0,
      stitchingQty: 0,
      patternInput: (this.patternInput || '').trim(),
      patternImage: (this.patternImage || '').trim(),
      patternDetails: (this.patternDetails || '').trim(),
      patternApproval: this.patternApproval,
      embroideryImage: (this.embroideryImage || '').trim(),
      embroideryDetails: (this.embroideryDetails || '').trim(),
      embroideryApproval: this.embroideryApproval,
      mockPunchImage: (this.mockPunchImage || '').trim(),
      mockPunchDetails: (this.mockPunchDetails || '').trim(),
      mockPunchApproval: this.mockPunchApproval,
      designSketch: (this.designSketchUrl || '').trim(),
      finishedSampleImage: (this.finishedSampleImage || '').trim(),
      neckType: (this.neckType || '').trim(),
      sleeveType: (this.sleeveType || '').trim(),
      garmentLength: (this.garmentLength || '').trim(),
      fitType: (this.fitType || '').trim(),
      customStyleDetails,
      qcResult: (this.qcResult || '').trim(),
      feasibilityStatus: (this.feasibility || '').toLowerCase() || 'pending',
      buyerStatus: `Buyer: ${(this.designApproval || 'pending').toLowerCase()}`,
      fabrics: mappedFabrics,
      trims: mappedTrims,
      accessories: mappedAccessories,
      rawMaterialCosting: this.rawMaterialRows.map((r) => ({
        type: r.type,
        partComponent: (r.partComponent || '').trim(),
        materialName: (r.materialName || '').trim(),
        usagePerPc: Number(r.usagePerPc || 0),
        uom: (r.uom || '').trim(),
        extraFabricPct: Number(r.extraFabricPct || 0),
        rate: Number(r.rate || 0),
        totalCostPerPc: this.getRawMaterialTotal(r),
      })),
      processCosting: this.processCostRows.map((p) => ({
        processName: (p.processName || '').trim(),
        costPerPc: Number(p.costPerPc || 0),
      })),
      processCustomDetails: this.patternCustomDetails.map((x) => ({
        label: (x.label || '').trim(),
        value: (x.value || '').trim(),
      })),
      patternCustomDetails: this.patternCustomDetails.map((x) => ({
        label: (x.label || '').trim(),
        value: (x.value || '').trim(),
      })),
      embroideryCustomDetails: this.embroideryCustomDetails.map((x) => ({
        label: (x.label || '').trim(),
        value: (x.value || '').trim(),
      })),
      mockPunchCustomDetails: this.mockPunchCustomDetails.map((x) => ({
        label: (x.label || '').trim(),
        value: (x.value || '').trim(),
      })),
      priceList: this.priceListRows.map((p) => ({
        grade: (p.grade || '').trim(),
        size: (p.size || '').trim(),
        orderStart: Number(p.orderStart || 0),
        orderEnd: Number(p.orderEnd || 0),
        sellingPrice: Number(p.sellingPrice || 0),
      })),
      colours: mergedColours,
      category: (this.category || '').trim(),
      season: (this.season || '').trim(),
      targetPrice: Number(this.targetPrice || 0),
      samplingEntryStatus: this.samplingEntryStatus || 'Draft',
      jobCardStatus: this.jobCardStatus || 'Draft',
      jobSlipNumber: (this.jobSlipNumber || '').trim(),
      jobSlipDate: (this.jobSlipDate || '').trim(),
      jobPriority: this.jobPriority || 'Medium',
      jobAssignedProcess: (this.jobAssignedProcess || '').trim(),
      jobAgentType: (this.jobAgentType || '').trim(),
      jobAgentName: (this.jobAgentName || '').trim(),
      fabricGsm: Number(this.fabricGsm || 0),
      fabricWidth: Number(this.fabricWidth || 0),
      jobEstLabourCost: Number(this.jobEstLabourCost || 0),
      materialsIssued: this.materialsIssuedRows.map((m) => ({
        materialName: (m.materialName || '').trim(),
        quantity: Number(m.quantity || 0),
        uom: (m.uom || '').trim(),
      })),
      jobSpecialInstructions: (this.jobSpecialInstructions || '').trim(),
      productComponents,
      sizeChart: (this.sizeChart || '').trim(),
      sizeChartId: this.sizeChartId || null,
      feasibility: this.feasibility || 'Under Review',
      costEstimate: this.aggregatedPcCost.toFixed(2),
      designApproval: this.designApproval || 'Pending',
      internalQC: this.internalQC || 'Recheck',
      buyerComments: (this.buyerComments || '').trim(),
      date: new Date().toISOString().split('T')[0],
      sizeBreakdown: this.sizeBreakdown || [],
      totalQty: this.totalQty || 0,
      createdAt: Timestamp.now(),
    };

    const payloadToSave = this.stripUndefinedDeep(payload);
    this.saving = true;
    try {
      await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`), payloadToSave);
      this.toast.show('Sample created', 'success');
      await this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to create sample', 'error');
    } finally {
      this.saving = false;
    }
  }
}
