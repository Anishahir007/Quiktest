import { Component, OnInit, OnDestroy, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationStart, Router } from '@angular/router';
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
  where,
  Timestamp,
  updateDoc,
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { SamplingWorkflowRole, getStepTitle } from './sampling-workflow.config';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { Subscription } from 'rxjs';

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
  colorCodeOrName: string;
  materialImage: string;
  usagePerPc: number;
  uom: string;
  extraFabricPct: number;
  rate: number;
}

interface SampleFabricRequirementRow {
  id: string;
  partComponent: string;
  materialName: string;
  vendorName: string;
  quantity: number;
  uom: 'Meters' | 'Lots' | 'Rolls';
  lots: number | null;
  rolls: number | null;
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

interface AdditionalColorRow {
  id: string;
  colorName: string;
  colorValue: string;
}

interface ColorProcessImageRow {
  id: string;
  colorName: string;
  colorValue: string;
  imageUrl: string;
}

type ProcessCustomDetailTarget = 'pattern' | 'embroidery' | 'mockPunch';

interface WorkflowTimelineEntry {
  at: any;
  byRole: SamplingWorkflowRole;
  byLabel: string;
  action: string;
  fromStage: string;
  toStage: string;
  workflowStepNo: number;
  workflowStepTitle: string;
  note?: string;
}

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
export class SamplingCreateWizardComponent implements OnInit, OnDestroy {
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
  currentWorkflowRole: SamplingWorkflowRole = 'designer_master';
  maxAccessibleStep = 3;
  workflowStage = 'designer_master_draft';
  workflowStatus = 'draft';
  workflowStepNo = 1;
  workflowStepTitle = getStepTitle(1);
  workflowTimeline: WorkflowTimelineEntry[] = [];

