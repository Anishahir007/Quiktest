import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import {
  Firestore, doc, getDoc, setDoc, collection, getDocs,
  Timestamp, writeBatch, limit, query, startAfter, orderBy, runTransaction, deleteField
} from '@angular/fire/firestore';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL
} from '@angular/fire/storage';
import { ActivatedRoute, Router } from '@angular/router';
import { v4 as uuidv4 } from 'uuid';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { buildKeywords, slugify } from '../search-keywords.util';
import {
  computeSkuPrefix,
  formatSkuWithSequence,
  skuGenerationRequiresProductName,
  skuSettingsFromCustomisation,
  type SkuGenerationSettings
} from '../../sku-generation.util';
import {
  aggregateSizesFromColorVariants,
  ColorVariantDoc,
  ColorVariantSetConfig,
  totalInventoryFromColorVariants,
  variantStockKey
} from '../product-color-variant.util';
import { PlanService } from '../../../services/plan.service';
import { AuthService } from '../../../services/auth.service';
import { GeminiCloudService } from '../../../services/gemini-cloud.service';

type AttributeKey = 'category'|'color'|'fabric'|'fit'|'neckline'|'sleeveType'|'pattern';
type AttrSuggestion = { value: string; score: number };

type SizeRow = {
  label: string;
  inventory: number;
  price: number;
  moq: number;
};

type ColorVariantMedia = { id: string; file?: File; url: string };
type ColorVariantForm = {
  id: string;
  color: string;
  mediaItems: ColorVariantMedia[];
  featureIndex: number;
  sizes: SizeRow[];
  setConfig: ColorVariantSetConfig;
  /** Index into contiguous sets from this variant’s sizes (Sell as Set dropdown). */
  selectedSetIndex: number;
};

type SetConfig = {
  enabled: boolean;
  setLabels: string[];
  moqSets: number;
  pricePerSet?: number|null;
};

/** Mirrors locations component structure for Location → Floor → Room → Rack (each rack has its own rows) */
type LocationRack = { name: string; rows: string[] };
type LocationRoom = { name: string; racks: LocationRack[] };
type LocationFloor = { name: string; rooms: LocationRoom[] };
type LocationStructure = { floors: LocationFloor[] };
type StoreLocationWithStructure = { id: string; name: string; structure?: LocationStructure; isDefault?: boolean };

