import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import {
  Firestore, doc, getDoc, setDoc, collection, getDocs,
  Timestamp, writeBatch, limit, query, startAfter, orderBy, runTransaction
} from '@angular/fire/firestore';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL
} from '@angular/fire/storage';
import { ActivatedRoute, Router } from '@angular/router';
import { v4 as uuidv4 } from 'uuid';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { environment } from '../../../../environments/environment';
import { buildKeywords, slugify } from '../search-keywords.util';
import { PlanService } from '../../../services/plan.service';
import { AuthService } from '../../../services/auth.service';

type AttributeKey = 'category'|'color'|'fabric'|'fit'|'neckline'|'sleeveType'|'pattern';
type AttrSuggestion = { value: string; score: number };

type SizeRow = {
  label: string;
  inventory: number;
  price: number;
  moq: number;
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
  featureIndex = 0;
  uploadProgress = 0;
  isDragOver = false;

  // ---------- AI (Gemini key from environment) ----------
  genAI = new GoogleGenerativeAI(environment.gemini ?? '');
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
    private authSvc: AuthService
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
    
    this.productId = this.route.snapshot.paramMap.get('id');
    if (this.productId) await this.loadProduct();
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
      if (this.userLocationId && locStock[this.userLocationId]) {
        const stockMap = locStock[this.userLocationId];
        this.branchStock = {};
        for (const s of sizes) {
          this.branchStock[s.label] = Number(stockMap[s.label] || 0);
        }
      } else {
        this.branchStock = {};
      }
      
      // Reset manual SKU flag when loading existing product
      this.manualSkuEntered = !!data.sku;

      this.product.setConfig = {
        enabled: !!data.setConfig?.enabled,
        setLabels: Array.isArray(data.setConfig?.setLabels) ? data.setConfig.setLabels : [],
        moqSets: Math.max(1, Number(data.setConfig?.moqSets) || 1),
        pricePerSet: data.setConfig?.pricePerSet !== undefined ? Number(data.setConfig.pricePerSet) : null,
        showFreeSizes: data.setConfig?.showFreeSizes !== undefined ? !!data.setConfig.showFreeSizes : true
      };

      this.mediaItems = (this.product.photos || []).map((url: string) => ({ id: uuidv4(), url }));
      this.featureIndex = 0;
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
      
      this.updateGroupedSizes();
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
    if (this.product.costPerItem !== null && this.product.costPerItem < 0) {
      alert('Cost per item cannot be negative.');
      return;
    }
    const sellingPrice = Number(this.product.price) || 0;
    const compareAtPrice = Number(this.product.discount) || 0;

    if (compareAtPrice > 0 && compareAtPrice <= sellingPrice) {
      alert('Compare-at Price must be greater than Selling Price.');
      return;
    }

    this.product.sizes = (this.product.sizes || []).map((s: SizeRow) => ({
      label: s.label,
      inventory: Number(s.inventory) || 0,
      price: Number(s.price ?? this.product.price ?? 0) || 0,
      moq: Math.max(1, Number(s.moq) || 1)
    }));

    if (this.product.setConfig.enabled) {
      if (!this.product.setConfig.setLabels?.length) {
        alert('Please choose a size set to sell.');
        return;
      }
      this.product.setConfig.moqSets = Math.max(1, Number(this.product.setConfig.moqSets) || 1);

      if (this.product.setConfig.pricePerSet !== null) {
        this.product.setConfig.pricePerSet = Number(this.product.setConfig.pricePerSet) || 0;
      }
      const avail = this.getSetAvailability(this.product.setConfig.setLabels);
      if (this.product.setConfig.moqSets > avail) {
        const ok = confirm(`Entered Set MOQ (${this.product.setConfig.moqSets}) exceeds current availability (${avail}). Save anyway?`);
        if (!ok) return;
      }
    } else {
      this.product.setConfig = { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null, showFreeSizes: true };
    }

    // sanitize undefined
    if (this.product.setConfig.pricePerSet === undefined) {
      delete this.product.setConfig.pricePerSet;
    }

    const isNew = !this.productId;
    const productId = this.productId || uuidv4();
    this.loading = true;

    try {
      const uploadedUrls = await this.uploadNewImagesAsWebP(productId);
      // Ensure photos array is built before transaction
      this.product.photos = uploadedUrls.slice(0, this.maxMedia);

      this.product.trackInventory = this.trackInventory;
      this.product.totalInventory = this.trackInventory
        ? (Array.isArray(this.product.sizes)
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

      // 💡 SKU HANDLING: Check uniqueness BEFORE transaction (for manual SKUs)
      let finalSku = (this.product.sku || '').trim();
      
      // Check for SKU uniqueness if manually entered (before transaction)
      if (finalSku) {
        const existingProductQuery = collection(this.firestore, `stores/${this.storeId}/products`);
        const existingProducts = await getDocs(existingProductQuery);
        const skuExists = existingProducts.docs.some(doc => {
          const data = doc.data();
          return data['sku'] === finalSku && doc.id !== productId;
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
        
        // 1. For new products: generate SKU if not manually entered
        if (isNew) {
          if (finalSku) {
            // Use manually entered SKU (already validated above)
            this.product.sku = finalSku;
          } else {
            // Auto-generate SKU if not manually entered
            if (!this.product.category) {
              throw new Error("Category is required for auto SKU generation. Either enter a category or provide a manual SKU.");
            }
            
            const prefix = (this.storeId.substring(0, 3) + this.product.category.substring(0, 3)).toUpperCase();
            const counterRef = doc(this.firestore, `stores/${this.storeId}/counters/sku_${prefix}`);
            
            // Read the current counter value within the transaction
            const counterSnap = await transaction.get(counterRef);
            
            let newNumber = 1;
            if (counterSnap.exists()) {
              const data: any = counterSnap.data();
              newNumber = data.last ? data.last + 1 : 1;
            }
            
            const formatted = newNumber.toString().padStart(4,'0');
            finalSku = `${prefix}-${formatted}`; // Generate the unique SKU
            
            // Update the product object with the generated SKU
            this.product.sku = finalSku;
            
            // Atomically update the counter
            transaction.set(counterRef, { last: newNumber }, { merge: true });
          }
          
          // Set metadata for new products
          this.product.createdAt = Timestamp.now();
          this.product.activeStatus = true;
        }

        // Save the product document (new or existing)
        transaction.set(productRef, this.product, { merge: true });
      });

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
    // Wait for all uploads to complete
    const uploadedUrls = await Promise.all(uploads);

    // After successful uploads, remove the files that were uploaded to prevent re-upload
    this.mediaItems.forEach(m => delete m.file);
    
    return uploadedUrls;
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
    const art = (this.product.sku || 'SKU').replace(/[^a-z0-9-_]/gi,'');
    const ts = Date.now();
    const idx = String(i+1).padStart(2,'0');
    return `${art}-${ts}-${idx}.webp`;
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
    if (!this.mediaItems.length) { alert('Upload an image first.'); return; }
    const item = this.mediaItems[this.featureIndex];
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
      const model = this.genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
      const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
      let text = result.response.text()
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
        this.product.sku = await this.generateSequentialSKU(suggestedCategory);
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
    const active = (this.product.sizes||[])
      .filter((s:SizeRow)=> Number(s.inventory) > 0 && Number(s.moq) > 0)
      .sort((a:SizeRow,b:SizeRow)=> (labelIndex[a.label] ?? 999) - (labelIndex[b.label] ?? 999));
    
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
    const n = set.map(label => {
      const row = (this.product.sizes||[]).find((s:SizeRow)=> s.label===label);
      const inv = Number(row?.inventory) || 0;
      const moq = Math.max(1, Number(row?.moq) || 1);
      return Math.floor(inv / moq);
    });
    return n.length ? Math.min(...n) : 0;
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
    if (!set.length) return 0;
    return this.getSetAvailability(set);
  }

  // ----------------- Misc -----------------
  onCategoryChange() {
    // 💡 Auto-generate SKU preview only if user hasn't manually entered one
    if (!this.productId && this.product.category && !this.manualSkuEntered && !this.product.sku) {
      this.generateSequentialSKU(this.product.category).then(sku => this.product.sku = sku);
    }
  }
  
  /**
   * Manually trigger auto-generation of SKU
   */
  async generateAutoSku() {
    if (!this.product.category) {
      alert('Please select a category first to auto-generate SKU.');
      return;
    }
    const sku = await this.generateSequentialSKU(this.product.category);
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
  async generateSequentialSKU(category: string): Promise<string> {
    if (!category || !this.storeId) return 'XXXX-0000';
    const prefix = (this.storeId.substring(0, 3) + category.substring(0, 3)).toUpperCase();
    const counterRef = doc(this.firestore, `stores/${this.storeId}/counters/sku_${prefix}`);
    
    try {
        const snap = await getDoc(counterRef);
        let currentNumber = 0;
        if (snap.exists()) {
          const data: any = snap.data();
          currentNumber = data.last || 0;
        }
        const nextNumber = currentNumber + 1; // Predict the next number
        const formatted = nextNumber.toString().padStart(4,'0');
        return `${prefix}-${formatted}`;
    } catch (e) {
        console.warn("Failed to retrieve SKU counter for preview, defaulting to 1.", e);
        return `${prefix}-0001`;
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