  saving = false;
  uploadingImage = false;
  uploadingDesignSketch = false;
  uploadingFinishedImage = false;
  uploadingPatternImage = false;
  uploadingEmbroideryImage = false;
  uploadingMockPunchImage = false;
  uploadingRawMaterialImageId = '';
  uploadingPatternColorImageId = '';
  uploadingEmbroideryColorImageId = '';
  uploadingMockPunchColorImageId = '';
  rawMaterialPreviewUrl = '';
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
  vendorOptions: string[] = [];
  private routeEventsSub?: Subscription;
  private autoDraftSaving = false;
  private bypassExitGuard = false;
  private readonly localDraftKeyPrefix = 'sampling_wizard_local_draft_';
  private onWindowFocusHandler = () => {
    if (!this.storeId) return;
    void this.loadVendorOptions();
  };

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
  designNo = '';
  sampleName = '';
  initiatedBy = '';
  designNumberManuallyEdited = false;
  checkingDesignNumberDuplicate = false;
  designNumberDuplicate = false;
  designNumberDuplicateMessage = '';
  private designNumberCheckSeq = 0;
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
      colorCodeOrName: '',
      materialImage: '',
      usagePerPc: 0,
      uom: 'Meters',
      extraFabricPct: 0,
      rate: 0,
    },
  ];
  sampleFabricRequirementRows: SampleFabricRequirementRow[] = [];
  sendingSampleRequirements = false;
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
  additionalColors: AdditionalColorRow[] = [];
  patternColorImages: ColorProcessImageRow[] = [];
  embroideryColorImages: ColorProcessImageRow[] = [];
  mockPunchColorImages: ColorProcessImageRow[] = [];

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
    private toast: ToastService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    void this.initializeWizard();
    window.addEventListener('focus', this.onWindowFocusHandler);
    this.routeEventsSub = this.router.events.subscribe((evt) => {
      if (!(evt instanceof NavigationStart)) return;
      void this.handleExitNavigation(evt.url);
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('focus', this.onWindowFocusHandler);
    this.routeEventsSub?.unsubscribe();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnloadBackupDraft(event: BeforeUnloadEvent): void {
    if (this.isUpdateMode || !this.hasDraftContent()) return;
    this.saveDraftToLocalCache();
    event.preventDefault();
    event.returnValue = '';
  }

  private async handleExitNavigation(targetUrl: string): Promise<void> {
    if (this.bypassExitGuard) return;
    if (this.isUpdateMode) return;
    if (this.saving || this.autoDraftSaving) return;
    if (!this.hasDraftContent()) return;
    const currentUrl = this.router.url || '';
    if (!targetUrl || targetUrl === currentUrl) return;

    this.bypassExitGuard = true;
    try {
      try {
        await this.router.navigateByUrl(currentUrl, { replaceUrl: true });
      } catch {
        // Ignore cancellation errors while restoring current route.
      }
      const shouldSave = window.confirm('Save this sample as draft before exit?');
      if (shouldSave) {
        await this.autoSaveDraftOnExit();
      } else {
        const continueWithoutSave = window.confirm('Exit without saving draft?');
        if (!continueWithoutSave) return;
      }
      try {
        await this.router.navigateByUrl(targetUrl);
      } catch {
        // Ignore downstream route cancellation.
      }
    } finally {
      this.bypassExitGuard = false;
    }
  }

  private async initializeWizard(): Promise<void> {
    this.storeId = this.resolveStoreSlug();
    if (!this.storeId) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    await this.resolveWorkflowRole();
    this.regenerateStyleCode();
    this.jobSlipDate = new Date().toISOString().split('T')[0];
    await this.loadVendorOptions();
    this.loadSizeCharts();
    this.loadFabricMasters();

    const sampleId = this.route.snapshot.paramMap.get('id');
    if (sampleId) {
      this.isUpdateMode = true;
      this.updateSampleId = sampleId;
      this.currentStep = this.maxAccessibleStep;
      await this.loadSampleForUpdate(sampleId);
    } else {
      this.clearLocalDraftCache();
      this.regenerateStyleCode();
      this.currentStep = Math.min(this.currentStep, this.maxAccessibleStep);
    }
    void this.checkDesignNumberDuplicate();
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
      this.workflowStage = String(d['workflowStage'] ?? 'designer_master_draft');
      this.workflowStatus = String(d['workflowStatus'] ?? 'draft');
      this.workflowStepNo = Number(d['workflowStepNo'] || this.workflowStepNo || 1);
      this.workflowStepTitle = String(d['workflowStepTitle'] || getStepTitle(this.workflowStepNo));
      this.workflowTimeline = Array.isArray(d['workflowTimeline']) ? d['workflowTimeline'] : [];
      this.styleNo = String(d['styleNo'] ?? this.styleNo);
      this.designNo = String(d['designNo'] ?? this.designNo);
      if (!this.designNo && this.isDesignNo(this.styleNo)) {
        this.designNo = this.styleNo;
      }
      this.sampleName = String(d['sampleName'] ?? this.sampleName);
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

      const additionalColors = Array.isArray(d['additionalColors']) ? d['additionalColors'] : [];
      this.additionalColors = additionalColors.map((x: any) => ({
        id: genId(),
        colorName: String(x['colorName'] ?? ''),
        colorValue: String(x['colorValue'] ?? ''),
      }));
      this.patternColorImages = this.normalizeColorProcessImages(
        this.additionalColors,
        Array.isArray(d['patternColorImages']) ? d['patternColorImages'] : []
      );
      this.embroideryColorImages = this.normalizeColorProcessImages(
        this.additionalColors,
        Array.isArray(d['embroideryColorImages']) ? d['embroideryColorImages'] : []
      );
      this.mockPunchColorImages = this.normalizeColorProcessImages(
        this.additionalColors,
        Array.isArray(d['mockPunchColorImages']) ? d['mockPunchColorImages'] : []
      );

      const rawMaterialCosting = Array.isArray(d['rawMaterialCosting']) ? d['rawMaterialCosting'] : [];
      if (rawMaterialCosting.length) {
        this.rawMaterialRows = rawMaterialCosting.map((r: any) => ({
          id: genId(),
          type: (String(r['type'] ?? 'Fabric') as any) || 'Fabric',
          partComponent: String(r['partComponent'] ?? ''),
          materialName: String(r['materialName'] ?? ''),
          colorCodeOrName: String(r['colorCodeOrName'] ?? ''),
          materialImage: String(r['materialImage'] ?? ''),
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
            colorCodeOrName: '',
            materialImage: '',
            usagePerPc: Number(r['details'] || 0),
            uom: String(r['uom'] ?? (r['type'] === 'Fabric' ? 'Meters' : 'Pcs')),
            extraFabricPct: 0,
            rate: Number(r['unitPrice'] || 0),
          }));
        }
      }

      const sampleFabricRequirements = Array.isArray(d['sampleFabricRequirements']) ? d['sampleFabricRequirements'] : [];
      this.sampleFabricRequirementRows = sampleFabricRequirements.map((x: any) => ({
        id: genId(),
        partComponent: String(x['partComponent'] ?? ''),
        materialName: String(x['materialName'] ?? x['fabricName'] ?? ''),
        vendorName: String(x['vendorName'] ?? ''),
        quantity: Number(x['quantity'] || 0),
        uom: (String(x['uom'] ?? 'Meters') as 'Meters' | 'Lots' | 'Rolls') || 'Meters',
        lots: x['lots'] == null || x['lots'] === '' ? null : Number(x['lots']),
        rolls: x['rolls'] == null || x['rolls'] === '' ? null : Number(x['rolls']),
      }));
      this.syncSampleRequirementMaterialDefaults();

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

      // Recompute per-sample access after real workflow stage/status are loaded.
      this.maxAccessibleStep = this.getMaxStepForRole(this.currentWorkflowRole, this.workflowStage, this.workflowStatus);
      const suggested = this.getSuggestedStartStep(this.workflowStage);
      this.currentStep = Math.min(this.maxAccessibleStep, suggested);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load sample', 'error');
    }
  }

  private async resolveWorkflowRole(): Promise<void> {
    try {
      const uid = await this.authService.getCurrentUserId();
      let rootRole = this.normalizeRoleValue(await this.authService.getCurrentUserRole());
      let storeRole = '';
      if (uid && this.storeId) {
        const rootUserSnap = await getDoc(doc(this.firestore, `Users/${uid}`));
        if (rootUserSnap.exists()) {
          const rootData = rootUserSnap.data() as any;
          const roleFromRootUser = this.normalizeRoleValue(
            String(rootData?.['roleProfileName'] || rootData?.['role'] || rootData?.['userRole'] || '')
          );
          if (roleFromRootUser) {
            rootRole = roleFromRootUser;
          }

          const roleProfileId = String(rootData?.['roleProfileId'] || '').trim();
          if (roleProfileId) {
            const roleSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/roles/${roleProfileId}`));
            if (roleSnap.exists()) {
              const roleData = roleSnap.data() as any;
              const roleFromProfile = this.normalizeRoleValue(
                String(roleData?.['name'] || roleData?.['title'] || roleData?.['roleName'] || '')
              );
              if (roleFromProfile) {
                rootRole = roleFromProfile;
              }
            }
          }
        }

        const storeUserSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/users/${uid}`));
        if (storeUserSnap.exists()) {
          const data = storeUserSnap.data() as any;
          storeRole = this.normalizeRoleValue(String(data?.['roleProfileName'] || data?.['role'] || data?.['userRole'] || ''));
        }
      }
      const resolved = storeRole || rootRole;
      this.currentWorkflowRole = this.mapRoleToSamplingWorkflowRole(resolved);
      this.maxAccessibleStep = this.getMaxStepForRole(this.currentWorkflowRole, this.workflowStage, this.workflowStatus);
    } catch (e) {
      console.warn('Failed to resolve sampling workflow role', e);
      this.currentWorkflowRole = 'designer_master';
      this.maxAccessibleStep = this.getMaxStepForRole('designer_master', this.workflowStage, this.workflowStatus);
    }
  }

  private normalizeRoleValue(role: string | null): string {
    return String(role || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private mapRoleToSamplingWorkflowRole(role: string): SamplingWorkflowRole {
    if (role.includes('founder') || role.includes('admin') || role.includes('administrator')) return 'founder';
    if (role.includes('production master') || role.includes('production-master')) return 'production_master';
    if (
      role.includes('designer') ||
      role.includes('desinger') ||
      role.includes('designer master') ||
      role.includes('designer-master') ||
      role.includes('desinger master') ||
      role.includes('desinger-master')
    ) {
      return 'designer_master';
    }
    return 'designer_master';
  }

  private getBaseMaxStepForRole(role: SamplingWorkflowRole): number {
    if (role === 'founder') return 5;
    if (role === 'production_master') return 5;
    return 4;
  }

  private getMaxStepForRole(
    role: SamplingWorkflowRole,
    stage?: string,
    status?: string
  ): number {
    const s = String(stage || '').toLowerCase();
    const st = String(status || '').toLowerCase();
    // After final approval, keep full workflow open for view/update for all roles.
    if (s === 'completed' || st === 'approved') return 5;
    // When production requests color updates, allow designer master to update complete process context.
    if (s === 'color_update_requested' && role === 'designer_master') return 5;
    return this.getBaseMaxStepForRole(role);
  }

  private getSuggestedStartStep(stage: string): number {
    const s = String(stage || '').toLowerCase();
    if (this.currentWorkflowRole === 'founder') {
      if (s === 'ready_for_founder' || s === 'completed') return 5;
      return 5;
    }
    if (this.currentWorkflowRole === 'production_master') {
      if (s === 'ready_for_production_master' || s === 'production_review' || s === 'completed') return 5;
      return 4;
    }
    if (this.currentWorkflowRole === 'designer_master') {
      if (s === 'completed') return 5;
      if (s === 'ready_for_designer_master' || s === 'designer_master_review' || s === 'color_update_requested') return 4;
      return 3;
    }
    if (s === 'completed') return 5;
    if (s === 'color_update_requested') return 4;
    return Math.min(3, this.currentStep || 1);
  }

  canAccessStep(step: number): boolean {
    return step >= 1 && step <= this.maxAccessibleStep;
  }

  get finalActionLabel(): string {
    if (this.currentWorkflowRole === 'designer_master') {
      return this.saving ? 'Sending…' : 'Send To Production Manager';
    }
    if (this.currentWorkflowRole === 'production_master') {
      return this.saving ? 'Approving…' : 'Final Approve';
    }
    return this.saving ? 'Saving…' : 'Finalize & Save Sample';
  }

  get canShowColorUpdateSendBackAction(): boolean {
    return this.isUpdateMode && this.currentWorkflowRole === 'production_master' && this.currentStep === 5;
  }

  get isDesignerMasterColorUpdateMode(): boolean {
    return (
      this.isUpdateMode &&
      this.currentWorkflowRole === 'designer_master' &&
      String(this.workflowStage || '').toLowerCase() === 'color_update_requested'
    );
  }

  get canEditMockPunchColorImageUploads(): boolean {
    return this.isDesignerMasterColorUpdateMode;
  }

  private roleDisplay(role: SamplingWorkflowRole): string {
    if (role === 'designer_master') return 'Designer Master';
    if (role === 'production_master') return 'Production Manager';
    return 'Founder';
  }

  private transitionForCurrentAction(): { stage: string; status: string; stepNo: number; action: string; note: string } {
    if (this.currentWorkflowRole === 'designer_master' && this.currentStep === 4) {
      return {
        stage: 'ready_for_production_master',
        status: 'pending_production_master',
        stepNo: 13,
        action: 'submitted_for_production_master',
        note: 'Submitted after designer master stages.',
      };
    }
    if (this.currentWorkflowRole === 'production_master' && this.currentStep === 5) {
      return {
        stage: 'completed',
        status: 'approved',
        stepNo: 20,
        action: 'final_approved',
        note: 'Final sample approval completed by production manager.',
      };
    }
    if (this.currentWorkflowRole === 'founder' && this.currentStep === 5) {
      return {
        stage: 'completed',
        status: 'approved',
        stepNo: 20,
        action: 'final_approved',
        note: 'Final sample approval completed by founder.',
      };
    }
    return {
      stage: this.workflowStage || 'designer_master_draft',
      status: this.workflowStatus || 'draft',
      stepNo: this.workflowStepNo || 1,
      action: this.isUpdateMode ? 'updated' : 'created',
      note: 'Saved without stage transition.',
    };
  }

  private normalizeColorProcessImages(
    colors: AdditionalColorRow[],
    existing: any[]
  ): ColorProcessImageRow[] {
    const existingMap = new Map<string, any>();
    for (const x of existing || []) {
      const key = `${String(x?.['colorName'] || '').toLowerCase()}__${String(x?.['colorValue'] || '').toLowerCase()}`;
      existingMap.set(key, x);
    }
    return (colors || []).map((c) => {
      const key = `${String(c.colorName || '').toLowerCase()}__${String(c.colorValue || '').toLowerCase()}`;
      const prev = existingMap.get(key);
      return {
        id: genId(),
        colorName: c.colorName,
        colorValue: c.colorValue,
        imageUrl: String(prev?.['imageUrl'] || ''),
      };
    });
  }

  private syncColorProcessRowsWithAdditionalColors(): void {
    this.patternColorImages = this.normalizeColorProcessImages(this.additionalColors, this.patternColorImages);
    this.embroideryColorImages = this.normalizeColorProcessImages(this.additionalColors, this.embroideryColorImages);
    this.mockPunchColorImages = this.normalizeColorProcessImages(this.additionalColors, this.mockPunchColorImages);
  }

  private uploadColorProcessImage(
    event: Event,
    target: 'pattern' | 'embroidery' | 'mockPunch',
    rowId: string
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
    if (target === 'pattern') this.uploadingPatternColorImageId = rowId;
    if (target === 'embroidery') this.uploadingEmbroideryColorImageId = rowId;
    if (target === 'mockPunch') this.uploadingMockPunchColorImageId = rowId;

    const path = `stores/${this.storeId}/sampling/process/${target}/colors/${rowId}_${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        const apply = (rows: ColorProcessImageRow[]) =>
          rows.map((r) => (r.id === rowId ? { ...r, imageUrl: url } : r));
        if (target === 'pattern') this.patternColorImages = apply(this.patternColorImages);
        if (target === 'embroidery') this.embroideryColorImages = apply(this.embroideryColorImages);
        if (target === 'mockPunch') this.mockPunchColorImages = apply(this.mockPunchColorImages);
        this.toast.show('Color image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Color image upload failed', 'error');
      })
      .finally(() => {
        if (target === 'pattern') this.uploadingPatternColorImageId = '';
        if (target === 'embroidery') this.uploadingEmbroideryColorImageId = '';
        if (target === 'mockPunch') this.uploadingMockPunchColorImageId = '';
        input.value = '';
      });
  }

  onPatternColorImageSelected(event: Event, rowId: string): void {
    this.uploadColorProcessImage(event, 'pattern', rowId);
  }

  onEmbroideryColorImageSelected(event: Event, rowId: string): void {
    this.uploadColorProcessImage(event, 'embroidery', rowId);
  }

  onMockPunchColorImageSelected(event: Event, rowId: string): void {
    this.uploadColorProcessImage(event, 'mockPunch', rowId);
  }

  private colorKey(name: string, value: string): string {
    return `${String(name || '').trim().toLowerCase()}__${String(value || '').trim().toLowerCase()}`;
  }

  get mockPunchColorRowsForUi(): ColorProcessImageRow[] {
    const existing = new Map<string, ColorProcessImageRow>();
    for (const r of this.mockPunchColorImages || []) {
      existing.set(this.colorKey(r.colorName, r.colorValue), r);
    }
    return (this.additionalColors || []).map((c) => {
      const key = this.colorKey(c.colorName, c.colorValue);
      const prev = existing.get(key);
      return {
        id: prev?.id || genId(),
        colorName: c.colorName,
        colorValue: c.colorValue,
        imageUrl: prev?.imageUrl || '',
      };
    });
  }

  onMockPunchColorImageSelectedByColor(event: Event, colorName: string, colorValue: string): void {
    if (!this.canEditMockPunchColorImageUploads) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Image must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    const key = this.colorKey(colorName, colorValue);
    this.uploadingMockPunchColorImageId = key;

    const path = `stores/${this.storeId}/sampling/process/mockPunch/colors/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        const updated = [...(this.mockPunchColorImages || [])];
        const idx = updated.findIndex((x) => this.colorKey(x.colorName, x.colorValue) === key);
        if (idx >= 0) {
          updated[idx] = { ...updated[idx], imageUrl: url };
        } else {
          updated.push({
            id: genId(),
            colorName: (colorName || '').trim(),
            colorValue: (colorValue || '').trim(),
            imageUrl: url,
          });
        }
        this.mockPunchColorImages = updated;
        this.toast.show('Mock punch color image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Color image upload failed', 'error');
      })
      .finally(() => {
        this.uploadingMockPunchColorImageId = '';
        input.value = '';
      });
  }

  removeMockPunchColorImageByColor(colorName: string, colorValue: string): void {
    if (!this.canEditMockPunchColorImageUploads) return;
    const key = `${String(colorName || '').toLowerCase().trim()}__${String(colorValue || '').toLowerCase().trim()}`;
    if (!key) return;
    const rows = [...(this.mockPunchColorImages || [])];
    const idx = rows.findIndex((r) => this.colorKey(r.colorName, r.colorValue) === key);
    if (idx < 0 || !rows[idx].imageUrl) return;
    if (this.rawMaterialPreviewUrl === rows[idx].imageUrl) this.closeRawMaterialPreview();
    rows[idx] = { ...rows[idx], imageUrl: '' };
    this.mockPunchColorImages = rows;
    this.toast.show('Mock punch color image removed', 'info');
  }

  getApprovalStatusLabel(value: ApprovalState): string {
    if (value === 'APPROVED') return 'Approved';
    if (value === 'REWORK') return 'Rework Required';
    return 'Rejected';
  }

  private validateColorUpdateCompletion(): boolean {
    const rows = this.mockPunchColorRowsForUi;
    const pendingMock = rows.some((x) => !String(x.imageUrl || '').trim());
    if (pendingMock) {
      this.toast.show('Upload Mock Punch images for all requested colors', 'error');
      return false;
    }
    return true;
  }

  private buildTimelineEntry(
    action: string,
    fromStage: string,
    toStage: string,
    stepNo: number,
    note: string
  ): WorkflowTimelineEntry {
    return {
      at: Timestamp.now(),
      byRole: this.currentWorkflowRole,
      byLabel: this.roleDisplay(this.currentWorkflowRole),
      action,
      fromStage,
      toStage,
      workflowStepNo: stepNo,
      workflowStepTitle: getStepTitle(stepNo),
      note,
    };
  }

  get timelineEntriesForUi(): WorkflowTimelineEntry[] {
    const list = Array.isArray(this.workflowTimeline) ? [...this.workflowTimeline] : [];
    list.sort((a: any, b: any) => this.timelineAtMs(b) - this.timelineAtMs(a));
    return list;
  }

  formatTimelineAt(entry: any): string {
    const ms = this.timelineAtMs(entry);
    if (!ms) return '—';
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return '—';
    }
  }

  formatTimelineAction(action: string | null | undefined): string {
    return String(action || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private timelineAtMs(entry: any): number {
    const raw = entry?.at;
    if (!raw) return 0;
    const asDate = raw?.toDate?.();
    if (asDate instanceof Date) return asDate.getTime();
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw === 'number') return raw;
    const parsed = Date.parse(String(raw));
    return Number.isNaN(parsed) ? 0 : parsed;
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

  private toDesignerCodeToken(name: string): string {
    const cleaned = String(name || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (!cleaned) return 'DES';
    return cleaned.slice(0, 4);
  }

  regenerateStyleCode(): void {
    const y = new Date().getFullYear();
    const r = Math.floor(1000 + Math.random() * 9000);
    const token = this.toDesignerCodeToken(this.initiatedBy);
    this.styleNo = `DSG-${token}-${y}-${r}`;
    this.designNo = this.styleNo;
    this.designNumberManuallyEdited = false;
    void this.checkDesignNumberDuplicate();
  }

  onDesignerNameChange(): void {
    if (!this.designNumberManuallyEdited && !this.isUpdateMode) {
      this.regenerateStyleCode();
      return;
    }
    void this.checkDesignNumberDuplicate();
  }

  onDesignNumberManualChange(): void {
    this.styleNo = (this.styleNo || '').toUpperCase().replace(/\s+/g, '');
    this.designNo = this.styleNo;
    this.designNumberManuallyEdited = true;
    void this.checkDesignNumberDuplicate();
  }

  private async checkDesignNumberDuplicate(): Promise<void> {
    const code = (this.styleNo || '').trim();
    this.designNumberDuplicate = false;
    this.designNumberDuplicateMessage = '';
    if (!this.storeId || !code) return;
    const seq = ++this.designNumberCheckSeq;
    this.checkingDesignNumberDuplicate = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/manufactureSamples`);
      const [styleSnap, designSnap] = await Promise.all([
        getDocs(query(ref, where('styleNo', '==', code), limit(5))),
        getDocs(query(ref, where('designNo', '==', code), limit(5))),
      ]);
      if (seq !== this.designNumberCheckSeq) return;
      const ids = new Set<string>([...styleSnap.docs, ...designSnap.docs].map((d) => d.id));
      if (this.isUpdateMode && this.updateSampleId) ids.delete(this.updateSampleId);
      this.designNumberDuplicate = ids.size > 0;
      if (this.designNumberDuplicate) {
        this.designNumberDuplicateMessage = `Design number "${code}" already exists. Please use a different number.`;
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (seq === this.designNumberCheckSeq) this.checkingDesignNumberDuplicate = false;
    }
  }

  private generateFinalStyleNo(): string {
    const y = new Date().getFullYear();
    const r = Math.floor(1000 + Math.random() * 9000);
    return `STL-${y}-${r}`;
  }

  private isDesignNo(code: string): boolean {
    return /^DSG-/i.test((code || '').trim());
  }

  private isStyleNo(code: string): boolean {
    return /^STL-/i.test((code || '').trim());
  }

  private resolveCodesForSave(action?: string): { styleNo: string; designNo: string } {
    let styleNo = (this.styleNo || '').trim();
    let designNo = (this.designNo || '').trim();

    if (!styleNo) {
      this.regenerateStyleCode();
      styleNo = (this.styleNo || '').trim();
      designNo = (this.designNo || '').trim();
    }

    if (this.isDesignNo(styleNo) && !designNo) {
      designNo = styleNo;
    }

    if (action === 'final_approved') {
      if (!this.isStyleNo(styleNo)) {
        styleNo = this.generateFinalStyleNo();
      }
      if (!designNo && this.isDesignNo(this.styleNo || '')) {
        designNo = (this.styleNo || '').trim();
      }
      this.styleNo = styleNo;
      this.designNo = designNo;
      return { styleNo, designNo };
    }

    this.styleNo = styleNo;
    this.designNo = designNo || (this.isDesignNo(styleNo) ? styleNo : '');
    return { styleNo: this.styleNo, designNo: this.designNo };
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

  private async loadVendorOptions(): Promise<void> {
    if (!this.storeId) return;
    try {
      const snap = await getDocs(collection(this.firestore, `stores/${this.storeId}/vendors`));
      const names = snap.docs
        .map((d) => d.data() as any)
        .filter((v) => {
          const status = String(v?.status ?? '').toLowerCase();
          if (!status) return true;
          return status !== 'inactive';
        })
        .map((v) => String(v?.name ?? v?.businessName ?? '').trim())
        .filter(Boolean);
      this.vendorOptions = Array.from(new Set(names.map((x) => x.toLowerCase()))).map((k) => {
        const found = names.find((n) => n.toLowerCase() === k);
        return found || k;
      });
    } catch (e) {
      console.error(e);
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

  get productComponentOptions(): string[] {
    const seen = new Set<string>();
    const options: string[] = [];
    for (const row of this.productComponents) {
      const name = (row.componentName || '').trim();
      const colour = (row.colour || '').trim();
      if (!name && !colour) continue;
      const label = name && colour ? `${name} / ${colour}` : name || colour;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      options.push(label);
    }
    return options;
  }

  get canEditSampleFabricRequirements(): boolean {
    return this.currentWorkflowRole === 'designer_master' || this.currentWorkflowRole === 'founder';
  }

  get canViewSampleFabricRequirements(): boolean {
    if (this.currentWorkflowRole === 'designer_master') return true;
    if (this.currentWorkflowRole === 'founder') return true;
    if (this.currentWorkflowRole === 'production_master') {
      return this.sampleFabricRequirementRows.length > 0;
    }
    return false;
  }

  get canSendSampleRequirements(): boolean {
    if (!this.storeId) return false;
    if (!this.canEditSampleFabricRequirements) return false;
    if (!this.sampleFabricRequirementRows.length) return false;
    return this.sampleFabricRequirementRows.every((x) => {
      const part = (x.partComponent || '').trim();
      const material = (x.materialName || '').trim();
      const vendor = (x.vendorName || '').trim();
      const qty = Number(x.quantity || 0);
      return !!part && !!material && !!vendor && qty > 0;
    });
  }

  get sampleRequirementMaterialOptions(): string[] {
    const seen = new Set<string>();
    const options: string[] = [];
    for (const row of this.rawMaterialRows) {
      const material = (row.materialName || '').trim();
      if (!material) continue;
      const key = material.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      options.push(material);
    }
    return options;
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
        colorCodeOrName: '',
        materialImage: '',
        usagePerPc: 0,
        uom: 'Meters',
        extraFabricPct: 0,
        rate: 0,
      },
    ];
    this.syncSampleRequirementMaterialDefaults();
  }

  removeRawMaterialRow(id: string): void {
    if (this.rawMaterialRows.length <= 1) return;
    this.rawMaterialRows = this.rawMaterialRows.filter((r) => r.id !== id);
    this.syncSampleRequirementMaterialDefaults();
  }

  onRawMaterialNameChanged(): void {
    this.syncSampleRequirementMaterialDefaults();
  }

  addSampleFabricRequirementRow(): void {
    if (!this.canEditSampleFabricRequirements) return;
    this.sampleFabricRequirementRows = [
      ...this.sampleFabricRequirementRows,
      {
        id: genId(),
        partComponent: '',
        materialName: '',
        vendorName: '',
        quantity: 0,
        uom: 'Meters',
        lots: null,
        rolls: null,
      },
    ];
    this.syncSampleRequirementMaterialDefaults();
  }

  removeSampleFabricRequirementRow(id: string): void {
    if (!this.canEditSampleFabricRequirements) return;
    this.sampleFabricRequirementRows = this.sampleFabricRequirementRows.filter((r) => r.id !== id);
  }

  onVendorRequirementChange(row: SampleFabricRequirementRow): void {
    if (!row) return;
    if (row.vendorName !== '__add_new_vendor__') return;
    row.vendorName = '';
    this.sampleFabricRequirementRows = [...this.sampleFabricRequirementRows];
    this.openVendorModuleInNewTab();
  }

  async sendSampleRequirementsToBom(): Promise<void> {
    if (!this.storeId || !this.canSendSampleRequirements) return;
    this.sendingSampleRequirements = true;
    try {
      if (!this.updateSampleId) {
        const codes = this.resolveCodesForSave();
        const payload = this.buildAutoDraftPayload(codes);
        const createdRef = await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`), payload);
        this.updateSampleId = createdRef.id;
        this.isUpdateMode = true;
      }
      const normalizedStyleNo = (this.styleNo || '').trim();
      const requirementSheetId = `sampling_${this.updateSampleId}`;
      const requirementSheetDocRef = doc(this.firestore, `stores/${this.storeId}/requirementSheets/${requirementSheetId}`);
      const existingSheetSnap = await getDoc(requirementSheetDocRef);
      const createdAt = existingSheetSnap.exists() ? (existingSheetSnap.data() as any)?.['createdAt'] : Timestamp.now();

      const payload = {
        id: requirementSheetId,
        salesOrderId: '',
        salesOrderNumber: '',
        styleId: this.updateSampleId,
        styleNo: normalizedStyleNo,
        styleName: (this.sampleName || '').trim(),
        targetQty: Number(this.totalQty || 0),
        buyerEntity: (this.buyer || '').trim(),
        status: 'DRAFT',
        poStatus: 'PENDING',
        components: this.sampleFabricRequirementRows.map((x) => {
          const materialName = (x.materialName || '').trim();
          const rawMatch = this.rawMaterialRows.find(
            (r) => (r.materialName || '').trim().toLowerCase() === materialName.toLowerCase()
          );
          const qty = Number(x.quantity || 0);
          return {
            category: 'FABRIC',
            description: materialName,
            color: (rawMatch?.colorCodeOrName || '').trim(),
            unit: (x.uom || 'Meters').toUpperCase(),
            avgConsumption: qty,
            netRequirement: qty,
            agreedW: 0,
            agreedL: 0,
            targetVendor: (x.vendorName || '').trim(),
            drop: false,
            lots: x.lots == null ? null : Number(x.lots),
            rolls: x.rolls == null ? null : Number(x.rolls),
            source: 'sampling_fabric_requirement',
            partComponent: (x.partComponent || '').trim(),
          };
        }),
        updatedAt: Timestamp.now(),
        createdAt,
        source: 'sampling_fabric_requirement',
        sourceLabel: 'Sampling',
        sourceByName: (this.initiatedBy || '').trim() || 'Unknown',
        sourceByRole: this.currentWorkflowRole,
      };

      await setDoc(requirementSheetDocRef, payload);

      await setDoc(
        doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`),
        {
          sampleFabricRequirementsSentAt: Timestamp.now(),
          sampleFabricRequirementsSentByRole: this.currentWorkflowRole,
        },
        { merge: true }
      );
      await this.pushWorkflowNotification(
        this.updateSampleId,
        'production master',
        'New sample requirement sent',
        `${this.sampleName || this.styleNo} requirement has been sent to Requirement Sheets & BOM Planning.`
      );
      this.toast.show('Requirement sheet synced successfully', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to send requirement to BOM planning', 'error');
    } finally {
      this.sendingSampleRequirements = false;
    }
  }

  private syncSampleRequirementMaterialDefaults(): void {
    const options = this.sampleRequirementMaterialOptions;
    if (options.length !== 1 || !this.sampleFabricRequirementRows.length) return;
    const only = options[0];
    let changed = false;
    this.sampleFabricRequirementRows = this.sampleFabricRequirementRows.map((r) => {
      if ((r.materialName || '').trim()) return r;
      changed = true;
      return { ...r, materialName: only };
    });
    if (!changed) return;
  }

  openVendorModuleInNewTab(): void {
    if (!this.storeId) return;
    const url = `/stores/${this.storeId}/manufacture-purchase/vendor/add`;
    window.open(url, '_blank', 'noopener');
  }

  onRawMaterialImageSelected(event: Event, rowId: string): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.storeId) return;
    const max = 5 * 1024 * 1024;
    if (file.size > max) {
      this.toast.show('Image must be 5MB or smaller', 'error');
      input.value = '';
      return;
    }
    this.uploadingRawMaterialImageId = rowId;
    const path = `stores/${this.storeId}/sampling/raw-materials/${rowId}_${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, path);
    uploadBytes(storageRef, file)
      .then(() => getDownloadURL(storageRef))
      .then((url) => {
        const row = this.rawMaterialRows.find((x) => x.id === rowId);
        if (!row) return;
        row.materialImage = url;
        this.rawMaterialRows = [...this.rawMaterialRows];
        this.toast.show('Material image uploaded', 'success');
      })
      .catch((e) => {
        console.error(e);
        this.toast.show('Material image upload failed', 'error');
      })
      .finally(() => {
        this.uploadingRawMaterialImageId = '';
        input.value = '';
      });
  }

  removeRawMaterialImage(rowId: string): void {
    const row = this.rawMaterialRows.find((x) => x.id === rowId);
    if (!row) return;
    row.materialImage = '';
    this.rawMaterialRows = [...this.rawMaterialRows];
    this.toast.show('Material image removed', 'info');
  }

  openRawMaterialPreview(url: string): void {
    if (!url) return;
    this.rawMaterialPreviewUrl = url;
  }

  closeRawMaterialPreview(): void {
    this.rawMaterialPreviewUrl = '';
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

  removeReferenceImage(): void {
    if (!this.image) return;
    if (this.rawMaterialPreviewUrl === this.image) this.closeRawMaterialPreview();
    this.image = '';
    this.toast.show('Reference image removed', 'info');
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

  removeDesignSketch(): void {
    if (!this.designSketchUrl) return;
    if (this.rawMaterialPreviewUrl === this.designSketchUrl) this.closeRawMaterialPreview();
    this.designSketchUrl = '';
    this.toast.show('Design sketch removed', 'info');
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

  removeFinishedImage(): void {
    if (!this.finishedSampleImage) return;
    if (this.rawMaterialPreviewUrl === this.finishedSampleImage) this.closeRawMaterialPreview();
    this.finishedSampleImage = '';
    this.toast.show('Finished image removed', 'info');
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

  removeProcessImage(target: 'pattern' | 'embroidery' | 'mockPunch'): void {
    if (target === 'pattern' && this.patternImage) {
      if (this.rawMaterialPreviewUrl === this.patternImage) this.closeRawMaterialPreview();
      this.patternImage = '';
      this.toast.show('Pattern image removed', 'info');
      return;
    }
    if (target === 'embroidery' && this.embroideryImage) {
      if (this.rawMaterialPreviewUrl === this.embroideryImage) this.closeRawMaterialPreview();
      this.embroideryImage = '';
      this.toast.show('Embroidery image removed', 'info');
      return;
    }
    if (target === 'mockPunch' && this.mockPunchImage) {
      if (this.rawMaterialPreviewUrl === this.mockPunchImage) this.closeRawMaterialPreview();
      this.mockPunchImage = '';
      this.toast.show('Mock punch image removed', 'info');
    }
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

  addAdditionalColor(): void {
    this.closeRawMaterialPreview();
    this.additionalColors = [...this.additionalColors, { id: genId(), colorName: '', colorValue: '' }];
    if (this.currentStep === 4) {
      this.syncColorProcessRowsWithAdditionalColors();
    }
  }

  removeAdditionalColor(id: string): void {
    this.closeRawMaterialPreview();
    this.additionalColors = this.additionalColors.filter((x) => x.id !== id);
    if (this.currentStep === 4) {
      this.syncColorProcessRowsWithAdditionalColors();
    }
  }

  async sendBackForColorUpdate(): Promise<void> {
    if (!this.isUpdateMode || !this.updateSampleId || !this.storeId) return;
    if (!this.additionalColors.length) {
      this.toast.show('Add at least one color before sending back', 'error');
      return;
    }
    this.saving = true;
    try {
      const timelineEntry = this.buildTimelineEntry(
        'sent_back_for_color_update',
        this.workflowStage || 'ready_for_production_master',
        'color_update_requested',
        11,
        'Production master requested color-wise process image updates.'
      );
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`), {
        workflowStage: 'color_update_requested',
        workflowStatus: 'pending_designer_master_color_update',
        workflowStepNo: 11,
        workflowStepTitle: getStepTitle(11),
        workflowTimeline: [...(this.workflowTimeline || []), timelineEntry],
        additionalColors: this.additionalColors
          .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
          .map((x) => ({
            colorName: (x.colorName || '').trim(),
            colorValue: (x.colorValue || '').trim(),
          })),
        updatedAt: Timestamp.now(),
      });
      await this.pushWorkflowNotification(
        this.updateSampleId,
        'designer master',
        'Color update requested by production master',
        `${this.sampleName || this.styleNo}: please upload color-wise Pattern/Embroidery/Mock Punch images.`
      );
      this.toast.show('Sent back to Designer Master for color update', 'success');
      await this.router.navigate(['/stores', this.storeId, 'manufacture-sampling', 'approvals']);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to send back for color update', 'error');
    } finally {
      this.saving = false;
    }
  }

  goBackToList(): void {
    if (this.saving) return;
    this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
  }

  goToStep(n: number): void {
    if (n < 1 || n > 5) return;
    if (!this.canAccessStep(n)) return;
    this.closeRawMaterialPreview();
    if (n === 4) {
      this.syncColorProcessRowsWithAdditionalColors();
    }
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
      if (this.checkingDesignNumberDuplicate) {
        this.toast.show('Checking design number availability, please wait', 'error');
        return false;
      }
      if (this.designNumberDuplicate) {
        this.toast.show('Design number already exists. Please use a different number.', 'error');
        return false;
      }
      return true;
    }
    return true;
  }

  nextStep(): void {
    this.closeRawMaterialPreview();
    if (this.currentStep < this.maxAccessibleStep) this.currentStep++;
  }

  prevStep(): void {
    this.closeRawMaterialPreview();
    if (this.currentStep > 1) this.currentStep--;
  }

  @HostListener('document:keydown.escape')
  onEscapeClosePreview(): void {
    this.closeRawMaterialPreview();
  }

  private async pushWorkflowNotification(
    sampleId: string,
    targetRole: 'designer master' | 'production master' | 'founder',
    title: string,
    message: string
  ): Promise<void> {
    const notifId = `sampling_${sampleId}_${targetRole.replace(/\s+/g, '_')}_${Date.now()}`;
    await setDoc(
      doc(this.firestore, `stores/${this.storeId}/notifications/${notifId}`),
      {
        type: 'sampling_workflow',
        title,
        message,
        sampleId,
        targetRole,
        isRead: false,
        createdAt: new Date(),
      },
      { merge: true }
    );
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

  private hasDraftContent(): boolean {
    if ((this.sampleName || '').trim()) return true;
    if ((this.initiatedBy || '').trim()) return true;
    if ((this.category || '').trim()) return true;
    if ((this.buyer || '').trim()) return true;
    if ((this.patternInput || '').trim()) return true;
    if ((this.buyerComments || '').trim()) return true;
    if ((this.image || '').trim()) return true;
    if ((this.designSketchUrl || '').trim()) return true;
    if ((this.finishedSampleImage || '').trim()) return true;
    if ((this.productComponents || []).some((x) => (x.componentName || '').trim() || (x.colour || '').trim())) return true;
    if ((this.rawMaterialRows || []).some((x) => (x.materialName || '').trim())) return true;
    if ((this.sampleFabricRequirementRows || []).some((x) => (x.materialName || '').trim() || Number(x.quantity || 0) > 0)) return true;
    if ((this.additionalColors || []).some((x) => (x.colorName || '').trim() || (x.colorValue || '').trim())) return true;
    return false;
  }

  private getLocalDraftKey(): string {
    return `${this.localDraftKeyPrefix}${this.storeId || 'default'}`;
  }

  private clearLocalDraftCache(): void {
    if (!this.storeId) return;
    try {
      localStorage.removeItem(this.getLocalDraftKey());
    } catch (e) {
      console.error(e);
    }
  }

  private saveDraftToLocalCache(): void {
    if (!this.storeId) return;
    if (!this.hasDraftContent()) return;
    try {
      const codes = this.resolveCodesForSave();
      const snapshot = {
        styleNo: codes.styleNo,
        designNo: codes.designNo,
        sampleName: this.sampleName,
        initiatedBy: this.initiatedBy,
        buyer: this.buyer,
        category: this.category,
        season: this.season,
        targetPrice: this.targetPrice,
        samplingEntryStatus: this.samplingEntryStatus,
        image: this.image,
        designSketchUrl: this.designSketchUrl,
        finishedSampleImage: this.finishedSampleImage,
        patternInput: this.patternInput,
        buyerComments: this.buyerComments,
        productComponents: this.productComponents,
        rawMaterialRows: this.rawMaterialRows,
        sampleFabricRequirementRows: this.sampleFabricRequirementRows,
        additionalColors: this.additionalColors,
        savedAt: Date.now(),
      };
      localStorage.setItem(this.getLocalDraftKey(), JSON.stringify(snapshot));
    } catch (e) {
      console.error(e);
    }
  }

  private restoreDraftFromLocalCache(): void {
    if (!this.storeId || this.isUpdateMode) return;
    try {
      const raw = localStorage.getItem(this.getLocalDraftKey());
      if (!raw) return;
      const useSavedDraft = window.confirm('A saved draft is available. Do you want to continue with it?');
      if (!useSavedDraft) {
        localStorage.removeItem(this.getLocalDraftKey());
        return;
      }
      const d = JSON.parse(raw) as any;
      if (!d || typeof d !== 'object') return;
      if ((this.sampleName || '').trim()) return;
      this.styleNo = String(d.styleNo ?? this.styleNo);
      this.designNo = String(d.designNo ?? this.designNo);
      this.sampleName = String(d.sampleName ?? this.sampleName);
      this.initiatedBy = String(d.initiatedBy ?? this.initiatedBy);
      this.buyer = String(d.buyer ?? this.buyer);
      this.category = String(d.category ?? this.category);
      this.season = String(d.season ?? this.season);
      this.targetPrice = d.targetPrice != null ? Number(d.targetPrice) : this.targetPrice;
      this.samplingEntryStatus = String(d.samplingEntryStatus ?? this.samplingEntryStatus);
      this.image = String(d.image ?? this.image);
      this.designSketchUrl = String(d.designSketchUrl ?? this.designSketchUrl);
      this.finishedSampleImage = String(d.finishedSampleImage ?? this.finishedSampleImage);
      this.patternInput = String(d.patternInput ?? this.patternInput);
      this.buyerComments = String(d.buyerComments ?? this.buyerComments);
      if (Array.isArray(d.productComponents) && d.productComponents.length) this.productComponents = d.productComponents;
      if (Array.isArray(d.rawMaterialRows) && d.rawMaterialRows.length) this.rawMaterialRows = d.rawMaterialRows;
      if (Array.isArray(d.sampleFabricRequirementRows)) this.sampleFabricRequirementRows = d.sampleFabricRequirementRows;
      if (Array.isArray(d.additionalColors)) this.additionalColors = d.additionalColors;
    } catch (e) {
      console.error(e);
    }
  }

  private buildAutoDraftPayload(codes: { styleNo: string; designNo: string }): any {
    return this.stripUndefinedDeep({
      styleNo: (codes.styleNo || '').trim(),
      designNo: (codes.designNo || '').trim(),
      sampleName: (this.sampleName || '').trim(),
      image: (this.image || '').trim(),
      buyer: (this.buyer || '').trim(),
      initiatedBy: (this.initiatedBy || '').trim(),
      category: (this.category || '').trim(),
      season: (this.season || '').trim(),
      samplingEntryStatus: 'Draft',
      workflowStage: this.workflowStage || 'designer_master_draft',
      workflowStatus: this.workflowStatus || 'draft',
      workflowStepNo: this.workflowStepNo || 1,
      workflowStepTitle: this.workflowStepTitle || getStepTitle(this.workflowStepNo || 1),
      patternInput: (this.patternInput || '').trim(),
      designSketch: (this.designSketchUrl || '').trim(),
      finishedSampleImage: (this.finishedSampleImage || '').trim(),
      targetPrice: Number(this.targetPrice || 0),
      colours: this.buildColoursFromComponents(),
      productComponents: this.buildProductComponentsPayload(),
      customStyleDetails: this.buildCustomStyleDetailsPayload(),
      rawMaterialCosting: this.rawMaterialRows.map((r) => ({
        type: r.type,
        partComponent: (r.partComponent || '').trim(),
        materialName: (r.materialName || '').trim(),
        colorCodeOrName: (r.colorCodeOrName || '').trim(),
        materialImage: (r.materialImage || '').trim(),
        usagePerPc: Number(r.usagePerPc || 0),
        uom: (r.uom || '').trim(),
        extraFabricPct: Number(r.extraFabricPct || 0),
        rate: Number(r.rate || 0),
        totalCostPerPc: this.getRawMaterialTotal(r),
      })),
      sampleFabricRequirements: this.sampleFabricRequirementRows
        .filter(
          (x) =>
            (x.partComponent || '').trim() ||
            (x.materialName || '').trim() ||
            (x.vendorName || '').trim() ||
            Number(x.quantity || 0) > 0
        )
        .map((x) => ({
          partComponent: (x.partComponent || '').trim(),
          materialName: (x.materialName || '').trim(),
          vendorName: (x.vendorName || '').trim(),
          quantity: Number(x.quantity || 0),
          uom: x.uom || 'Meters',
          lots: x.lots == null ? null : Number(x.lots),
          rolls: x.rolls == null ? null : Number(x.rolls),
        })),
      additionalColors: this.additionalColors
        .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
        .map((x) => ({
          colorName: (x.colorName || '').trim(),
          colorValue: (x.colorValue || '').trim(),
        })),
      updatedAt: Timestamp.now(),
      draftAutoSavedAt: Timestamp.now(),
    });
  }

  private async autoSaveDraftOnExit(): Promise<void> {
    if (!this.storeId) return;
    if (this.saving || this.autoDraftSaving) return;
    if (!this.hasDraftContent()) return;
    this.saveDraftToLocalCache();
    this.autoDraftSaving = true;
    try {
      const codes = this.resolveCodesForSave();
      const payload = this.buildAutoDraftPayload(codes);
      if (this.isUpdateMode && this.updateSampleId) {
        await setDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`), payload, {
          merge: true,
        });
      } else {
        const createdRef = await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`), payload);
        this.isUpdateMode = true;
        this.updateSampleId = createdRef.id;
      }
    } catch (e) {
      console.error(e);
    } finally {
      this.autoDraftSaving = false;
    }
  }

  async submit(): Promise<void> {
    if (!this.storeId) return;
    if (this.checkingDesignNumberDuplicate) {
      this.toast.show('Checking design number availability, please wait', 'error');
      return;
    }
    if (this.designNumberDuplicate) {
      this.toast.show('Design number already exists. Please use a different number.', 'error');
      return;
    }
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
        const transition = this.transitionForCurrentAction();
        const previousStyleNo = String(this.styleNo || '').trim();
        const codes = this.resolveCodesForSave(transition.action);
        const timelineEntry = this.buildTimelineEntry(
          transition.action,
          this.workflowStage || 'designer_master_draft',
          transition.stage,
          transition.stepNo,
          transition.note
        );
        const extraCodeLifecycleEntries: WorkflowTimelineEntry[] = [];
        if (transition.action === 'final_approved') {
          if (this.isDesignNo(previousStyleNo) && this.isStyleNo(codes.styleNo)) {
            extraCodeLifecycleEntries.push(
              this.buildTimelineEntry(
                'converted_design_to_style',
                this.workflowStage || 'ready_for_founder',
                this.workflowStage || 'ready_for_founder',
                20,
                `Design number ${previousStyleNo} converted to style number ${codes.styleNo}.`
              )
            );
          }
        }
      const isColorUpdateCycle =
        this.currentWorkflowRole === 'designer_master' &&
        String(this.workflowStage || '').toLowerCase() === 'color_update_requested';
      if (isColorUpdateCycle) {
        this.syncColorProcessRowsWithAdditionalColors();
        if (!this.validateColorUpdateCompletion()) {
          this.saving = false;
          return;
        }
      }
        await setDoc(
          doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`),
          {
            styleNo: codes.styleNo,
            designNo: codes.designNo,
            sampleName: this.sampleName.trim(),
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
              colorCodeOrName: (r.colorCodeOrName || '').trim(),
              materialImage: (r.materialImage || '').trim(),
              usagePerPc: Number(r.usagePerPc || 0),
              uom: (r.uom || '').trim(),
              extraFabricPct: Number(r.extraFabricPct || 0),
              rate: Number(r.rate || 0),
              totalCostPerPc: this.getRawMaterialTotal(r),
            })),
            sampleFabricRequirements: this.sampleFabricRequirementRows
              .filter(
                (x) =>
                  (x.partComponent || '').trim() ||
                  (x.materialName || '').trim() ||
                  (x.vendorName || '').trim() ||
                  Number(x.quantity || 0) > 0
              )
              .map((x) => ({
                partComponent: (x.partComponent || '').trim(),
                materialName: (x.materialName || '').trim(),
                vendorName: (x.vendorName || '').trim(),
                quantity: Number(x.quantity || 0),
                uom: x.uom || 'Meters',
                lots: x.lots == null ? null : Number(x.lots),
                rolls: x.rolls == null ? null : Number(x.rolls),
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
            additionalColors: this.additionalColors
              .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
              .map((x) => ({
                colorName: (x.colorName || '').trim(),
                colorValue: (x.colorValue || '').trim(),
              })),
            patternColorImages: this.patternColorImages
              .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
              .map((x) => ({
                colorName: (x.colorName || '').trim(),
                colorValue: (x.colorValue || '').trim(),
                imageUrl: (x.imageUrl || '').trim(),
              })),
            embroideryColorImages: this.embroideryColorImages
              .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
              .map((x) => ({
                colorName: (x.colorName || '').trim(),
                colorValue: (x.colorValue || '').trim(),
                imageUrl: (x.imageUrl || '').trim(),
              })),
            mockPunchColorImages: this.mockPunchColorImages
              .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
              .map((x) => ({
                colorName: (x.colorName || '').trim(),
                colorValue: (x.colorValue || '').trim(),
                imageUrl: (x.imageUrl || '').trim(),
              })),
            costEstimate: this.aggregatedPcCost.toFixed(2),
            workflowStage: transition.stage,
            workflowStatus: transition.status,
            workflowStepNo: transition.stepNo,
            workflowStepTitle: getStepTitle(transition.stepNo),
            workflowTimeline: [...(this.workflowTimeline || []), ...extraCodeLifecycleEntries, timelineEntry],
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        );

        if (transition.action === 'submitted_for_designer_master') {
          await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`), {
            submittedByDesignerAt: Timestamp.now(),
          });
          await this.pushWorkflowNotification(
            this.updateSampleId,
            'designer master',
            'Sampling ready for designer master review',
            `${this.sampleName || this.styleNo} has been submitted by designer.`
          );
          this.toast.show('Submitted to Designer Master', 'success');
        } else if (transition.action === 'submitted_for_production_master') {
          const payload: any = {
            submittedByDesignerMasterAt: Timestamp.now(),
          };
          if (isColorUpdateCycle) {
            payload.workflowStage = 'ready_for_production_master';
            payload.workflowStatus = 'pending_production_master';
            payload.workflowStepNo = 14;
            payload.workflowStepTitle = getStepTitle(14);
          }
          await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`), payload);
          await this.pushWorkflowNotification(
            this.updateSampleId,
            'production master',
            'Sampling ready for production master',
            `${this.sampleName || this.styleNo} has been approved by designer master.`
          );
          this.toast.show('Submitted to Production Master', 'success');
        } else if (transition.action === 'final_approved') {
          await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${this.updateSampleId}`), {
            finalizedByProductionMasterAt: Timestamp.now(),
          });
          this.toast.show('Sample finalized by Production Manager', 'success');
        } else {
          this.toast.show('Sample updated', 'success');
        }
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
      this.toast.show('Design number and name are required', 'error');
      return;
    }
    const codes = this.resolveCodesForSave();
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
      styleNo: codes.styleNo,
      designNo: codes.designNo,
      sampleName: this.sampleName.trim(),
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
        colorCodeOrName: (r.colorCodeOrName || '').trim(),
        materialImage: (r.materialImage || '').trim(),
        usagePerPc: Number(r.usagePerPc || 0),
        uom: (r.uom || '').trim(),
        extraFabricPct: Number(r.extraFabricPct || 0),
        rate: Number(r.rate || 0),
        totalCostPerPc: this.getRawMaterialTotal(r),
      })),
      sampleFabricRequirements: this.sampleFabricRequirementRows
        .filter(
          (x) =>
            (x.partComponent || '').trim() ||
            (x.materialName || '').trim() ||
            (x.vendorName || '').trim() ||
            Number(x.quantity || 0) > 0
        )
        .map((x) => ({
          partComponent: (x.partComponent || '').trim(),
          materialName: (x.materialName || '').trim(),
          vendorName: (x.vendorName || '').trim(),
          quantity: Number(x.quantity || 0),
          uom: x.uom || 'Meters',
          lots: x.lots == null ? null : Number(x.lots),
          rolls: x.rolls == null ? null : Number(x.rolls),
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
      additionalColors: this.additionalColors
        .filter((x) => x.colorName?.trim() || x.colorValue?.trim())
        .map((x) => ({
          colorName: (x.colorName || '').trim(),
          colorValue: (x.colorValue || '').trim(),
        })),
      date: new Date().toISOString().split('T')[0],
      sizeBreakdown: this.sizeBreakdown || [],
      totalQty: this.totalQty || 0,
      workflowStage: 'designer_master_draft',
      workflowStatus: 'draft',
      workflowStepNo: 1,
      workflowStepTitle: getStepTitle(1),
      workflowTimeline: [
        this.buildTimelineEntry(
          'created',
          'draft',
          'designer_master_draft',
          1,
          'Sample created by designer master.'
        ),
      ],
      createdAt: Timestamp.now(),
    };

    const payloadToSave = this.stripUndefinedDeep(payload);
    this.saving = true;
    try {
      const createdRef = await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureSamples`), payloadToSave);
      if (this.currentWorkflowRole === 'designer_master' && this.currentStep === 4) {
        const toProductionEntry = this.buildTimelineEntry(
          'submitted_for_production_master',
          'designer_master_draft',
          'ready_for_production_master',
          14,
          'Submitted after designer master stages.'
        );
        await updateDoc(doc(this.firestore, `stores/${this.storeId}/manufactureSamples/${createdRef.id}`), {
          workflowStage: 'ready_for_production_master',
          workflowStatus: 'pending_production_master',
          workflowStepNo: 14,
          workflowStepTitle: getStepTitle(14),
          workflowTimeline: [...(payloadToSave.workflowTimeline || []), toProductionEntry],
          submittedByDesignerMasterAt: Timestamp.now(),
        });
        await this.pushWorkflowNotification(
          createdRef.id,
          'production master',
          'Sampling ready for production manager review',
          `${this.sampleName || this.styleNo} has been submitted by designer master.`
        );
        this.toast.show('Sample created and sent to Production Manager', 'success');
      } else {
        this.toast.show('Sample created', 'success');
      }
      await this.router.navigate(['/stores', this.storeId, 'manufacture-sampling']);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to create sample', 'error');
    } finally {
      this.saving = false;
    }
  }
}