@Component({
  selector: 'app-add-product',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-product.component.html',
  styleUrls: ['./add-product.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class AddProductComponent implements OnInit {
  // ---------- store + storage ----------
  storeId = localStorage.getItem('storeId') || '';
  storage = getStorage();
  private skuGenSettings: SkuGenerationSettings = skuSettingsFromCustomisation(undefined);

  // ---------- options ----------
  categories: string[] = [];
  colorOptions: string[] = ['Blue','Pink','Green','Black','Yellow','White','Red','Purple','Maroon','Navy Blue','Grey','Mustard','Peach','Multi','Off White','Beige','Teal','Brown','Orange','Cream','Turquoise Blue','Lavender','Sea Green','Olive','Burgundy','Magenta','Rust','Mauve','Lime Green','Coral','Violet','Charcoal','Coffee Brown','Gold','Rose','Taupe','Khaki','Rose Gold','Camel Brown','Fluorescent Green','Nude','Grey Melange','Tan','Bronze','Silver','Assorted','Copper','Steel','Champagne','Metallic'];
  fabricOptions: string[] = ['Art Silk','Brocade','Chanderi','Chiffon','Cotton','Cotton Blend','Cotton Silk','Crepe','Georgette','Georgette Blend','Jacquard','Linen','Linen Blend','Modal','Modal Blend','Muslin','Net','Nylon','Organza','Poly Chanderi','Poly Chiffon','Poly Cotton','Polyester','Polyester Blend','Rayon','Rayon (LIVA)','Satin','Shantoon','Silk','Silk Blend','Silk Chanderi','Tissue','Viscose Blend','Viscose Georgette','Viscose Rayon'];
  fitOptions: string[] = ['A-Line','Anarkali','Flared','Gathered','Kalidar','Narrow','Regular','Relax','Relaxed','Straight'];
  necklineOptions: string[] = ['Band Collar','Boat Neck','Flat Collar','Round Neck','Shirt Collar','Square Neck','Strappy','Strappy Neck','Straps','Sweetheart Neck','V Neck','V-Neck'];
  sleeveTypeOptions: string[] = ['3/4 Sleeves','3/4Th Length','3/4th Sleeves','3/4Th Sleeves','Elbow Length','Full Sleeves','Roll-Up Sleeves','Ruffle Sleeves','Short Sleeves','Sleeveless'];
  patternOptions: string[] = ['Abstract','Ajrakh Print','All Over Buti','All Over Jaal','Animal Print','Bandhej','Block Print','Booti','Checkered','Checks','Dyed','Dyed/Ombre','Embellished','Embroidered','Floral','Geometric'];

  // ---------- sizes ----------
  availableSizes = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'];
  private sizeIndex: Record<string, number> = this.availableSizes.reduce((a,s,i)=> (a[s]=i,a), {} as Record<string, number>);
  groupedSizes: { sets: string[][]; free: Array<{ label: string; leftover: number }> } = { sets: [], free: [] };

  // ---------- size charts ----------
  sizeCharts: any[] = [];
  selectedSizeChartId: string | null = null;
  selectedSizeChart: any = null;
  
  // ---------- location → floor → room → rack & row (from location structure) ----------
  locationsList: StoreLocationWithStructure[] = [];
  
  // Flags to hide/show fields based on size chart
  hideNeckline = false;
  hideSleeveType = false;
  hideFitType = false;

  // ---------- media ----------
  maxMedia = 8;
  mediaItems: { id: string; file?: File; url: string }[] = [];
  /** Multiple colors: each entry has its own photos, sizes, price & stock. */
  useColorVariants = false;
  colorVariants: ColorVariantForm[] = [];
  activeColorVariantIndex = 0;
  branchVariantStock: Record<string, number> = {};
  selectedVariantSizeToAdd = '';
  featureIndex = 0;
  uploadProgress = 0;
  isDragOver = false;

  isGenerating = false;
  attrSuggestions: Partial<Record<AttributeKey, AttrSuggestion[]>> = {};
  titleVariants: string[] = [];
  cropSuggestions: string[] = [];
  bgSuggestions: string[] = [];

  // ---------- tags ----------
  allTags: string[] = [];
  filteredTags: string[] = [];
  selectedSuggestionIndex = 0;
  tagInput = '';

  // ---------- form model ----------
  productId: string | null = null;
  loading = false;
  selectedSizeToAdd = '';
  trackInventory = true;
  selectedSetIndex = 0;
  manualSkuEntered = false; // Track if user manually entered SKU
  /** Logged‑in user's assigned branch location (if any). */
  userLocationId: string | null = null;
  /** Current branch stock per size when editing as branch user. */
  branchStock: Record<string, number> = {};
  
  // Track custom input fields
  showCustomColor = false;
  showCustomFabric = false;
  showCustomFit = false;
  showCustomNeckline = false;
  showCustomSleeveType = false;
  showCustomPattern = false;
  
  // Custom input values
  customColorInput = '';
  customFabricInput = '';
  customFitInput = '';
  customNecklineInput = '';
  customSleeveTypeInput = '';
  customPatternInput = '';

  product: any = {
    name: '',
    sku: '',
    description: '',
    price: 0,
    discount: 0,
    fabric: '',
    pattern: '',
    color: '',
    fit: '',
    neckline: '',
    sleeveType: '',
    category: '',
    tags: [] as string[],
    sizes: [] as SizeRow[],
    photos: [] as string[],
    videoUrl: '', // Video URL (YouTube or Instagram)
    activeStatus: true,
    showPrice: true,
    slug: '',
    nameKeywords: [],
    createdAt: null,
    costPerItem: 0,
    setConfig: { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null, showFreeSizes: true } as SetConfig,
    locationId: '',
    floorName: '',
    roomName: '',
    rack: '',
    row: '',
    /** Business locations where this product is visible (store branches). Default: main only. */
    businessLocationIds: [] as string[]
  };

  currentPlan: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private router: Router,
    private planService: PlanService,
    private authSvc: AuthService,
    private geminiCloud: GeminiCloudService
  ) {}

  // Handle select change for custom option
  onAttributeSelectChange(attributeType: 'color' | 'fabric' | 'fit' | 'neckline' | 'sleeveType' | 'pattern', value: string) {
    if (value === '_ADD_CUSTOM_') {
      // Show custom input field
      switch(attributeType) {
        case 'color':
          this.showCustomColor = true;
          this.product.color = '';
          break;
        case 'fabric':
          this.showCustomFabric = true;
          this.product.fabric = '';
          break;
        case 'fit':
          this.showCustomFit = true;
          this.product.fit = '';
          break;
        case 'neckline':
          this.showCustomNeckline = true;
          this.product.neckline = '';
          break;
        case 'sleeveType':
          this.showCustomSleeveType = true;
          this.product.sleeveType = '';
          break;
        case 'pattern':
          this.showCustomPattern = true;
          this.product.pattern = '';
          break;
      }
    } else {
      // Hide custom input if a regular option is selected
      switch(attributeType) {
        case 'color':
          this.showCustomColor = false;
          this.customColorInput = '';
          break;
        case 'fabric':
          this.showCustomFabric = false;
          this.customFabricInput = '';
          break;
        case 'fit':
          this.showCustomFit = false;
          this.customFitInput = '';
          break;
        case 'neckline':
          this.showCustomNeckline = false;
          this.customNecklineInput = '';
          break;
        case 'sleeveType':
          this.showCustomSleeveType = false;
          this.customSleeveTypeInput = '';
          break;
        case 'pattern':
          this.showCustomPattern = false;
          this.customPatternInput = '';
          break;
      }
    }
  }

  // Helper method to add custom option to array if not exists
  async addCustomOption(optionType: 'color' | 'fabric' | 'fit' | 'neckline' | 'sleeveType' | 'pattern', value: string) {
    if (!value || !value.trim()) return;
    
    const trimmedValue = value.trim();
    let targetArray: string[] = [];
    let productField: string = '';
    
    switch(optionType) {
      case 'color':
        targetArray = this.colorOptions;
        productField = 'color';
        this.showCustomColor = false;
        this.customColorInput = '';
        break;
      case 'fabric':
        targetArray = this.fabricOptions;
        productField = 'fabric';
        this.showCustomFabric = false;
        this.customFabricInput = '';
        break;
      case 'fit':
        targetArray = this.fitOptions;
        productField = 'fit';
        this.showCustomFit = false;
        this.customFitInput = '';
        break;
      case 'neckline':
        targetArray = this.necklineOptions;
        productField = 'neckline';
        this.showCustomNeckline = false;
        this.customNecklineInput = '';
        break;
      case 'sleeveType':
        targetArray = this.sleeveTypeOptions;
        productField = 'sleeveType';
        this.showCustomSleeveType = false;
        this.customSleeveTypeInput = '';
        break;
      case 'pattern':
        targetArray = this.patternOptions;
        productField = 'pattern';
        this.showCustomPattern = false;
        this.customPatternInput = '';
        break;
    }
    
    // Add to array if not already present (case-insensitive)
    if (!targetArray.some(opt => opt.toLowerCase() === trimmedValue.toLowerCase())) {
      targetArray.push(trimmedValue);
      targetArray.sort(); // Keep sorted
      
      // Save to Firestore
      await this.saveCustomAttributes();
    }
    
    // Set the product field to the new value
    (this.product as any)[productField] = trimmedValue;
  }

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;

    // For branch-aware views (e.g. show 9 instead of 91 when logged in as test location)
    this.userLocationId = await this.authSvc.getCurrentUserLocationId();

    // Load plan first to drive UI visibility
    await this.loadPlan();

    // Load size charts FIRST before loading product, so size chart data is available
    await this.loadSizeCharts();
    await this.loadCategories();
    await this.loadLocations();
    await this.loadCustomAttributes(); // Load custom attributes from Firestore
    this.loadAllTags();
    await this.loadSkuGenerationSettings();
    
    this.productId = this.route.snapshot.paramMap.get('id');
    if (this.productId) await this.loadProduct();
  }

  private async loadSkuGenerationSettings(): Promise<void> {
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
      const snap = await getDoc(ref);
      this.skuGenSettings = skuSettingsFromCustomisation(snap.exists() ? (snap.data() as Record<string, unknown>) : undefined);
    } catch (e) {
      console.warn('SKU settings load failed, using defaults', e);
      this.skuGenSettings = skuSettingsFromCustomisation(undefined);
    }
  }

  private async loadPlan(): Promise<void> {
    try {
      const planData = await this.planService.getStorePlan(this.storeId);
      this.currentPlan = (planData?.plan || '').toLowerCase() || null;
    } catch (e) {
      console.error('Failed to load plan for add-product', e);
      this.currentPlan = null;
    }
  }

  async loadLocations() {
    try {
      const snap = await getDocs(collection(this.firestore, `stores/${this.storeId}/locations`));
      this.locationsList = snap.docs.map(d => {
        const data = d.data() as { name?: string; structure?: LocationStructure; isDefault?: boolean };
        return {
          id: d.id,
          name: (data.name || '').trim() || d.id,
          structure: data.structure && Array.isArray(data.structure?.floors) ? data.structure : undefined,
          isDefault: !!data.isDefault
        };
      });
      // Business locations are branch-only; main store is always included implicitly.
      // For new products: default to no branches selected.
      if (!Array.isArray(this.product.businessLocationIds)) this.product.businessLocationIds = [];
    } catch (e) {
      console.error('Failed to load locations', e);
      this.locationsList = [];
    }
  }

  get selectedLocation(): StoreLocationWithStructure | undefined {
    return this.locationsList.find(l => l.id === this.product.locationId);
  }

  get locationFloors(): LocationFloor[] {
    const s = this.selectedLocation?.structure;
    return s && Array.isArray(s.floors) ? s.floors : [];
  }

  get locationRooms(): LocationRoom[] {
    const floor = this.locationFloors.find(f => (f.name || '').trim() === (this.product.floorName || '').trim());
    return floor && Array.isArray(floor.rooms) ? floor.rooms : [];
  }

  get locationRacks(): string[] {
    const room = this.locationRooms.find(r => (r.name || '').trim() === (this.product.roomName || '').trim());
    if (!room || !Array.isArray(room.racks)) return [];
    return room.racks.map((r) => (typeof r === 'string' ? r : r.name));
  }

  get locationRows(): string[] {
    const room = this.locationRooms.find(r => (r.name || '').trim() === (this.product.roomName || '').trim());
    if (!room || !Array.isArray(room.racks)) return [];
    const rack = room.racks.find((r) => (typeof r === 'string' ? r === this.product.rack : r.name === this.product.rack));
    return rack && typeof rack !== 'string' && Array.isArray(rack.rows) ? [...rack.rows] : [];
  }

  onLocationChange() {
    this.product.floorName = '';
    this.product.roomName = '';
    this.product.rack = '';
    this.product.row = '';
  }

  onFloorChange() {
    this.product.roomName = '';
    this.product.rack = '';
    this.product.row = '';
  }

  onRoomChange() {
    this.product.rack = '';
    this.product.row = '';
  }

  onRackChange() {
    this.product.row = '';
  }

  /** Branch user ke liye: current location ka available stock (per size) */
  getBranchAvailableForSize(label: string): number | undefined {
    if (!this.userLocationId) return undefined;
    const key = (label || '').toString();
    return this.branchStock[key];
  }

  get activeColorVariant(): ColorVariantForm | null {
    return this.colorVariants[this.activeColorVariantIndex] ?? null;
  }

  getBranchStockForVariantSize(variantId: string, sizeLabel: string): number | undefined {
    if (!this.userLocationId || !this.useColorVariants) return undefined;
    return this.branchVariantStock[variantStockKey(variantId, sizeLabel)] ?? 0;
  }

  onUseColorVariantsChange(enabled: boolean): void {
    this.useColorVariants = enabled;
    if (enabled) {
      this.mediaItems = [];
      if (!this.colorVariants.length) this.addColorVariant();
      this.updateGroupedSizes();
    } else {
      this.colorVariants = [];
      this.activeColorVariantIndex = 0;
      this.branchVariantStock = {};
      delete (this.product as any).colorVariants;
      delete (this.product as any).colors;
      this.product.useColorVariants = false;
      this.product.sizes = [];
      this.mediaItems = [];
      this.updateGroupedSizes();
    }
  }

  addColorVariant(): void {
    this.colorVariants.push({
      id: uuidv4(),
      color: '',
      mediaItems: [],
      featureIndex: 0,
      sizes: [],
      setConfig: this.defaultVariantSetConfig(),
      selectedSetIndex: 0
    });
    this.activeColorVariantIndex = this.colorVariants.length - 1;
  }

  removeColorVariant(index: number): void {
    if (this.colorVariants.length <= 1) {
      alert('At least one color is required.');
      return;
    }
    this.colorVariants.splice(index, 1);
    if (this.activeColorVariantIndex >= this.colorVariants.length) {
      this.activeColorVariantIndex = Math.max(0, this.colorVariants.length - 1);
    }
    if (!this.useColorVariants) this.updateGroupedSizes();
  }

  private defaultVariantSetConfig(): ColorVariantSetConfig {
    return { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null, showFreeSizes: true };
  }

  private normalizeVariantSetConfigFromRaw(raw: any): ColorVariantSetConfig {
    return {
      enabled: !!raw?.enabled,
      setLabels: Array.isArray(raw?.setLabels) ? [...raw.setLabels] : [],
      moqSets: Math.max(1, Number(raw?.moqSets) || 1),
      pricePerSet: raw?.pricePerSet !== undefined && raw?.pricePerSet !== null ? Number(raw.pricePerSet) : null,
      showFreeSizes: raw?.showFreeSizes !== undefined ? !!raw.showFreeSizes : true
    };
  }

  private syncVariantSetIndexFromLabels(vIdx: number, silent: boolean): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    if (!v.setConfig?.enabled) {
      v.selectedSetIndex = 0;
      return;
    }
    const sets = this.detectContiguousSetsFromRows(v.sizes || []);
    const labels = v.setConfig.setLabels || [];
    const foundIndex = sets.findIndex((s) => JSON.stringify(s) === JSON.stringify(labels));
    if (foundIndex === -1) {
      if (!silent && labels.length) {
        alert(
          `The selected set [${labels.join(', ')}] is no longer valid for ${v.color || 'this color'}. Please reselect.`
        );
      }
      if (sets.length) {
        v.selectedSetIndex = 0;
        v.setConfig.setLabels = [...sets[0]];
      } else {
        v.selectedSetIndex = 0;
        v.setConfig.setLabels = [];
      }
    } else {
      v.selectedSetIndex = foundIndex;
    }
  }

  refreshVariantSetGrouping(vIdx: number): void {
    const v = this.colorVariants[vIdx];
    if (!v?.setConfig?.enabled) return;
    this.syncVariantSetIndexFromLabels(vIdx, false);
  }

  onVariantSetEnabledChange(vIdx: number, enabled: boolean): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    if (!enabled) {
      v.setConfig.setLabels = [];
      v.setConfig.moqSets = 1;
      v.setConfig.pricePerSet = null;
      v.setConfig.showFreeSizes = true;
      v.selectedSetIndex = 0;
      return;
    }
    const sets = this.detectContiguousSetsFromRows(v.sizes || []);
    if (sets.length) {
      v.selectedSetIndex = 0;
      v.setConfig.setLabels = [...sets[0]];
    } else {
      v.setConfig.setLabels = [];
      v.selectedSetIndex = 0;
    }
  }

  onVariantSelectedSetChange(vIdx: number): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    const sets = this.detectContiguousSetsFromRows(v.sizes || []);
    const sel = sets[v.selectedSetIndex];
    v.setConfig.setLabels = sel ? [...sel] : [];
  }

  getVariantSelectedSetLabels(v: ColorVariantForm): string[] {
    if (v.setConfig?.setLabels?.length) return v.setConfig.setLabels;
    const sets = this.getDetectedSetsForVariant(v);
    return sets[v.selectedSetIndex] || [];
  }

  maxFullSetsForVariant(v: ColorVariantForm): number {
    const labels = this.getVariantSelectedSetLabels(v);
    return this.getSetAvailabilityForVariant(v, labels);
  }

  setVariantFeature(vIdx: number, index: number): void {
    const v = this.colorVariants[vIdx];
    if (v) v.featureIndex = index;
  }

  removeVariantPreview(vIdx: number, i: number): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    v.mediaItems.splice(i, 1);
    if (v.featureIndex >= v.mediaItems.length) v.featureIndex = 0;
  }

  onVariantDragOver(e: DragEvent): void {
    e.preventDefault();
    this.isDragOver = true;
  }
  onVariantDragLeave(e: DragEvent): void {
    e.preventDefault();
    this.isDragOver = false;
  }
  onVariantImageSelected(event: Event, vIdx: number): void {
    const files = (event.target as HTMLInputElement).files;
    if (files?.length) this.appendVariantFiles(vIdx, files);
    (event.target as HTMLInputElement).value = '';
  }
  onVariantDrop(e: DragEvent, vIdx: number): void {
    e.preventDefault();
    this.isDragOver = false;
    const files = e.dataTransfer?.files;
    if (files?.length) this.appendVariantFiles(vIdx, files);
  }

  private appendVariantFiles(vIdx: number, files: FileList): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    const list = Array.from(files);
    if (v.mediaItems.length + list.length > this.maxMedia) {
      alert(`Maximum ${this.maxMedia} images per color.`);
      return;
    }
    for (const f of list) {
      v.mediaItems.push({ id: uuidv4(), file: f, url: URL.createObjectURL(f) });
    }
  }

  hasVariantSize(vIdx: number, label: string): boolean {
    return !!this.colorVariants[vIdx]?.sizes?.some((s) => s.label === label);
  }

  toggleVariantSizePill(vIdx: number, label: string): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    if (!Array.isArray(v.sizes)) v.sizes = [];
    const i = v.sizes.findIndex((s) => s.label === label);
    const base = Number(this.product.price) || 0;
    if (i >= 0) v.sizes.splice(i, 1);
    else v.sizes.push({ label, inventory: 0, price: base, moq: 1 });
    this.refreshVariantSetGrouping(vIdx);
  }

  addVariantSize(vIdx: number): void {
    const v = this.colorVariants[vIdx];
    if (!v) return;
    const label = (this.selectedVariantSizeToAdd || '').trim();
    if (!label) return;
    if (v.sizes.some((s) => s.label === label)) {
      this.selectedVariantSizeToAdd = '';
      return;
    }
    const base = Number(this.product.price) || 0;
    v.sizes.push({ label, inventory: 0, price: base, moq: 1 });
    this.selectedVariantSizeToAdd = '';
    this.refreshVariantSetGrouping(vIdx);
  }

  removeVariantSize(vIdx: number, i: number): void {
    this.colorVariants[vIdx]?.sizes.splice(i, 1);
    this.refreshVariantSetGrouping(vIdx);
  }

  /** Rows used for contiguous-set detection and set availability (aggregated across colors when multi-color). */
  private getSizesRowsForSetLogic(): SizeRow[] {
    if (!this.useColorVariants) {
      return Array.isArray(this.product?.sizes) ? this.product.sizes : [];
    }
    const docs: ColorVariantDoc[] = this.colorVariants.map((v) => ({
      id: v.id,
      color: (v.color || '').trim(),
      photos: [],
      sizes: (v.sizes || []).map((s) => ({
        label: s.label,
        inventory: Number(s.inventory) || 0,
        price: Number(s.price ?? this.product.price ?? 0) || 0,
        moq: Math.max(1, Number(s.moq) || 1)
      }))
    }));
    return aggregateSizesFromColorVariants(docs);
  }

  getVariantAvailableSizes(vIdx: number): string[] {
    const v = this.colorVariants[vIdx];
    const sel = (v?.sizes || []).map((s) => s.label);
    return this.availableSizes.filter((s) => !sel.includes(s));
  }

  private orderVariantUrls(v: ColorVariantForm, urls: string[]): string[] {
    if (!urls.length || v.featureIndex <= 0 || v.featureIndex >= urls.length) return urls;
    const copy = [...urls];
    const [fe] = copy.splice(v.featureIndex, 1);
    copy.unshift(fe);
    return copy;
  }

  private async uploadVariantMedia(productId: string, v: ColorVariantForm): Promise<string[]> {
    const uploads = v.mediaItems.map((m, i) =>
      m.file ? this.uploadOneAsWebPForVariant(m.file, productId, v.id, i) : Promise.resolve(m.url)
    );
    const urls = await Promise.all(uploads);
    return urls.filter((u) => !!String(u || '').trim()).slice(0, this.maxMedia);
  }

  private async uploadOneAsWebPForVariant(
    file: File,
    productId: string,
    variantId: string,
    index: number
  ): Promise<string> {
    const webpBlob = await this.fileToWebP(file, 0.9);
    const safe = variantId.replace(/[^a-z0-9-_]/gi, '').slice(0, 48) || 'v';
    const fileName = `${safe}-${String(index + 1).padStart(2, '0')}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;
    const storageRef = ref(this.storage, `stores/${this.storeId}/products/${productId}/variants/${safe}/${fileName}`);
    const metadata = { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' };
    const task = uploadBytesResumable(storageRef, webpBlob, metadata);
    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (s) => {
          if (s.totalBytes) this.uploadProgress = Math.round((s.bytesTransferred / s.totalBytes) * 100);
        },
        reject,
        () => resolve()
      );
    });
    return getDownloadURL(storageRef);
  }

  isBusinessLocationSelected(locId: string): boolean {
    const ids = this.product.businessLocationIds;
    return Array.isArray(ids) && ids.includes(locId);
  }

  toggleBusinessLocation(locId: string, checked: boolean): void {
    const ids = Array.isArray(this.product.businessLocationIds) ? [...this.product.businessLocationIds] : [];
    if (checked) {
      if (!ids.includes(locId)) ids.push(locId);
    } else {
      this.product.businessLocationIds = ids.filter(id => id !== locId);
      return;
    }
    this.product.businessLocationIds = ids;
  }

  // ----------------- Loaders -----------------
  async loadCategories() {
    try {
      const catCol = collection(this.firestore, `stores/${this.storeId}/category`);
      const snap = await getDocs(catCol);
      this.categories = snap.docs.map(d => d.data()['name']).filter(Boolean);
    } catch (e) {
      console.error('Failed to load categories', e);
    }
  }

  async loadSizeCharts() {
    try {
      const sizeChartCol = collection(this.firestore, `stores/${this.storeId}/sizeCharts`);
      const snap = await getDocs(sizeChartCol);
      this.sizeCharts = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
    } catch (e) {
      console.error('Failed to load size charts', e);
    }
  }

  // Load custom attributes from Firestore
  async loadCustomAttributes() {
    try {
      const attrRef = doc(this.firestore, `stores/${this.storeId}/settings/productAttributes`);
      const attrSnap = await getDoc(attrRef);
      
      if (attrSnap.exists()) {
        const data = attrSnap.data();
        
        // Merge custom options with default options
        if (data['colors'] && Array.isArray(data['colors'])) {
          data['colors'].forEach((c: string) => {
            if (!this.colorOptions.some(opt => opt.toLowerCase() === c.toLowerCase())) {
              this.colorOptions.push(c);
            }
          });
          this.colorOptions.sort();
        }
        
        if (data['fabrics'] && Array.isArray(data['fabrics'])) {
          data['fabrics'].forEach((f: string) => {
            if (!this.fabricOptions.some(opt => opt.toLowerCase() === f.toLowerCase())) {
              this.fabricOptions.push(f);
            }
          });
          this.fabricOptions.sort();
        }
        
        if (data['fits'] && Array.isArray(data['fits'])) {
          data['fits'].forEach((f: string) => {
            if (!this.fitOptions.some(opt => opt.toLowerCase() === f.toLowerCase())) {
              this.fitOptions.push(f);
            }
          });
          this.fitOptions.sort();
        }
        
        if (data['necklines'] && Array.isArray(data['necklines'])) {
          data['necklines'].forEach((n: string) => {
            if (!this.necklineOptions.some(opt => opt.toLowerCase() === n.toLowerCase())) {
              this.necklineOptions.push(n);
            }
          });
          this.necklineOptions.sort();
        }
        
        if (data['sleeveTypes'] && Array.isArray(data['sleeveTypes'])) {
          data['sleeveTypes'].forEach((s: string) => {
            if (!this.sleeveTypeOptions.some(opt => opt.toLowerCase() === s.toLowerCase())) {
              this.sleeveTypeOptions.push(s);
            }
          });
          this.sleeveTypeOptions.sort();
        }
        
        if (data['patterns'] && Array.isArray(data['patterns'])) {
          data['patterns'].forEach((p: string) => {
            if (!this.patternOptions.some(opt => opt.toLowerCase() === p.toLowerCase())) {
              this.patternOptions.push(p);
            }
          });
          this.patternOptions.sort();
        }
      }
    } catch (e) {
      console.error('Failed to load custom attributes', e);
    }
  }

  // Save custom attributes to Firestore
  async saveCustomAttributes() {
    try {
      const attrRef = doc(this.firestore, `stores/${this.storeId}/settings/productAttributes`);
      const attrSnap = await getDoc(attrRef);
      
      const existingData = attrSnap.exists() ? attrSnap.data() : {};
      
      // Get all custom options (those not in default arrays)
      const defaultColors = ['Blue','Pink','Green','Black','Yellow','White','Red','Purple','Maroon','Navy Blue','Grey','Mustard','Peach','Multi','Off White','Beige','Teal','Brown','Orange','Cream','Turquoise Blue','Lavender','Sea Green','Olive','Burgundy','Magenta','Rust','Mauve','Lime Green','Coral','Violet','Charcoal','Coffee Brown','Gold','Rose','Taupe','Khaki','Rose Gold','Camel Brown','Fluorescent Green','Nude','Grey Melange','Tan','Bronze','Silver','Assorted','Copper','Steel','Champagne','Metallic'];
      const defaultFabrics = ['Art Silk','Brocade','Chanderi','Chiffon','Cotton','Cotton Blend','Cotton Silk','Crepe','Georgette','Georgette Blend','Jacquard','Linen','Linen Blend','Modal','Modal Blend','Muslin','Net','Nylon','Organza','Poly Chanderi','Poly Chiffon','Poly Cotton','Polyester','Polyester Blend','Rayon','Rayon (LIVA)','Satin','Shantoon','Silk','Silk Blend','Silk Chanderi','Tissue','Viscose Blend','Viscose Georgette','Viscose Rayon'];
      const defaultFits = ['A-Line','Anarkali','Flared','Gathered','Kalidar','Narrow','Regular','Relax','Relaxed','Straight'];
      const defaultNecklines = ['Band Collar','Boat Neck','Flat Collar','Round Neck','Shirt Collar','Square Neck','Strappy','Strappy Neck','Straps','Sweetheart Neck','V Neck','V-Neck'];
      const defaultSleeveTypes = ['3/4 Sleeves','3/4Th Length','3/4th Sleeves','3/4Th Sleeves','Elbow Length','Full Sleeves','Roll-Up Sleeves','Ruffle Sleeves','Short Sleeves','Sleeveless'];
      const defaultPatterns = ['Abstract','Ajrakh Print','All Over Buti','All Over Jaal','Animal Print','Bandhej','Block Print','Booti','Checkered','Checks','Dyed','Dyed/Ombre','Embellished','Embroidered','Floral','Geometric'];
      
      const customColors = this.colorOptions.filter(c => !defaultColors.some(dc => dc.toLowerCase() === c.toLowerCase()));
      const customFabrics = this.fabricOptions.filter(f => !defaultFabrics.some(df => df.toLowerCase() === f.toLowerCase()));
      const customFits = this.fitOptions.filter(f => !defaultFits.some(df => df.toLowerCase() === f.toLowerCase()));
      const customNecklines = this.necklineOptions.filter(n => !defaultNecklines.some(dn => dn.toLowerCase() === n.toLowerCase()));
      const customSleeveTypes = this.sleeveTypeOptions.filter(s => !defaultSleeveTypes.some(ds => ds.toLowerCase() === s.toLowerCase()));
      const customPatterns = this.patternOptions.filter(p => !defaultPatterns.some(dp => dp.toLowerCase() === p.toLowerCase()));
      
      await setDoc(attrRef, {
        ...existingData,
        colors: customColors,
        fabrics: customFabrics,
        fits: customFits,
        necklines: customNecklines,
        sleeveTypes: customSleeveTypes,
        patterns: customPatterns,
        updatedAt: Timestamp.now()
      }, { merge: true });
    } catch (e) {
      console.error('Failed to save custom attributes', e);
    }
  }

  async loadProduct() {
    try {
      const refDoc = doc(this.firestore, `stores/${this.storeId}/products/${this.productId}`);
      const snap = await getDoc(refDoc);
      if (!snap.exists()) return;
      const data = snap.data() as any;

      const sizesIn = Array.isArray(data.sizes) ? data.sizes : [];
      const sizes: SizeRow[] = sizesIn.map((s: any) => ({
        label: s.label,
        inventory: Number(s.inventory) || 0,
        price: Number(s.price ?? data.price ?? 0) || 0,
        moq: Number(s.moq) || 1
      }));

      this.product = {
        ...this.product,
        ...data,
        activeStatus: typeof data.activeStatus === 'boolean' ? data.activeStatus : String(data.activeStatus).toLowerCase() === 'true',
        showPrice: typeof data.showPrice === 'boolean' ? data.showPrice : true,
        photos: Array.isArray(data.photos) ? data.photos : [],
        sizes,
        tags: Array.isArray(data.tags) ? data.tags : [],
        locationId: data.locationId ?? '',
        floorName: data.floorName ?? '',
        roomName: data.roomName ?? '',
        rack: data.rack ?? '',
        row: data.row ?? '',
        // Branch-only. If old data had main/default location stored, drop it.
        businessLocationIds: Array.isArray(data.businessLocationIds)
          ? data.businessLocationIds.filter((id: string) => !this.locationsList.some(l => l.isDefault && l.id === id))
          : []
      };
      const locStock = (data.locationStock && typeof data.locationStock === 'object') ? data.locationStock as Record<string, Record<string, number>> : {};

      this.useColorVariants = !!(data.useColorVariants && Array.isArray(data.colorVariants) && data.colorVariants.length);
      this.branchVariantStock = {};
      if (this.useColorVariants) {
        const cvDocs = data.colorVariants as ColorVariantDoc[];
        this.colorVariants = cvDocs.map((cv) => ({
          id: cv.id || uuidv4(),
          color: (cv.color || '').trim(),
          mediaItems: (cv.photos || []).map((url) => ({ id: uuidv4(), url: String(url || '') })),
          featureIndex: 0,
          sizes: (cv.sizes || []).map((s: any) => ({
            label: s.label,
            inventory: Number(s.inventory) || 0,
            price: Number(s.price ?? data.price ?? 0) || 0,
            moq: Math.max(1, Number(s.moq) || 1)
          })),
          setConfig: this.normalizeVariantSetConfigFromRaw((cv as ColorVariantDoc).setConfig),
          selectedSetIndex: 0
        }));
        const legacySc = data.setConfig as any;
        if (legacySc?.enabled && !this.colorVariants.some((x) => x.setConfig.enabled)) {
          const migrated: ColorVariantSetConfig = {
            enabled: true,
            setLabels: Array.isArray(legacySc.setLabels) ? [...legacySc.setLabels] : [],
            moqSets: Math.max(1, Number(legacySc.moqSets) || 1),
            pricePerSet: legacySc.pricePerSet !== undefined && legacySc.pricePerSet !== null ? Number(legacySc.pricePerSet) : null,
            showFreeSizes: legacySc.showFreeSizes !== undefined ? !!legacySc.showFreeSizes : true
          };
          for (const v of this.colorVariants) {
            v.setConfig = { ...migrated };
          }
        }
        for (let vi = 0; vi < this.colorVariants.length; vi++) {
          this.syncVariantSetIndexFromLabels(vi, true);
        }
        this.activeColorVariantIndex = 0;
        this.mediaItems = [];
        this.featureIndex = 0;
        this.product.sizes = aggregateSizesFromColorVariants(cvDocs);
        if (this.userLocationId && locStock[this.userLocationId]) {
          const stockMap = locStock[this.userLocationId];
          for (const v of this.colorVariants) {
            for (const s of v.sizes) {
              const k = variantStockKey(v.id, s.label);
              this.branchVariantStock[k] = Number(stockMap[k] || 0);
            }
          }
          this.branchStock = {};
        } else {
          this.branchStock = {};
        }
      } else {
        this.colorVariants = [];
        this.activeColorVariantIndex = 0;
        this.branchVariantStock = {};
        if (this.userLocationId && locStock[this.userLocationId]) {
          const stockMap = locStock[this.userLocationId];
          this.branchStock = {};
          for (const s of sizes) {
            this.branchStock[s.label] = Number(stockMap[s.label] || 0);
          }
        } else {
          this.branchStock = {};
        }
        this.mediaItems = (this.product.photos || []).map((url: string) => ({ id: uuidv4(), url }));
        this.featureIndex = 0;
      }
      
      // Reset manual SKU flag when loading existing product
      this.manualSkuEntered = !!data.sku;

      if (this.useColorVariants) {
        this.product.setConfig = {
          enabled: false,
          setLabels: [],
          moqSets: 1,
          pricePerSet: null,
          showFreeSizes: true
        };
      } else {
        this.product.setConfig = {
          enabled: !!data.setConfig?.enabled,
          setLabels: Array.isArray(data.setConfig?.setLabels) ? data.setConfig.setLabels : [],
          moqSets: Math.max(1, Number(data.setConfig?.moqSets) || 1),
          pricePerSet: data.setConfig?.pricePerSet !== undefined ? Number(data.setConfig.pricePerSet) : null,
          showFreeSizes: data.setConfig?.showFreeSizes !== undefined ? !!data.setConfig.showFreeSizes : true
        };
      }

      this.trackInventory = !!this.product.sizes?.length || !!this.product.trackInventory;
      
      // Load selected size chart if product has one - MUST load size charts first
      if (data.sizeChartId) {
        this.selectedSizeChartId = data.sizeChartId;
        // Ensure size charts are loaded before trying to use them
        if (this.sizeCharts.length === 0) {
          await this.loadSizeCharts();
        }
        await this.onSizeChartChange();
      }
      
      if (!this.useColorVariants) {
        this.updateGroupedSizes();
      }
    } catch (e) {
      console.error('Failed to load product', e);
    }
  }

  // ----------------- Create / Update -----------------
  async createProduct() {
    if (!this.product.name || !this.product.category || !this.product.description || !this.product.price) {
      alert('Please fill Title, Category, Description and Price.');
      return;
    }
    if (!this.userLocationId && this.product.costPerItem !== null && this.product.costPerItem < 0) {
      alert('Cost per item cannot be negative.');
      return;
    }
    const sellingPrice = Number(this.product.price) || 0;
    const compareAtPrice = Number(this.product.discount) || 0;

    if (compareAtPrice > 0 && compareAtPrice <= sellingPrice) {
      alert('Compare-at Price must be greater than Selling Price.');
      return;
    }

    if (this.useColorVariants) {
      if (!this.colorVariants.length) {
        alert('Add at least one color variant.');
        return;
      }
      for (const v of this.colorVariants) {
        if (!(v.color || '').trim()) {
          alert('Each color variant needs a color name.');
          return;
        }
        if (this.trackInventory && (!v.sizes || !v.sizes.length)) {
          alert(`Add at least one size for color: ${v.color || '(unnamed)'}`);
          return;
        }
      }
      for (const v of this.colorVariants) {
        if (!v.setConfig?.enabled) continue;
        if (!v.setConfig.setLabels?.length) {
          alert(`Choose a size set to sell for color: ${v.color || '(unnamed)'}`);
          return;
        }
        v.setConfig.moqSets = Math.max(1, Number(v.setConfig.moqSets) || 1);
        if (v.setConfig.pricePerSet !== null && v.setConfig.pricePerSet !== undefined) {
          v.setConfig.pricePerSet = Number(v.setConfig.pricePerSet) || 0;
        }
        const avail = this.getSetAvailabilityForVariant(v, v.setConfig.setLabels);
        if (v.setConfig.moqSets > avail) {
          const ok = confirm(
            `Set MOQ (${v.setConfig.moqSets}) for "${v.color || 'this color'}" exceeds availability (${avail}). Save anyway?`
          );
          if (!ok) return;
        }
      }
    } else {
      this.product.sizes = (this.product.sizes || []).map((s: SizeRow) => ({
        label: s.label,
        inventory: Number(s.inventory) || 0,
        price: Number(s.price ?? this.product.price ?? 0) || 0,
        moq: Math.max(1, Number(s.moq) || 1)
      }));
    }

    if (!this.useColorVariants) {
      if (this.product.setConfig.enabled) {
        if (!this.product.setConfig.setLabels?.length) {
          alert('Please choose a size set to sell.');
          return;
        }
        this.product.setConfig.moqSets = Math.max(1, Number(this.product.setConfig.moqSets) || 1);

        if (this.product.setConfig.pricePerSet !== null) {
          this.product.setConfig.pricePerSet = Number(this.product.setConfig.pricePerSet) || 0;
        }
        const avail = this.setsAvailableForLabels(this.product.setConfig.setLabels);
        if (this.product.setConfig.moqSets > avail) {
          const ok = confirm(`Entered Set MOQ (${this.product.setConfig.moqSets}) exceeds current availability (${avail}). Save anyway?`);
          if (!ok) return;
        }
      } else {
        this.product.setConfig = { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null, showFreeSizes: true };
      }
    }

    // sanitize undefined
    if (this.product.setConfig.pricePerSet === undefined) {
      delete this.product.setConfig.pricePerSet;
    }

    const isNew = !this.productId;
    const productId = this.productId || uuidv4();
    this.loading = true;

    try {
      if (this.useColorVariants) {
        const colorDocs: ColorVariantDoc[] = [];
        const photosFlat: string[] = [];
        for (const v of this.colorVariants) {
          const rawUrls = await this.uploadVariantMedia(productId, v);
          const urls = this.orderVariantUrls(v, rawUrls);
          const sizes = (v.sizes || []).map((s) => ({
            label: s.label,
            inventory: Number(s.inventory) || 0,
            price: Number(s.price ?? this.product.price ?? 0) || 0,
            moq: Math.max(1, Number(s.moq) || 1)
          }));
          const setCfg: ColorVariantSetConfig = v.setConfig.enabled
            ? {
                enabled: true,
                setLabels: [...(v.setConfig.setLabels || [])],
                moqSets: Math.max(1, Number(v.setConfig.moqSets) || 1),
                pricePerSet:
                  v.setConfig.pricePerSet !== null && v.setConfig.pricePerSet !== undefined
                    ? Number(v.setConfig.pricePerSet)
                    : null,
                showFreeSizes: v.setConfig.showFreeSizes !== false
              }
            : this.defaultVariantSetConfig();
          const doc: ColorVariantDoc = {
            id: v.id,
            color: (v.color || '').trim(),
            photos: urls,
            sizes,
            setConfig: { ...setCfg }
          };
          if (doc.setConfig && (doc.setConfig.pricePerSet === null || doc.setConfig.pricePerSet === undefined)) {
            delete (doc.setConfig as { pricePerSet?: number | null }).pricePerSet;
          }
          colorDocs.push(doc);
          for (const u of urls) photosFlat.push(u);
        }
        this.product.useColorVariants = true;
        this.product.colorVariants = colorDocs;
        this.product.colors = colorDocs.map((c) => c.color).filter(Boolean);
        this.product.sizes = aggregateSizesFromColorVariants(colorDocs);
        const maxPhotos = this.maxMedia * Math.max(1, colorDocs.length);
        this.product.photos = photosFlat
          .filter((u) => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('blob:'))
          .slice(0, maxPhotos);
        const joined = colorDocs.map((c) => c.color).filter(Boolean).join(' · ');
        if (joined) this.product.color = joined;
        this.product.setConfig = { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null, showFreeSizes: true };
      } else {
        this.product.useColorVariants = false;
        delete this.product.colorVariants;
        delete this.product.colors;
        const uploadedUrls = await this.uploadNewImagesAsWebP(productId);
        this.product.photos = this.orderMainMediaUrls(uploadedUrls).slice(0, this.maxMedia);
      }

      this.product.trackInventory = this.trackInventory;
      this.product.totalInventory = this.trackInventory
        ? (this.useColorVariants
            ? totalInventoryFromColorVariants(this.product.colorVariants || [])
            : Array.isArray(this.product.sizes)
              ? this.product.sizes.reduce((sum: number, s: SizeRow) => sum + (Number(s.inventory) || 0), 0)
              : 0)
        : 0;
      
      const tagsLower = (this.product.tags || []).map((t: string) => (t||'').trim().toLowerCase()).filter(Boolean);
      if (!this.product.slug) this.product.slug = slugify(this.product.name);
      this.product.nameKeywords = buildKeywords(this.product.name, tagsLower);
      
      const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);

      // Save size chart reference
      if (this.selectedSizeChartId) {
        this.product.sizeChartId = this.selectedSizeChartId;
      } else {
        delete this.product.sizeChartId;
      }

      // 💡 SKU: Preview fills product.sku but must NOT skip counter — only manualSkuEntered means "fixed" SKU.
      let finalSku = (this.product.sku || '').trim();

      if (finalSku && this.manualSkuEntered) {
        const existingProductQuery = collection(this.firestore, `stores/${this.storeId}/products`);
        const existingProducts = await getDocs(existingProductQuery);
        const skuExists = existingProducts.docs.some((d) => {
          const data = d.data();
          return data['sku'] === finalSku && d.id !== productId;
        });
        if (skuExists) {
          throw new Error(`SKU "${finalSku}" already exists. Please use a different SKU.`);
        }
      }

      // 💡 SKU GENERATION VIA TRANSACTION (ensures no race condition for auto-generation)
      await runTransaction(this.firestore, async (transaction) => {
        // Ensure branch-only business locations (main store is implicit)
        const mainId = this.locationsList.find(l => l.isDefault)?.id;
        if (Array.isArray(this.product.businessLocationIds)) {
          this.product.businessLocationIds = mainId
            ? this.product.businessLocationIds.filter((id: string) => id !== mainId)
            : this.product.businessLocationIds;
        } else {
          this.product.businessLocationIds = [];
        }
        
        // 1. New product: real manual SKU only when user typed/edited SKU; preview-filled values still go through counter.
        if (isNew) {
          if (this.manualSkuEntered && finalSku) {
            this.product.sku = finalSku;
          } else {
            if (!this.product.category) {
              throw new Error("Category is required for auto SKU generation. Either enter a category or provide a manual SKU.");
            }
            if (skuGenerationRequiresProductName(this.skuGenSettings)) {
              const nm = (this.product.name || '').trim();
              if (!nm) {
                throw new Error('Product name is required for SKU generation (your settings include the product title).');
              }
            }
            const { counterKey, prefixLabel } = computeSkuPrefix(this.skuGenSettings, {
              storeId: this.storeId,
              category: this.product.category,
              productName: this.product.name || ''
            });
            const counterRef = doc(this.firestore, `stores/${this.storeId}/counters/sku_${counterKey}`);

            const counterSnap = await transaction.get(counterRef);

            let newNumber = 1;
            if (counterSnap.exists()) {
              const data: any = counterSnap.data();
              newNumber = data.last ? data.last + 1 : 1;
            }

            finalSku = formatSkuWithSequence(this.skuGenSettings, prefixLabel, newNumber);
            
            // Update the product object with the generated SKU
            this.product.sku = finalSku;
            
            // Atomically update the counter
            transaction.set(counterRef, { last: newNumber }, { merge: true });
          }
          
          // Set metadata for new products
          this.product.createdAt = Timestamp.now();
          this.product.activeStatus = true;
        }

        // Save the product document (new or existing). Strip `undefined` — Firestore rejects it and merge can skip fields.
        const payload: any = this.deepOmitUndefined({ ...this.product });
        if (!this.useColorVariants) {
          payload.useColorVariants = false;
          payload.colorVariants = deleteField();
          payload.colors = deleteField();
        } else {
          payload.useColorVariants = true;
        }
        payload.photos = Array.isArray(this.product.photos)
          ? this.product.photos.filter((u: unknown) => typeof u === 'string' && String(u).trim().length > 0)
          : [];

        // Branch / location users must not read or write cost — leave existing Firestore value unchanged.
        if (this.userLocationId) {
          delete payload.costPerItem;
        }

        transaction.set(productRef, payload, { merge: true });
      });

      this.clearLocalMediaFileReferences();

      // The transaction ensures the SKU is unique (for new products) or the product update fails.
      alert(isNew ? 'Product created successfully' : 'Product updated successfully');
      this.router.navigate([`/stores/${this.storeId}/products`]);
    } catch (e: any) {
      console.error('Error saving product:', e);
      let errorMessage = 'Error saving product — check console for details.';
      
      // Check for transaction failure specifically related to SKU
      if (e.message && e.message.includes("Category is required")) {
          errorMessage = 'The product category is missing, which is required to auto-generate SKU. Either enter a category or provide a manual SKU.';
      } else if (e.message && e.message.includes("already exists")) {
          errorMessage = e.message; // Show the SKU duplicate error
      } else if (e.code === 'aborted' || e.code === 'internal') {
          // This covers transaction retries/failures, ensuring the user knows if uniqueness failed.
          errorMessage = 'The system failed to save the product (potential concurrency issue). Please try saving again.';
      }

      alert(errorMessage);
    } finally {
      this.loading = false;
      this.uploadProgress = 0;
    }
  }

  // ----------------- Media -----------------
  setFeature(index: number) {
    if (index < 0 || index >= this.mediaItems.length) return;
    this.featureIndex = index;
  }
  removePreview(i: number) {
    this.mediaItems.splice(i, 1);
    if (this.featureIndex >= this.mediaItems.length) this.featureIndex = 0;
  }
  onDragOver(e: DragEvent) { e.preventDefault(); this.isDragOver = true; }
  onDragLeave(e: DragEvent) { e.preventDefault(); this.isDragOver = false; }
  onDrop(e: DragEvent) {
    e.preventDefault(); this.isDragOver = false;
    const files = e.dataTransfer?.files; if (!files?.length) return;
    this._appendFiles(files);
  }
  onImageSelected(event: any) {
    const files: FileList = event.target.files;
    if (!files?.length) return;
    this._appendFiles(files);
  }
  private _appendFiles(files: FileList) {
    if (files.length + this.mediaItems.length > this.maxMedia) {
      alert(`Maximum ${this.maxMedia} images allowed.`); return;
    }
    const arr = Array.from(files).map(f => ({
      id: uuidv4(),
      file: f,
      url: URL.createObjectURL(f)
    }));
    this.mediaItems.push(...arr);
    if (this.mediaItems.length > 0 && this.featureIndex === 0) this.setFeature(0);
  }
  private async uploadNewImagesAsWebP(_productId: string): Promise<string[]> {
    const uploads = this.mediaItems.map((m, i) =>
      m.file ? this.uploadOneAsWebP(m.file!, _productId, i) : Promise.resolve(m.url)
    );
    const uploadedUrls = await Promise.all(uploads);
    const out = uploadedUrls
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter((u) => u.length > 0);
    const blobLeft = out.some((u) => u.startsWith('blob:'));
    if (blobLeft) {
      throw new Error('Image upload did not finish (temporary URL still present). Check your connection and try again.');
    }
    return out;
  }
  private async uploadOneAsWebP(file: File, productId: string, i: number): Promise<string> {
    const webpBlob = await this.fileToWebP(file, 0.9);
    const fileName = this.buildFileName(i);
    const storageRef = ref(this.storage, `stores/${this.storeId}/products/${productId}/${fileName}`);
    const metadata = { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' };
    const task = uploadBytesResumable(storageRef, webpBlob, metadata);
    await new Promise<void>((resolve, reject) => {
      task.on('state_changed', s => {
        // Simple progress tracking (not fully accurate for concurrent uploads, but functional)
        if (s.totalBytes) this.uploadProgress = Math.round((s.bytesTransferred / s.totalBytes) * 100);
      }, reject, () => resolve());
    });
    return getDownloadURL(storageRef);
  }
  private buildFileName(i: number) {
    const art = (this.product.sku || 'SKU').replace(/[^a-z0-9-_]/gi, '') || 'p';
    const idx = String(i + 1).padStart(2, '0');
    const rnd = Math.random().toString(36).slice(2, 10);
    return `${art}-${Date.now()}-${idx}-${rnd}.webp`;
  }

  /** Put featured image first in `photos` (same idea as color variants). */
  private orderMainMediaUrls(urls: string[]): string[] {
    if (!urls.length || this.featureIndex <= 0 || this.featureIndex >= urls.length) return urls;
    const copy = [...urls];
    const [fe] = copy.splice(this.featureIndex, 1);
    copy.unshift(fe);
    return copy;
  }

  private isPlainObject(o: unknown): boolean {
    if (o === null || typeof o !== 'object') return false;
    const proto = Object.getPrototypeOf(o as object);
    return proto === null || proto === Object.prototype;
  }

  /**
   * Firestore rejects `undefined` anywhere in the payload. The form model often has
   * optional fields as undefined — strip them so merge writes always persist (e.g. photos).
   */
  private deepOmitUndefined(value: any): any {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      return value.map((v) => this.deepOmitUndefined(v)).filter((v) => v !== undefined);
    }
    if (!this.isPlainObject(value)) return value;

    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const c = this.deepOmitUndefined(v);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }

  /** Drop File blobs only after Firestore save succeeds so the user can retry on failure. */
  private clearLocalMediaFileReferences(): void {
    this.mediaItems.forEach((m) => delete m.file);
    for (const v of this.colorVariants) {
      v.mediaItems.forEach((m) => delete m.file);
    }
  }
  private async fileToWebP(file: File, quality = 0.9): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const run = async () => {
        try {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          canvas.toBlob(b => {
            if (!b) return reject(new Error('Conversion to WebP failed'));
            resolve(b as Blob);
          }, 'image/webp', quality);
        } catch (err) { reject(err); }
      };
      if ('requestIdleCallback' in window) (window as any).requestIdleCallback(run);
      else setTimeout(run, 10);
    });
  }

  // ----------------- AI -----------------
  async onAiSuggest() {
    if (!this.mediaItems.length) {
      alert('Upload an image first.');
      return;
    }
    const item = this.mediaItems[this.featureIndex];
    await this.runAiSuggestFromMediaItem(item);
  }

  async onAiSuggestVariant(vIdx: number) {
    const v = this.colorVariants[vIdx];
    if (!v?.mediaItems?.length) {
      alert('Upload an image for this color first.');
      return;
    }
    const fi = Math.min(Math.max(0, v.featureIndex), v.mediaItems.length - 1);
    const item = v.mediaItems[fi];
    await this.runAiSuggestFromMediaItem(item);
  }

  private async runAiSuggestFromMediaItem(item: { file?: File; url: string }) {
    if (item.file) {
      const dataUrl = await this.fileToDataUrl(item.file);
      await this.getSuggestionsFromImage(dataUrl, item.file.type || 'image/jpeg');
      return;
    }
    if (item.url.startsWith('data:')) {
      const mime = item.url.substring(5, item.url.indexOf(';'));
      await this.getSuggestionsFromImage(item.url, mime);
      return;
    }
    try {
      const dataUrl = await this.fetchImageAsDataUrl(item.url);
      const mime = dataUrl.substring(5, dataUrl.indexOf(';'));
      await this.getSuggestionsFromImage(dataUrl, mime);
    } catch {
      alert('Unable to use remote image for AI suggestions — please upload directly.');
    }
  }
  private fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  private async fetchImageAsDataUrl(url: string): Promise<string> {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Failed to fetch remote image');
    const blob = await resp.blob();
    return await this.fileToDataUrl(new File([blob], 'fetched', { type: blob.type || 'image/jpeg' }));
  }

  async getSuggestionsFromImage(base64Image: string, mimeType: string) {
    this.isGenerating = true;
    try {
    
      const base64Data = base64Image.split(',')[1];

      const availableOptions = {
        categories: this.categories.filter(Boolean),
        colors: this.colorOptions,
        fabrics: this.fabricOptions,
        fits: this.fitOptions,
        necklines: this.necklineOptions,
        sleeveTypes: this.sleeveTypeOptions,
        patterns: this.patternOptions
      };

      const prompt = `
Analyze the product image and return ONLY JSON:
{
  "name": "string (6–12 words)",
  "description": "2–3 concise sentences",
  "tags": ["t1","t2","t3","t4"],
  "suggestions": {
     "category":[{"value":"...", "score":0.0}],
     "color":[...], "fabric":[...], "fit":[...], "neckline":[...],
     "sleeveType":[...], "pattern":[...]
  },
  "cropAdvice": ["..."],
  "backgroundAdvice": ["..."],
  "titleVariants": ["v1","v2","v3"]
}
CONTROLLED VOCABS:
Categories:[${availableOptions.categories.join(', ')}]
Colors:[${availableOptions.colors.join(', ')}]
Fabrics:[${availableOptions.fabrics.join(', ')}]
Fits:[${availableOptions.fits.join(', ')}]
Necklines:[${availableOptions.necklines.join(', ')}]
Sleeve Types:[${availableOptions.sleeveTypes.join(', ')}]
Patterns:[${availableOptions.patterns.join(', ')}]
Return JSON only.
      `.trim();

      const parts = [{ text: prompt }, { inlineData: { data: base64Data, mimeType } }];
      let text = await this.geminiCloud.generateContent({
        model: 'gemini-2.5-pro',
        contents: [{ role: 'user', parts }]
      });
      text = text
        .replace(/```json\s*/i,'')
        .replace(/```\s*$/i,'')
        .trim();

      const out = JSON.parse(text);

      this.product.name = out.name || this.product.name;
      this.product.description = out.description || this.product.description;
      if (Array.isArray(out.tags) && out.tags.length) {
        const merged = Array.from(new Set([...(this.product.tags||[]), ...out.tags.map((t:string)=>t.toLowerCase())]));
        this.product.tags = merged.slice(0, 10);
      }

      this.attrSuggestions = out.suggestions || {};
      let suggestedCategory: string | null = null;

      (['category','color','fabric','fit','neckline','sleeveType','pattern'] as AttributeKey[]).forEach(k => {
        const picks: AttrSuggestion[] = (this.attrSuggestions[k] || []).slice(0,3);
        const top = picks[0];
        if (!top) return;
        const normalized = this.normalizeToVocab(top.value, k);

        // always apply category if valid, and store it
        if (k === 'category' && normalized) {
          (this.product as any)[k] = normalized;
          suggestedCategory = normalized;
        } else if (top.score >= 0.7 && normalized) {
          (this.product as any)[k] = normalized;
        }
      });

      this.cropSuggestions = Array.isArray(out.cropAdvice) ? out.cropAdvice : [];
      this.bgSuggestions   = Array.isArray(out.backgroundAdvice) ? out.backgroundAdvice : [];
      this.titleVariants   = Array.isArray(out.titleVariants) ? out.titleVariants.slice(0,3) : [];
      
      // 💡 Auto-generate SKU preview only if user hasn't manually entered one
      if (!this.productId && suggestedCategory && !this.manualSkuEntered && !this.product.sku) {
        this.product.sku = await this.generateSequentialSKU(suggestedCategory, this.product.name || '');
      }

    } catch (err) {
      console.error('AI suggestion error', err);
      alert('AI suggestions failed — see console.');
    } finally {
      this.isGenerating = false;
    }
  }

  private normalizeToVocab(value: string, key: AttributeKey): string | null {
    const v = (value || '').toString().trim();
    if (!v) return null;
    const list = this.getVocab(key);
    const exact = list.find(x => x.toLowerCase() === v.toLowerCase());
    if (exact) return exact;
    const pref = list.find(x => x.toLowerCase().startsWith(v.toLowerCase().slice(0,3)));
    return pref || null;
  }
  private getVocab(key: AttributeKey): string[] {
    switch (key) {
      case 'category': return this.categories;
      case 'color': return this.colorOptions;
      case 'fabric': return this.fabricOptions;
      case 'fit': return this.fitOptions;
      case 'neckline': return this.necklineOptions;
      case 'sleeveType': return this.sleeveTypeOptions;
      case 'pattern': return this.patternOptions;
    }
  }

  // ----------------- Tags -----------------
  loadAllTags() {
    try {
      const tagCol = collection(this.firestore, 'tags');
      getDocs(tagCol).then(snap => {
        this.allTags = snap.docs.map(d => d.data()['name']?.toLowerCase()).filter(Boolean);
      });
    } catch (e) {
      console.error('Failed to load tags', e);
    }
  }
  onTagInputChange() {
    const q = this.tagInput.trim().toLowerCase();
    this.filteredTags = q
      ? this.allTags.filter(t => t.includes(q) && !this.product.tags.includes(t)).slice(0,5)
      : [];
    this.selectedSuggestionIndex = 0;
  }
  selectTag(tag: string) {
    const t = (tag||'').trim().toLowerCase();
    if (!t) return;
    if (!this.product.tags.includes(t)) this.product.tags.push(t);
    this.tagInput = ''; this.filteredTags = [];
  }
  removeTag(tag: string) { this.product.tags = this.product.tags.filter((t:string)=> t!==tag); }
  onKeyDown(e: KeyboardEvent) {
    if (e.key==='ArrowDown') { e.preventDefault(); if (this.selectedSuggestionIndex < this.filteredTags.length-1) this.selectedSuggestionIndex++; }
    else if (e.key==='ArrowUp') { e.preventDefault(); if (this.selectedSuggestionIndex > 0) this.selectedSuggestionIndex--; }
    else if (e.key==='Enter') { e.preventDefault(); if (this.filteredTags[this.selectedSuggestionIndex]) this.selectTag(this.filteredTags[this.selectedSuggestionIndex]); else if (this.tagInput.trim()) this.selectTag(this.tagInput.trim()); }
  }

  // ----------------- Sizes / Sets -----------------
  async onSizeChartChange() {
    if (!this.selectedSizeChartId) {
      this.selectedSizeChart = null;
      this.availableSizes = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'];
      this.sizeIndex = this.availableSizes.reduce((a,s,i)=> (a[s]=i,a), {} as Record<string, number>);
      // Reset hide flags
      this.hideNeckline = false;
      this.hideSleeveType = false;
      this.hideFitType = false;
      return;
    }

    const chart = this.sizeCharts.find(c => c.id === this.selectedSizeChartId);
    if (chart && Array.isArray(chart.sizes)) {
      this.selectedSizeChart = chart;
      this.availableSizes = [...chart.sizes];
      this.sizeIndex = this.availableSizes.reduce((a,s,i)=> (a[s]=i,a), {} as Record<string, number>);
      
      // Set hide flags based on size chart settings
      this.hideNeckline = chart.hideNeckline ?? false;
      this.hideSleeveType = chart.hideSleeveType ?? false;
      this.hideFitType = chart.hideFitType ?? false;
      
      // Remove sizes from product.sizes that are not in the selected chart
      if (Array.isArray(this.product.sizes)) {
        const validSizes = this.product.sizes.filter((s: SizeRow) => 
          this.availableSizes.includes(s.label)
        );
        // Only update if there are changes to avoid unnecessary updates
        if (validSizes.length !== this.product.sizes.length) {
          this.product.sizes = validSizes;
        }
      }
      if (this.useColorVariants) {
        for (const v of this.colorVariants) {
          if (!Array.isArray(v.sizes)) continue;
          const valid = v.sizes.filter((s) => this.availableSizes.includes(s.label));
          if (valid.length !== v.sizes.length) v.sizes = valid;
        }
      }
      
      this.updateGroupedSizes();
    } else {
      // Chart not found, reset to defaults
      this.selectedSizeChart = null;
      this.availableSizes = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'];
      this.sizeIndex = this.availableSizes.reduce((a,s,i)=> (a[s]=i,a), {} as Record<string, number>);
      this.hideNeckline = false;
      this.hideSleeveType = false;
      this.hideFitType = false;
    }
  }

  hasSize(label: string): boolean {
    return Array.isArray(this.product?.sizes)
      ? this.product.sizes.some((ps: SizeRow) => ps.label === label)
      : false;
  }
  toggleSizePill(label: string) {
    if (!Array.isArray(this.product?.sizes)) this.product.sizes = [];
    const i = this.product.sizes.findIndex((ps: SizeRow) => ps.label === label);
    if (i >= 0) {
      this.product.sizes.splice(i, 1);
    } else {
      this.product.sizes.push({
        label,
        inventory: 0,
        price: this.product.price || 0,
        moq: 1
      });
    }
    this.updateGroupedSizes();
  }
  addSize() {
    const label = (this.selectedSizeToAdd||'').trim(); if (!label) return;
    if (this.product.sizes.some((s:SizeRow)=> s.label===label)) { this.selectedSizeToAdd=''; return; }
    this.product.sizes.push({ label, inventory: 0, price: this.product.price || 0, moq: 1 });
    this.selectedSizeToAdd = '';
    this.updateGroupedSizes();
  }
  removeSize(i: number) {
    this.product.sizes.splice(i,1);
    this.updateGroupedSizes();
  }
  getAvailableSizes() {
    const selected = (this.product.sizes||[]).map((s:SizeRow)=> s.label);
    return this.availableSizes.filter(s => !selected.includes(s));
  }
  updateGroupedSizes() {
    const labelIndex: Record<string, number> = this.sizeIndex;
    const rows = this.getSizesRowsForSetLogic();
    const active = (rows || [])
      .filter((s: SizeRow) => this.sizeRowEligibleForSellAsSetTopology(s))
      .sort((a: SizeRow, b: SizeRow) => (labelIndex[a.label] ?? 999) - (labelIndex[b.label] ?? 999));
    
    const sets: string[][] = [];
    const free: Array<{ label: string; leftover: number }> = [];
    
    // Only detect sets if "Sell as Set" is enabled
    if (this.product.setConfig?.enabled) {
      // Detect contiguous sets (3+ consecutive sizes)
      let curr: string[] = [];
      for (let i=0;i<active.length;i++) {
        const currIdx = labelIndex[active[i].label];
        const prevIdx = labelIndex[active[i-1]?.label];
        if (i===0 || currIdx === prevIdx+1) curr.push(active[i].label);
        else { if (curr.length>=3) sets.push([...curr]); curr = [active[i].label]; }
      }
      if (curr.length>=3) sets.push([...curr]);
      
      // Calculate free sizes with leftover inventory
      const usedInSets = sets.flat();
      
      // First, add sizes that are not in any set (full inventory as free)
      active.forEach((s: SizeRow) => {
        if (!usedInSets.includes(s.label)) {
          free.push({ label: s.label, leftover: Number(s.inventory) || 0 });
        }
      });
      
      // Then, calculate leftover inventory for sizes that are in sets
      sets.forEach((set: string[]) => {
        const setsAvailable = this.getSetAvailability(set);
        set.forEach((sizeLabel: string) => {
          const sizeRow = active.find((s: SizeRow) => s.label === sizeLabel);
          if (sizeRow) {
            const totalInventory = Number(sizeRow.inventory) || 0;
            const moq = Math.max(1, Number(sizeRow.moq) || 1);
            const usedForSets = setsAvailable * moq;
            const leftover = totalInventory - usedForSets;
            
            if (leftover > 0) {
              // Check if this size is already in free (from another set or standalone)
              const existingIndex = free.findIndex(f => f.label === sizeLabel);
              if (existingIndex >= 0) {
                // If already exists, add to leftover (in case it's in multiple sets)
                free[existingIndex].leftover += leftover;
              } else {
                // Add new free size with leftover
                free.push({ label: sizeLabel, leftover });
              }
            }
          }
        });
      });
    } else {
      // When set is disabled, all sizes are free (no sets detected)
      active.forEach((s: SizeRow) => {
        free.push({ label: s.label, leftover: Number(s.inventory) || 0 });
      });
    }
    
    // Sort free sizes by label index
    free.sort((a, b) => (labelIndex[a.label] ?? 999) - (labelIndex[b.label] ?? 999));
    
    this.groupedSizes = { sets, free };

    // Update set selection if enabled
    if (this.product.setConfig?.enabled) {
      const currentLabels = this.product.setConfig.setLabels || [];
      const foundIndex = this.groupedSizes.sets.findIndex(
        s => JSON.stringify(s) === JSON.stringify(currentLabels)
      );
      if (foundIndex === -1) {
        if (currentLabels.length) {
          alert(`The previously selected set [${currentLabels.join(', ')}] is no longer valid. Please reselect.`);
        }
        if (this.groupedSizes.sets.length) {
          this.selectedSetIndex = 0;
          this.product.setConfig.setLabels = [...this.groupedSizes.sets[0]];
        } else {
          this.selectedSetIndex = 0;
          this.product.setConfig.setLabels = [];
        }
      } else {
        this.selectedSetIndex = foundIndex;
      }
    } else {
      // Clear set labels when disabled
      this.product.setConfig.setLabels = [];
      this.selectedSetIndex = 0;
    }
  }
  getSetAvailability(set: string[]): number {
    if (!this.trackInventory) return 0;
    const rows = this.getSizesRowsForSetLogic();
    const n = set.map((label) => {
      const row = (rows || []).find((s: SizeRow) => s.label === label);
      const inv = Number(row?.inventory) || 0;
      const moq = Math.max(1, Number(row?.moq) || 1);
      return Math.max(0, Math.floor(inv / moq));
    });
    return n.length ? Math.min(...n) : 0;
  }

  /** Contiguous 3+ size runs with stock & MOQ, from one size list (e.g. one color). */
  private detectContiguousSetsFromRows(rows: SizeRow[]): string[][] {
    const labelIndex: Record<string, number> = this.sizeIndex;
    const active = (rows || [])
      .filter((s: SizeRow) => this.sizeRowEligibleForSellAsSetTopology(s))
      .sort((a: SizeRow, b: SizeRow) => (labelIndex[a.label] ?? 999) - (labelIndex[b.label] ?? 999));
    const sets: string[][] = [];
    let curr: string[] = [];
    for (let i = 0; i < active.length; i++) {
      const currIdx = labelIndex[active[i].label];
      const prevIdx = labelIndex[active[i - 1]?.label];
      if (i === 0 || currIdx === prevIdx + 1) curr.push(active[i].label);
      else {
        if (curr.length >= 3) sets.push([...curr]);
        curr = [active[i].label];
      }
    }
    if (curr.length >= 3) sets.push([...curr]);
    return sets;
  }

  getDetectedSetsForVariant(v: ColorVariantForm | null): string[][] {
    if (!v) return [];
    return this.detectContiguousSetsFromRows(v.sizes || []);
  }

  /** Full sets for one color only (min of floor(inv/moq) over labels; missing size ⇒ 0). */
  getSetAvailabilityForVariant(v: ColorVariantForm | null, set: string[]): number {
    if (!this.trackInventory || !v || !set?.length) return 0;
    const n = set.map((label) => {
      const row = (v.sizes || []).find((s: SizeRow) => s.label === label);
      if (!row) return 0;
      const inv = Number(row.inventory) || 0;
      const moq = Math.max(1, Number(row.moq) || 1);
      return Math.max(0, Math.floor(inv / moq));
    });
    return n.length ? Math.min(...n) : 0;
  }

  /**
   * Sizes with MOQ that are not exactly zero stock — includes minus stock (backorder)
   * so Sell-as-set contiguous runs stay detected after overselling.
   */
  private sizeRowEligibleForSellAsSetTopology(s: SizeRow): boolean {
    const moq = Number(s.moq);
    if (!Number.isFinite(moq) || moq <= 0) return false;
    const inv = Number(s.inventory);
    if (!Number.isFinite(inv)) return false;
    return inv !== 0;
  }

  /**
   * Full sets available for a fixed list of size labels.
   * Multi-color: minimum across variants (tightest color). Single: aggregate rows.
   */
  setsAvailableForLabels(labels: string[]): number {
    if (!this.trackInventory || !labels?.length) return 0;
    if (this.useColorVariants && this.colorVariants.length) {
      return Math.min(...this.colorVariants.map((v) => this.getSetAvailabilityForVariant(v, labels)));
    }
    return this.getSetAvailability(labels);
  }
  onSetEnabledChange() {
    if (!this.product.setConfig.enabled) {
      this.product.setConfig.setLabels = [];
      this.product.setConfig.moqSets = 1;
      this.product.setConfig.pricePerSet = null;
      this.product.setConfig.showFreeSizes = true; // Reset to default
      // Recalculate grouped sizes (will show all as free)
      this.updateGroupedSizes();
      return;
    }
    // When enabling, set default showFreeSizes to true if not set
    if (this.product.setConfig.showFreeSizes === undefined) {
      this.product.setConfig.showFreeSizes = true;
    }
    // When enabling, recalculate to detect sets
    this.updateGroupedSizes();
    if (this.groupedSizes.sets.length) {
      this.selectedSetIndex = 0;
      this.product.setConfig.setLabels = [...this.groupedSizes.sets[0]];
    } else {
      this.product.setConfig.setLabels = [];
    }
  }
  onSelectedSetChange() {
    const selected = this.getSelectedSet();
    this.product.setConfig.setLabels = [...selected];
  }
  getSelectedSet(): string[] {
    return this.groupedSizes.sets[this.selectedSetIndex] || [];
  }
  maxSetsAvailableForSelected(): number {
    const set = this.getSelectedSet();
    return this.setsAvailableForLabels(set);
  }

  // ----------------- Misc -----------------
  onCategoryChange() {
    this.refreshAutoSkuPreview();
  }

  onProductNameChangeForSku() {
    this.refreshAutoSkuPreview();
  }

  private refreshAutoSkuPreview() {
    if (this.productId || this.manualSkuEntered || !this.product.category) return;
    void this.generateSequentialSKU(this.product.category, this.product.name || '').then((sku) => {
      this.product.sku = sku;
    });
  }
  
  /**
   * Manually trigger auto-generation of SKU
   */
  async generateAutoSku() {
    if (!this.product.category) {
      alert('Please select a category first to auto-generate SKU.');
      return;
    }
    const sku = await this.generateSequentialSKU(this.product.category, this.product.name || '');
    this.product.sku = sku;
    this.manualSkuEntered = false; // Reset flag since we're auto-generating
  }
  
  /**
   * Track when user manually types in SKU field
   */
  onSkuInput() {
    if (this.product.sku && this.product.sku.trim()) {
      this.manualSkuEntered = true;
    } else {
      this.manualSkuEntered = false;
    }
  }
  generateProductName() {
    const { color, pattern, fit, fabric, category } = this.product;
    const parts = [color, pattern, fit, fabric, category].map((p:string)=> p?.trim()).filter(Boolean);
    this.product.name = parts.join(' ');
  }
  
  /**
   * Generates the NEXT SKU number for client-side PREVIEW. 
   * NOTE: This is NOT atomic and does not guarantee uniqueness on its own.
   * Uniqueness is guaranteed by the transaction in createProduct().
   */
  async generateSequentialSKU(category: string, productName: string): Promise<string> {
    if (!category || !this.storeId) return 'XXXX-0000';
    const { counterKey, prefixLabel } = computeSkuPrefix(this.skuGenSettings, {
      storeId: this.storeId,
      category,
      productName: productName || ''
    });
    const counterRef = doc(this.firestore, `stores/${this.storeId}/counters/sku_${counterKey}`);

    try {
      const snap = await getDoc(counterRef);
      let currentNumber = 0;
      if (snap.exists()) {
        const data: any = snap.data();
        currentNumber = data.last || 0;
      }
      const nextNumber = currentNumber + 1;
      return formatSkuWithSequence(this.skuGenSettings, prefixLabel, nextNumber);
    } catch (e) {
      console.warn('Failed to retrieve SKU counter for preview, defaulting to 1.', e);
      return formatSkuWithSequence(this.skuGenSettings, prefixLabel, 1);
    }
  }

  async backfillKeywords(storeId: string) {
    if (!storeId) { alert('Missing storeId'); return; }
    let lastDoc: any = null; let updated = 0;
    try {
      while (true) {
        const pageQ = lastDoc
          ? query(collection(this.firestore, `stores/${storeId}/products`), orderBy('createdAt'), startAfter(lastDoc), limit(400))
          : query(collection(this.firestore, `stores/${storeId}/products`), orderBy('createdAt'), limit(400));
        const snap = await getDocs(pageQ);
        if (snap.empty) break;
        const batch = writeBatch(this.firestore);
        snap.docs.forEach(d => {
          const data = d.data() as any;
          const tags = (data.tags || []).map((t:string)=> (t||'').toLowerCase());
          const keywords = buildKeywords(data.name || '', tags);
          const active = (String(data.activeStatus).toLowerCase() === 'true') ? 'true' : 'false';
          batch.update(doc(this.firestore, `stores/${storeId}/products/${d.id}`), {
            nameKeywords: keywords,
            activeStatus: active
          });
        });
        await batch.commit();
        updated += snap.size;
        lastDoc = snap.docs[snap.docs.length-1];
      }
      alert(`Backfill complete. Updated ${updated} products.`);
    } catch (e) {
      console.error(e);
      alert('Backfill failed—check console for details.');
    }
  }
}