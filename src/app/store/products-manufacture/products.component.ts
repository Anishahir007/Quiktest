import { Component, OnInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  collection,
  getDocs,
  getFirestore,
  writeBatch,
  doc,
  setDoc,
  getDoc,
  Timestamp,
  updateDoc,
  Firestore,
  runTransaction
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { slugify, buildKeywords } from '../../search-keywords.util';
import { AuthService } from '../../services/auth.service';
import { PlanService } from '../../services/plan.service';
import {
  StockTransferDeliveryNoteData,
  StockTransferDeliveryNoteItem,
  StockTransferDeliveryNoteService
} from './stock-transfer-delivery-note.service';
import { v4 as uuidv4 } from 'uuid';
import {
  aggregateSizesFromColorVariants,
  totalInventoryFromColorVariants,
  variantStockKey
} from './product-color-variant.util';

type ProductRow = {
  id: string;
  photos: string[];
  name?: string;
  sku?: string;
  category?: string;
  description?: string;
  fabric?: string;
  color?: string;
  fit?: string;
  pattern?: string;
  neckline?: string;
  sleeveType?: string;
  price?: number;
  discount?: number;
  selectedSizes?: string[];
  sizes?: { label: string; inventory: number; price?: number }[];
  sizeInventory?: string;
  colorVariantsJson?: string;
  tags?: string[];
  trackInventory?: boolean;
  totalInventory?: number;
  /** Inventory shown for current user location context */
  inventoryAtLocation?: number;
  activeStatus?: boolean;
  costPerItem?: number;
  setConfig?: any;
  slug?: string;
  nameKeywords?: string[];
  createdAt?: Date | null;
  rack?: string;
  row?: string;
  businessLocationIds?: string[];
  locationNames?: string; // Display: which locations this product is in
  /** Per-branch stock map. Example: { "loc123": { "S": 2, "M": 1 } } */
  locationStock?: Record<string, Record<string, number>>;
  rowHighlightClass?: string;
  inventoryStatusText: string;
  inventoryStatusClass: string;
  useColorVariants?: boolean;
  colorVariants?: any[];
};

interface InventorySummaryEntry {
  count: number;
  delta: number;
}

/** For product label PDF (same as purchase labels). */
type ProductLabelItem = { sku: string; textTop?: string; textMid?: string; textBottom?: string; price?: number };

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent, RouterLink],
  templateUrl: './products.component.html',
  styleUrls: ['./products.component.css']
})
export class ProductsComponent implements OnInit {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  storeId!: string;
  products: ProductRow[] = [];
  allProducts: ProductRow[] = []; // Store all products for filtering
  loading = true;
  readonly LOW_STOCK_THRESHOLD = 10;
  selectedFilter: 'all' | 'active' | 'inactive' | 'lowStock' = 'all'; // Track selected filter

  addProductRoute = '/';
  rowRouteBase = '';
  
  // --- New Category/Attribute Management ---
  allCategories: string[] = []; 

  // CSV modal state
  csvPreview: Record<string, string>[] = [];
  csvHeaders: string[] = [];
  showCsvModal = false;
  importing = false;
  progress = 0;
  
  // Image upload state
  uploadingImages: { [key: string]: boolean } = {}; // Track upload per row:column
  imagePreviews: { [key: string]: string[] } = {}; // Track preview URLs per row:column

  userRole: string | null = null;
  /** Dynamic permission check: controls visibility of Add Product button */
  canAddProduct = false;
  private roleProfileId: string | null = null;
  userLocationId: string | null = null;
  locationIdToName: Record<string, string> = {};
  locationIdToAddress: Record<string, string> = {};
  locationIdToState: Record<string, string> = {};
  locationIdToCity: Record<string, string> = {};
  locationIdToPinCode: Record<string, string> = {};
  locationIdToPhone: Record<string, string> = {};
  locationIdToEmail: Record<string, string> = {};
  locationIdToGstin: Record<string, string> = {};
  db: Firestore;

  // Store profile/doc for delivery note header (address, GSTIN etc.)
  storeProfile: any | null = null;
  storeDoc: any | null = null;

  inventoryModalProduct: ProductRow | null = null;
  showInventoryModal = false;
  expandedLocationInModal: string | null = null;

  // Stock transfer modal (supports multiple selected products)
  showStockTransferModal = false;
  transferProducts: ProductRow[] = [];
  transferTargetLocationId: string | null = null;
  /** Qty map: productId -> sizeLabel -> qty */
  transferQtyBySize: Record<string, Record<string, number>> = {};
  transferringStock = false;

  // Delivery note modal (step 2 for stock transfer)
  showDeliveryNoteModal = false;
  /** Pending qty map carried into delivery-note step (same shape as transferQtyBySize) */
  pendingTransferQtyBySize: Record<string, Record<string, number>> = {};
  pendingTransferProducts: ProductRow[] = [];
  pendingTargetLocationId: string | null = null;
  deliveryForm = {
    deliveryNoteNo: '',
    eWayBillNo: '',
    dispatchDocNo: '',
    referenceNo: '',
    dispatchedThrough: '',
    destination: '',
    lrNo: '',
    vehicleNo: ''
  };

  // Bulk price update state
  selectedProducts: ProductRow[] = [];
  showPriceUpdateModal = false;
  priceUpdateType: 'increase' | 'decrease' = 'increase';
  priceUpdateMode: 'absolute' | 'percentage' = 'absolute';
  priceUpdateValue: number = 0;
  updatingPrices = false;

  // Plan info (starter/classic/pro) loaded from stores/{storeId}/settings/plan
  currentPlan: string | null = null;

  inventorySummary: Record<'total' | 'active' | 'inactive' | 'lowStock', InventorySummaryEntry> = {
    total: { count: 0, delta: 0 },
    active: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 },
    lowStock: { count: 0, delta: 0 }
  };

  // UPDATED: Reordered and renamed 'Inventory' column field to use the new status field
  tableColumns = [
    { field: 'photos', label: 'Image' },
    { field: 'name', label: 'Name' },
    { field: 'sku', label: 'SKU' },
    { field: 'category', label: 'Category' },
    { field: 'locationNames', label: 'Locations' },
    { field: 'inventoryAtLocation', label: 'Inventory' },
    { field: 'inventoryStatusText', label: 'Stock Status' },
    { field: 'rack', label: 'Rack' },
    { field: 'row', label: 'Row' },
    { field: 'description', label: 'Description' },
    { field: 'fabric', label: 'Fabric' },
    { field: 'color', label: 'Color' },
    { field: 'fit', label: 'Fit' },
    { field: 'pattern', label: 'Pattern' },
    { field: 'neckline', label: 'Neckline' },
    { field: 'sleeveType', label: 'Sleeve Type' },
    { field: 'price', label: 'Price' },
    { field: 'selectedSizes', label: 'Sizes' }, 
    { field: 'tags', label: 'Tags' },
    { field: 'trackInventory', label: 'Inventory Tracking' },
    { field: 'activeStatus', label: 'Status' },
    { field: 'createdAt', label: 'Created At' }
  ];

  productFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange' | 'multiselect' | 'stockRange';
    options?: string[];
  }[] = [];

  viewUrlBuilder = (row: any) =>
    `https://quiklog.co/${this.storeId}/products/${row?.id}`;

  constructor(
    private route: ActivatedRoute,
    private authSvc: AuthService,
    private storage: Storage,
    private planService: PlanService,
    private deliveryNoteService: StockTransferDeliveryNoteService
  ) {
    this.db = getFirestore();
  }

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;

    this.rowRouteBase = `stores/${this.storeId}/products/edit`;
    this.addProductRoute = `add`;

    await this.loadPlan();
    await this.loadCategories();
    await this.loadStoreProfileForDeliveryNote();
    await this.loadLocationMap();
    await this.loadUserContext();
    await this.loadCanAddProductPermission();
    this.loadProducts();
  }

  private async loadPlan(): Promise<void> {
    try {
      const planData = await this.planService.getStorePlan(this.storeId);
      this.currentPlan = (planData?.plan || '').toLowerCase() || null;
      // Hide Rack/Row columns (and options in Columns popover) for non classic/pro plans
      if (this.currentPlan !== 'classic' && this.currentPlan !== 'pro') {
        this.tableColumns = this.tableColumns.filter(
          (c) => c.field !== 'rack' && c.field !== 'row'
        );
      }
    } catch (e) {
      console.error('Failed to load plan for products module', e);
      this.currentPlan = null;
    }
  }
  
  private async loadCategories() {
    try {
      const catCol = collection(this.db, `stores/${this.storeId}/category`);
      const snap = await getDocs(catCol);
      this.allCategories = snap.docs.map(d => d.data()['name']?.trim()).filter(Boolean);
    } catch (e) {
      console.error('Failed to load categories', e);
    }
  }

  private async loadUserContext() {
    this.userRole = await this.authSvc.getCurrentUserRole();
    this.userLocationId = await this.authSvc.getCurrentUserLocationId();
  }

  /**
   * Show "Add Product" when either:
   * - userRole is in legacy hardcoded set (store-admin / inventory-manager / sales-person), OR
   * - the dynamic role modules contain `products.create` (or legacy `products.edit`).
   *
   * This aligns with `moduleAccessGuard` used on `/products/add`.
   */
  private async loadCanAddProductPermission(): Promise<void> {
    const legacyAllowed = ['store-admin', 'inventory-manager', 'sales-person'];
    const legacyOk = legacyAllowed.includes(String(this.userRole || '').toLowerCase());
    if (legacyOk) {
      this.canAddProduct = true;
      return;
    }

    try {
      const uid = await this.authSvc.getCurrentUserId();
      if (!uid) {
        this.canAddProduct = false;
        return;
      }

      // Users/{uid} contains roleProfileId used by moduleAccessGuard
      const userSnap = await getDoc(doc(this.db, 'Users', uid));
      const userData = userSnap.exists() ? (userSnap.data() as any) : null;
      this.roleProfileId = userData?.roleProfileId ? String(userData.roleProfileId) : null;
      if (!this.roleProfileId) {
        this.canAddProduct = false;
        return;
      }

      const roleSnap = await getDoc(doc(this.db, `stores/${this.storeId}/roles/${this.roleProfileId}`));
      const roleData = roleSnap.exists() ? (roleSnap.data() as any) : null;
      const modules = Array.isArray(roleData?.modules) ? roleData.modules : [];

      // Primary permission for add/edit product
      this.canAddProduct = modules.includes('products.create') || modules.includes('products.edit');
    } catch (e) {
      console.warn('Failed to resolve products permission; hiding Add Product', e);
      this.canAddProduct = false;
    }
  }

  private async loadLocationMap() {
    try {
      const snap = await getDocs(collection(this.db, 'stores', this.storeId, 'locations'));
      this.locationIdToName = {};
      this.locationIdToAddress = {};
      this.locationIdToState = {};
      this.locationIdToCity = {};
      this.locationIdToPinCode = {};
      this.locationIdToPhone = {};
      this.locationIdToEmail = {};
      this.locationIdToGstin = {};
      snap.docs.forEach(d => {
        const data = d.data() as any;
        const name = (data.name || '').trim() || d.id;
        this.locationIdToName[d.id] = name;
        this.locationIdToAddress[d.id] = (data.address || '').toString();
        this.locationIdToState[d.id] = (data.state || '').toString();
        this.locationIdToCity[d.id] = (data.city || '').toString();
        this.locationIdToPinCode[d.id] = (data.pinCode || data.pincode || '').toString();
        this.locationIdToPhone[d.id] = (data.phone || '').toString();
        this.locationIdToEmail[d.id] = (data.email || '').toString();
        this.locationIdToGstin[d.id] = (data.gstin || '').toString();
      });
    } catch (e) {
      console.error('Failed to load locations for product list', e);
    }
  }

  private async loadStoreProfileForDeliveryNote(): Promise<void> {
    try {
      const profileRef = doc(this.db, `stores/${this.storeId}/settings/profile`);
      const profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        this.storeProfile = profileSnap.data();
      }
    } catch (e) {
      console.error('Failed to load store profile for delivery note', e);
    }
    try {
      const storeRef = doc(this.db, 'stores', this.storeId);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) {
        this.storeDoc = storeSnap.data();
      }
    } catch (e) {
      console.error('Failed to load store doc for delivery note', e);
    }
  }

  async loadProducts() {
    try {
      this.loading = true;
      const productSnap = await getDocs(
        collection(this.db, 'stores', this.storeId, 'products')
      );
      const lowStockThreshold = this.LOW_STOCK_THRESHOLD;
      this.products = productSnap.docs.map((snap) => {
        const data: any = snap.data();
        // Use sizes as source of truth so list matches Add/Edit product (inventory per size)
        let totalInventory = 0;
        if (data.useColorVariants && Array.isArray(data.colorVariants)) {
          totalInventory = totalInventoryFromColorVariants(data.colorVariants);
        } else if (Array.isArray(data.sizes)) {
          totalInventory = data.sizes.reduce((sum: number, s: { inventory?: number }) => sum + (Number(s.inventory) || 0), 0);
        } else {
          totalInventory = Number(data.totalInventory) || 0;
        } 
        
        // --- ROW HIGHLIGHT LOGIC (Kept but not used for inventory) ---
        let highlightClass = '';
        // if (totalInventory < 10) { highlightClass = 'low-stock-highlight'; } // REMOVED INVENTORY CHECK
        // -----------------------------------------

        // === INVENTORY STATUS (location-aware) ===
        let inventoryStatusText: string;
        let inventoryStatusClass: string;
        
        const locationStock = (data.locationStock && typeof data.locationStock === 'object') ? data.locationStock as Record<string, Record<string, number>> : {};
        const businessLocationIds = Array.isArray(data.businessLocationIds) ? data.businessLocationIds : [];
        
        // If logged-in user is assigned to a location, show inventory for that location; otherwise show main inventory
        let displayInventory = totalInventory;
        if (this.userLocationId) {
          const stock = locationStock?.[this.userLocationId] || {};
          displayInventory = Object.values(stock).reduce((sum, v) => sum + (Number(v) || 0), 0);
        }

        if (displayInventory === 0) {
          inventoryStatusText = `CRITICAL (${totalInventory})`;
          inventoryStatusClass = 'inventory-critical'; // Red
        } else if (displayInventory < lowStockThreshold) {
          inventoryStatusText = `LOW (${displayInventory})`;
          inventoryStatusClass = 'inventory-low'; // Yellow
        } else {
          inventoryStatusText = `OK (${displayInventory})`;
          inventoryStatusClass = 'inventory-ok'; // Green
        }
        // ========================================
        const locationNames = businessLocationIds
          .map((lid: string) => this.locationIdToName[lid] || lid)
          .join(', ') || 'Main store';

        return {
          id: snap.id,
          ...data,
          createdAt: data.createdAt?.toDate?.() || null,
          selectedSizes: Array.isArray(data.sizes)
            ? data.sizes.map((s: { label: string }) => s.label)
            : [],
          tags: Array.isArray(data.tags) ? data.tags : [],
          photos: Array.isArray(data.photos) ? data.photos : [],
          rowHighlightClass: highlightClass,
          totalInventory: totalInventory,
          // Inventory to show in the table for current user context
          inventoryAtLocation: displayInventory,
          businessLocationIds,
          locationNames,
          locationStock,
          inventoryStatusText: inventoryStatusText,
          inventoryStatusClass: inventoryStatusClass
        } as ProductRow;
      });
      // When user is assigned to a location, show only products visible at that location (for all roles including location admins)
      if (this.userLocationId) {
        this.products = this.products.filter(p => {
          const ids = p.businessLocationIds;
          return Array.isArray(ids) && ids.includes(this.userLocationId!);
        });
      }
      this.allProducts = [...this.products];
      this.applyFilter(); // Apply current filter
      this.generateFilterOptions();
      this.computeInventorySummary();
    } catch (err) {
      console.error('Failed to load products:', err);
      alert('Failed to load products — see console.');
    } finally {
      this.loading = false;
    }
  }

  generateFilterOptions() {
    const getUnique = (field: keyof ProductRow) =>
      [...new Set(this.products.map((p) => (p[field] as any)).filter(Boolean))];
    const getUniqueFromAll = (field: keyof ProductRow) =>
      [...new Set(this.allProducts.map((p) => (p[field] as any)).filter(Boolean))].sort();

    this.productFilters = [
      {
        field: 'activeStatus',
        label: 'Status',
        type: 'select',
        options: ['Active', 'Inactive']
      },
      {
        field: 'category',
        label: 'Category',
        type: 'select',
        options: getUnique('category') as string[]
      },
      {
        field: 'color',
        label: 'Color',
        type: 'select',
        options: getUnique('color') as string[]
      },
      {
        field: 'fabric',
        label: 'Fabric',
        type: 'select',
        options: getUnique('fabric') as string[]
      },
      {
        field: 'fit',
        label: 'Fit',
        type: 'select',
        options: getUnique('fit') as string[]
      },
      {
        field: 'neckline',
        label: 'Neckline',
        type: 'select',
        options: getUnique('neckline') as string[]
      },
      {
        field: 'pattern',
        label: 'Pattern',
        type: 'select',
        options: getUnique('pattern') as string[]
      },
      {
        field: 'sleeveType',
        label: 'Sleeve Type',
        type: 'select',
        options: getUnique('sleeveType') as string[]
      },
      { field: 'sku', label: 'SKU', type: 'text' },
      { field: 'name', label: 'Product Name', type: 'text' },
      {
        field: 'rack',
        label: 'Rack',
        type: 'select',
        options: getUniqueFromAll('rack') as string[]
      },
      {
        field: 'row',
        label: 'Row',
        type: 'select',
        options: getUniqueFromAll('row') as string[]
      },
      { field: 'createdAt', label: 'Created Date', type: 'dateRange' },
      {
        field: 'selectedSizes',
        label: 'Size',
        type: 'multiselect',
        options: [
          ...new Set(this.products.flatMap((p) => p.selectedSizes || []))
        ]
      },
      {
        field: 'tags',
        label: 'Tags',
        type: 'multiselect',
        options: [
          ...new Set(this.products.flatMap((p) => p.tags || []))
        ]
      },
      {
        field: 'totalInventory',
        label: 'Stock',
        type: 'stockRange'
      }
    ];
  }

  private computeInventorySummary() {
    const total = this.allProducts.length;
    let active = 0;
    let inactive = 0;
    let lowStock = 0;
    let totalDelta = 0;
    let activeDelta = 0;
    let inactiveDelta = 0;
    let lowStockDelta = 0;
    const weekAgo = this.daysAgo(7);
    // For branch users (assigned to a location), inventory at that location is 0 (until stock transfer); so Low Stock = 0
    const isBranchUser = !!this.userLocationId;

    for (const product of this.allProducts) {
      const createdAt = product.createdAt instanceof Date ? product.createdAt : product.createdAt ? new Date(product.createdAt) : null;
      const isRecent = !!createdAt && createdAt >= weekAgo;

      if (product.activeStatus) {
        active++;
        if (isRecent) activeDelta++;
      } else {
        inactive++;
        if (isRecent) inactiveDelta++;
      }

      if (!isBranchUser) {
        const inventoryCount = Number(product.totalInventory) || 0;
        if (inventoryCount < this.LOW_STOCK_THRESHOLD) {
          lowStock++;
          if (isRecent) lowStockDelta++;
        }
      }

      if (isRecent) totalDelta++;
    }

    this.inventorySummary = {
      total: { count: total, delta: totalDelta },
      active: { count: active, delta: activeDelta },
      inactive: { count: inactive, delta: inactiveDelta },
      lowStock: { count: lowStock, delta: lowStockDelta }
    };
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }

  // Filter methods for summary cards
  applyFilter() {
    switch (this.selectedFilter) {
      case 'active':
        this.products = this.allProducts.filter(p => p.activeStatus === true);
        break;
      case 'inactive':
        this.products = this.allProducts.filter(p => p.activeStatus === false || !p.activeStatus);
        break;
      case 'lowStock':
        this.products = this.allProducts.filter(p => {
          const inventory = Number(p.totalInventory) || 0;
          return inventory < this.LOW_STOCK_THRESHOLD;
        });
        break;
      case 'all':
      default:
        this.products = [...this.allProducts];
        break;
    }
  }

  onFilterClick(filter: 'all' | 'active' | 'inactive' | 'lowStock') {
    this.selectedFilter = filter;
    this.applyFilter();
  }

  isFilterActive(filter: 'all' | 'active' | 'inactive' | 'lowStock'): boolean {
    return this.selectedFilter === filter;
  }

  // --------------------
  // CSV Bulk Upload
  // --------------------
  triggerBulkUpload() {
    this.fileInput?.nativeElement?.click();
  }

  async handleBulkFile(evt: Event) {
    const input = evt.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      let rows = this.parseCSV(text);
      if (!rows.length) {
        alert('Empty CSV.');
        input.value = '';
        return;
      }

      // Calculate and generate SKUs in the preview rows
      for (const row of rows) {
        const category = (row['category'] || '').trim();
        const id = (row['id'] || '').trim();
        const existingSku = (row['sku'] || '').trim();
        
        // Clean up preview row
        delete row['discount']; 
        delete row['selectedSizes'];
        
        // SKU generation logic:
        // - If user has manually entered a SKU, keep it
        // - If it's a new product (no ID) with category and no manual SKU, mark for generation
        // - If it's an update (has ID) but the SKU is missing, leave it blank for merge:true
        if (!id && category && !existingSku) {
          row['sku'] = '_GENERATE_SKU_'; // 👈 Placeholder for atomic generation
        } else if (id && category && !existingSku) {
           // If it's an update (has ID) but the SKU is missing, leave it blank for merge:true
           row['sku'] = '';
        } else if (existingSku && existingSku !== '_GENERATE_SKU_') {
          // User has manually entered a SKU, keep it as is
          row['sku'] = existingSku;
        }
      }
      
      this.csvPreview = rows;
      this.csvHeaders = Object.keys(rows[0] || {}).filter(h => 
          h.toLowerCase() !== 'discount' && h.toLowerCase() !== 'selectedsizes'
      );
      this.showCsvModal = true;
    } catch (e) {
      console.error('CSV parse failed', e);
      alert('CSV parse failed — see console.');
    } finally {
      input.value = '';
    }
  }
  
  /**
   * 💡 NEW: Handles category changes in the CSV preview modal.
   * If a category is updated for a new product, the SKU must be re-marked for generation.
   * Only updates if user hasn't manually entered a SKU.
   * @param index The index of the row being edited.
   */
  async onCategoryChangeInPreview(index: number) {
    const row = this.csvPreview[index];
    const category = (row['category'] || '').trim();
    const id = (row['id'] || '').trim();
    const currentSku = (row['sku'] || '').trim();

    // Only update SKU placeholder for NEW products if user hasn't manually entered a SKU
    // If user has manually entered a SKU (not empty and not the placeholder), don't override it
    const hasManualSku = currentSku && currentSku !== '_GENERATE_SKU_' && currentSku.length > 0;
    
    if (!hasManualSku) {
      if (!id && category) {
          // Mark for atomic generation
          row['sku'] = '_GENERATE_SKU_'; 
      } else if (!id && !category) {
          // If the category is cleared, clear the SKU preview for a new product
          row['sku'] = '';
      }
    }
  }

  // Add a blank row to the preview
  addRowToPreview() {
    if (!this.csvHeaders.length) {
      this.csvHeaders = [
        'name', 'sku', 'category', 'description', 'price', 
        'costPerItem', 'sizeInventory', 'tags', 'activeStatus'
      ];
    }
    
    const newRow: Record<string, string> = {};
    this.csvHeaders.forEach(h => {
        if (h === 'activeStatus') newRow[h] = 'true';
        else if (h === 'trackInventory') newRow[h] = 'true';
        else if (h === 'price') newRow[h] = '0';
        else newRow[h] = '';
    });
    
    // Automatically mark new rows for SKU generation if they have a category (or will have one)
    if (newRow['category']) {
         newRow['sku'] = '_GENERATE_SKU_';
    } else {
         // Default to an empty sku until a category is chosen
         newRow['sku'] = '';
    }

    this.csvPreview.push(newRow);
  }
  
  /**
   * Removes a row from the csvPreview array by index.
   * @param index The index of the row to delete.
   */
  deleteRowFromPreview(index: number) {
    if (index >= 0 && index < this.csvPreview.length) {
      this.csvPreview.splice(index, 1);
    }
  }

  hasValidationErrors(): boolean {
    return this.csvPreview.some((row) => {
      // Basic checks for required fields
      if (!row['name'] || !row['category'] || !row['price']) return true;
      
      // Check if a new product needs SKU generation or has manual SKU
      const id = (row['id'] || '').trim();
      const sku = (row['sku'] || '').trim();
      const category = (row['category'] || '').trim();
      
      // For new products: must have either manual SKU or generation placeholder if category exists
      if (!id && category) {
        // Must have either manual SKU or generation placeholder
        if (!sku || (sku !== '_GENERATE_SKU_' && sku.length === 0)) return true;
      } else if (!id && !category) {
        // If no category, SKU should be empty or manually entered
        // Allow manual SKU even without category
        // No validation error here
      }

      const price = Number(row['price']);
      const cost = Number(row['costPerItem']);
      
      // Price check
      if (isNaN(price) || price < 0) return true;
      
      // Cost check
      if (row['costPerItem'] && (isNaN(cost) || cost < 0)) return true;
      
      // SizeInventory format check
      if (row['sizeInventory']) {
          const sizeInvString = row['sizeInventory'];
          const parts = sizeInvString.split(',');
          for (const part of parts) {
              const [label, inv] = part.split(':').map(s => s.trim());
              if (!label || isNaN(Number(inv)) || Number(inv) < 0) return true;
          }
      }
      
      return false;
    });
  }

  isCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = (row[header] || '').trim();
    const price = Number(row['price']);
    const cost = Number(row['costPerItem']);
    const id = (row['id'] || '').trim();
    const category = (row['category'] || '').trim();

    if (['name', 'category'].includes(header)) {
      return !value;
    }
    
    // Check for SKU: allow manual entry or generation placeholder
    if (header === 'sku' && !id) {
        // For new products with category: must have either manual SKU or generation placeholder
        if (category && !value) return true; // Needs either manual SKU or '_GENERATE_SKU_'
        // If no category, allow manual SKU or empty (no validation error)
    }

    if (header === 'price') {
      return !value || isNaN(price) || price < 0;
    }
    if (header === 'costPerItem' && value) {
      return isNaN(cost) || cost < 0;
    }
    // validation for sizeInventory
    if (header === 'sizeInventory' && value) {
        const parts = value.split(',');
        for (const part of parts) {
            const [label, inv] = part.split(':').map(s => s.trim());
            if (!label || isNaN(Number(inv)) || Number(inv) < 0) return true;
        }
    }
    return false;
  }

  async confirmBulkUpload() {
    if (!this.csvPreview.length) return;
    if (this.hasValidationErrors()) {
      alert('Please fix validation errors before importing.');
      return;
    }

    const normalized = this.csvPreview.map((r) => this.normalizeCSVRow(r));
    const newCategories: Set<string> = new Set();
    
    // Store categories that need new SKUs, and the rows that belong to them
    const newSkuRequests: Record<string, number[]> = {}; // category -> row index array
    const categoryPrefixes: Record<string, string> = {}; // category -> prefix string
    const generatedSkus: Record<number, string> = {}; // row index -> generated SKU

    try {
      this.importing = true;
      this.progress = 0;
      
      // PRE-STEP: Identify new categories and rows needing new SKUs
      normalized.forEach((row, index) => {
          const category = row.category?.trim();
          const id = row.id?.trim();
          const sku = (row.sku || '').trim();
          
          if (category && !this.allCategories.includes(category)) {
              newCategories.add(category);
          }
          
          // Check for new products marked for SKU generation
          // Only generate SKU if it's the placeholder, not if user manually entered one
          if (!id && category && sku === '_GENERATE_SKU_') {
              if (!newSkuRequests[category]) {
                  newSkuRequests[category] = [];
                  categoryPrefixes[category] = (this.storeId.substring(0, 3) + category.substring(0, 3)).toUpperCase();
              }
              newSkuRequests[category].push(index);
          }
      });
      
      // 1. ATOMICALLY Create new categories AND Generate/Reserve all required SKUs
      // This is the CRITICAL change to ensure uniqueness and sequencing.
      if (newCategories.size > 0 || Object.keys(newSkuRequests).length > 0) {
          await runTransaction(this.db, async (transaction) => {
              // A. Handle New Categories
              for (const category of Array.from(newCategories)) {
                  const catRef = doc(this.db, `stores/${this.storeId}/category/${category}`);
                  const catSnap = await transaction.get(catRef);

                  if (!catSnap.exists()) {
                      // Create the new category document
                      transaction.set(catRef, { name: category, createdAt: Timestamp.now() });
                      
                      // Also initialize the SKU counter for this new category
                      const prefix = categoryPrefixes[category] || (this.storeId.substring(0, 3) + category.substring(0, 3)).toUpperCase();
                      const counterRef = doc(this.db, `stores/${this.storeId}/counters/sku_${prefix}`);
                      // Initialize counter with last: 0
                      transaction.set(counterRef, { last: 0 }, { merge: true });
                  }
              }
              
              // B. Generate and Reserve SKUs for new products
              for (const category in newSkuRequests) {
                  const indices = newSkuRequests[category];
                  const prefix = categoryPrefixes[category];
                  const counterRef = doc(this.db, `stores/${this.storeId}/counters/sku_${prefix}`);
                  const counterSnap = await transaction.get(counterRef);
                  
                  let lastUsedNumber = counterSnap.exists() ? counterSnap.data()?.['last'] || 0 : 0;
                  
                  // Generate SKUs sequentially and reserve the counter value
                  for (const index of indices) {
                      lastUsedNumber++;
                      const newSku = `${prefix}-${String(lastUsedNumber).padStart(4, '0')}`;
                      generatedSkus[index] = newSku; // Store the generated SKU
                  }
                  
                  // Write the new, reserved counter value back in the same transaction
                  // Use set/merge in case the counter didn't exist previously.
                  transaction.set(counterRef, { last: lastUsedNumber }, { merge: true });
              }
          });
          
          // Update local list after transaction succeeds
          this.allCategories.push(...Array.from(newCategories));
          this.allCategories = Array.from(new Set(this.allCategories));
      }

      // 2. Commit all products in batches
      const total = normalized.length;
      let done = 0;
      const colRef = collection(this.db, 'stores', this.storeId, 'products');
      let batch = writeBatch(this.db);
      let ops = 0;

      for (let i = 0; i < normalized.length; i++) {
        const row = normalized[i];
        const rawPreview = this.csvPreview[i] || {};
        // --- Apply Generated SKU (only if it was marked for generation) ---
        const originalSku = (rawPreview['sku'] || '').trim();
        
        // Only use generated SKU if it was marked for generation (placeholder)
        // If user manually entered a SKU, keep that instead
        if (generatedSkus[i] && originalSku === '_GENERATE_SKU_') {
            row.sku = generatedSkus[i]; // Use the guaranteed unique SKU
        } else if (originalSku && originalSku !== '_GENERATE_SKU_') {
            // User manually entered a SKU, use that
            row.sku = originalSku;
        }
        // -------------------------

        const id = (row.id && String(row.id).trim()) || undefined;
        const docRef = id
          ? doc(this.db, `stores/${this.storeId}/products/${id}`)
          : doc(colRef);

        const { id: _omit, discount: _omitDiscount, sizeInventory, colorVariantsJson: _omitColorVariantsJson, photos: photosRaw, ...rowData } = row; 
        const tagsLower = (row.tags || []).map((t: string) => t.toLowerCase());
        
        // 💡 FIX: Get selling price for variants
        const defaultPrice = rowData.price || 0; 

        // 💡 FIX: Pass the selling price to the size parser
        const parsedColorVariants =
          this.parseColorVariantsJson(row.colorVariantsJson, defaultPrice).length > 0
            ? this.parseColorVariantsJson(row.colorVariantsJson, defaultPrice)
            : this.parseColorVariantsFromEasyColumns(rawPreview, defaultPrice);
        const useColorVariants = parsedColorVariants.length > 0;
        const sizes = useColorVariants
          ? this.aggregateSizesFromColorVariantsForBulk(parsedColorVariants)
          : this.parseSizeInventory(sizeInventory, defaultPrice);
        
        const trackInventory = rowData.trackInventory ?? (sizes.length > 0);
        const totalInventory = useColorVariants
          ? totalInventoryFromColorVariants(parsedColorVariants as any)
          : sizes.reduce((sum, s) => sum + s.inventory, 0);
        
        // Ensure photos is always an array and properly formatted
        let photos: string[] = [];
        if (photosRaw) {
          if (Array.isArray(photosRaw)) {
            photos = photosRaw.filter((url: string) => url && String(url).trim().length > 0);
          } else {
            // If photos is a string, parse it (supports comma, semicolon, newline separators)
            const photosStr = String(photosRaw).trim();
            if (photosStr) {
              photos = photosStr
                .split(/[,;\n\r]+/)
                .map((url: string) => url.trim())
                .filter((url: string) => url.length > 0);
            }
          }
        }
        
        const basePayload: any = {
          ...rowData,
          description: rowData.description ?? '',
          tags: tagsLower,
          photos: photos, // Always set photos as array
          sizes, 
          useColorVariants,
          ...(useColorVariants ? { colorVariants: parsedColorVariants } : { colorVariants: [] }),
          trackInventory,
          totalInventory,
          setConfig: { enabled: false, setLabels: [], moqSets: 1, pricePerSet: null },
          slug: row.name ? slugify(row.name) : '',
          nameKeywords: row.name ? buildKeywords(row.name, tagsLower) : [],
          createdAt: row.createdAt
            ? Timestamp.fromDate(row.createdAt as any)
            : Timestamp.now()
        };
        
        const payload: any = {};
        for (const key in basePayload) {
            const value = basePayload[key];
            if (value !== undefined) {
                // For photos, always include even if empty array
                if (key === 'photos') {
                  payload[key] = Array.isArray(value) ? value : [];
                } else {
                  payload[key] = value;
                }
            }
        }
        
        if (payload['costPerItem'] === undefined || payload['costPerItem'] === null) {
            delete payload['costPerItem'];
        }

        batch.set(docRef, payload, { merge: true });
        ops++;
        done++;
        this.progress = Math.round((done / total) * 100);
        
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(this.db);
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
      
      // The counter update is already handled atomically in step 1.

      alert('✅ Bulk upload complete!');
      this.showCsvModal = false;
      this.csvPreview = [];
      this.csvHeaders = [];
      await this.loadProducts();
    } catch (e) {
      console.error('Bulk upload failed', e);
      alert('Bulk upload failed — see console.');
    } finally {
      this.importing = false;
      this.progress = 0;
    }
  }

  // Helper to parse the sizeInventory string (e.g., "S:10, M:20")
  private parseSizeInventory(sizeInventory?: string, defaultPrice: number = 0): { label: string; inventory: number; price: number; moq: number }[] {
      if (!sizeInventory) return [];
      
      return sizeInventory.split(',')
          .map(part => {
              const [label, inv] = part.split(':').map(s => s.trim());
              const inventory = Number(inv);
              
              if (label && !isNaN(inventory) && inventory >= 0) {
                  return {
                      label: label.toUpperCase(), 
                      inventory: Math.floor(inventory),
                      // 💡 FIX: Use the defaultPrice passed from the main row
                      price: defaultPrice, 
                      moq: 1, 
                  };
              }
              return null;
          })
          .filter((s): s is { label: string; inventory: number; price: number; moq: number } => s !== null);
  }

  private normalizeCSVRow(row: Record<string, string>): Partial<ProductRow> {
    const pick = (k: string) =>
      row[k] ?? row[k.toLowerCase()] ?? row[k.toUpperCase()];
    const toNumber = (v: any) => {
      const s = String(v ?? '').trim();
      if (s === '') return undefined;
      const n = Number(s);
      return isNaN(n) ? undefined : n;
    };
    const toBool = (v: any) => {
      const s = String(v ?? '').trim().toLowerCase();
      return ['1', 'true', 'yes', 'y'].includes(s)
        ? true
        : ['0', 'false', 'no', 'n'].includes(s)
        ? false
        : undefined;
    };
    const toArray = (v: any) => {
      if (!v) return [];
      const str = String(v).trim();
      if (!str) return [];
      // Split by comma, semicolon, or newline as separators
      // Support multiple formats: comma-separated, semicolon-separated, or newline-separated
      return str
        .split(/[,;\n\r]+/)
        .map((s) => s.trim())
        .filter((url) => {
          // Filter out empty strings
          return url && url.length > 0;
        });
    };

    const createdAtRaw = pick('createdAt');
    const createdAt = createdAtRaw ? new Date(createdAtRaw) : undefined;
    
    // Ensure moqSets is at least 1 if setConfig is mentioned
    const moqSets = toNumber(pick('moqSets'));

    const skuValue = (pick('sku') || '').trim();
    return {
      id: (pick('id') || '').trim() || undefined,
      name: (pick('name') || '').trim() || undefined,
      // Preserve '_GENERATE_SKU_' placeholder or use manual SKU
      sku: skuValue === '_GENERATE_SKU_' ? '_GENERATE_SKU_' : (skuValue || undefined),
      category: (pick('category') || '').trim() || undefined,
      description: (pick('description') || '').trim() || undefined,
      fabric: (pick('fabric') || '').trim() || undefined,
      color: (pick('color') || '').trim() || undefined,
      fit: (pick('fit') || '').trim() || undefined,
      pattern: (pick('pattern') || '').trim() || undefined,
      neckline: (pick('neckline') || '').trim() || undefined,
      sleeveType: (pick('sleeveType') || '').trim() || undefined,
      price: toNumber(pick('price')),
      costPerItem: toNumber(pick('costPerItem')),
      sizeInventory: (pick('sizeInventory') || '').trim() || undefined,
      tags: toArray(pick('tags')),
      trackInventory: toBool(pick('trackInventory')),
      totalInventory: toNumber(pick('totalInventory')),
      activeStatus: toBool(pick('activeStatus')),
      // Handle photos from multiple possible field names
      photos: toArray(pick('photos') || pick('image') || pick('imageUrl') || pick('imageUrls')),
      colorVariantsJson: (pick('colorVariantsJson') || '').trim() || undefined,
      createdAt:
        createdAt && !isNaN(createdAt.getTime()) ? createdAt : undefined,
      // NOTE: We don't fully parse setConfig here, we only ensure moqSets > 0 if present.
      // Full setConfig logic should be handled by the admin interface if needed, or derived on read.
      // This helps prevent accidental overrides.
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length);
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) =>
      h.replace(/^\uFEFF/, '').trim()
    );
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
          const lowerH = h.toLowerCase();
          if (lowerH !== 'discount' && lowerH !== 'selectedsizes') {
              // For photos/image fields, preserve the value as-is (comma-separated)
              if (lowerH === 'photos' || lowerH === 'image' || lowerH === 'imageurl' || lowerH === 'imageurls') {
                  row[h] = (cells[idx] ?? '').trim();
              } else {
                  row[h] = (cells[idx] ?? '').trim();
              }
          } else if (lowerH === 'selectedsizes') {
              if (cells[idx]) {
                  const sizes = (cells[idx] ?? '').split(',').map(s => s.trim()).filter(Boolean);
                  if (sizes.length) {
                      if (!row['sizeInventory']) {
                         row['sizeInventory'] = sizes.map(s => `${s}:0`).join(',');
                      }
                  }
              }
          }
      });
      rows.push(row);
    }
    return rows;
  }

  private splitCSVLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  downloadTemplate() {
    const headers = [
      'id',
      'name',
      'sku',
      'category',
      'description',
      'fabric',
      'color',
      'fit',
      'pattern',
      'neckline',
      'sleeveType',
      'price',
      'costPerItem',
      'sizeInventory', // Combined size and inventory
      'tags',
      'trackInventory',
      'totalInventory',
      'activeStatus',
      'photos',
      'createdAt'
    ];

    const sample = [
      '',
      'Example Red Silk Kurta',
      '', // SKU is left blank for new product generation
      'Kurta',
      'This is a sample product description',
      'Silk',
      'Red',
      'Regular',
      'Floral',
      'V-Neck',
      'Full Sleeves',
      '1999',
      '500',
      'S:10,M:20,L:30', // Sample format
      'Festive,New Arrival',
      'true',
      '60',
      'true',
      'https://example.com/img1.jpg,https://example.com/img2.jpg',
      new Date().toISOString()
    ];

    const csv =
      [headers.join(','), sample.map((v) => this.escapeCSV(String(v))).join(',')].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  downloadColorVariationTemplate() {
    const headers = [
      'id',
      'name',
      'sku',
      'category',
      'description',
      'fabric',
      'fit',
      'pattern',
      'neckline',
      'sleeveType',
      'price',
      'costPerItem',
      'tags',
      'activeStatus',
      'photos',
      'variant1Color',
      'variant1SizeInventory',
      'variant1Photos',
      'variant2Color',
      'variant2SizeInventory',
      'variant2Photos',
      'variant3Color',
      'variant3SizeInventory',
      'variant3Photos',
      'colorVariantsJson',
      'createdAt'
    ];

    const sample = [
      '',
      'Example Multi Color Kurta',
      '',
      'Kurta',
      'This is a sample multi-color product',
      'Cotton',
      'Regular',
      'Printed',
      'Round Neck',
      'Half Sleeves',
      '1999',
      '700',
      'Festive,New Arrival',
      'true',
      'https://example.com/main-1.jpg,https://example.com/main-2.jpg',
      'Red',
      'S:10,M:15,L:8',
      'https://example.com/red-1.jpg,https://example.com/red-2.jpg',
      'Blue',
      'S:6,M:12',
      'https://example.com/blue-1.jpg',
      'Green',
      'M:5,L:7',
      'https://example.com/green-1.jpg',
      '',
      new Date().toISOString()
    ];

    const csv =
      [headers.join(','), sample.map((v) => this.escapeCSV(String(v))).join(',')].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products_color_variation_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private parseColorVariantsFromEasyColumns(
    rawRow: Record<string, string>,
    fallbackPrice: number
  ): Array<{
    id: string;
    color: string;
    photos: string[];
    sizes: Array<{ label: string; inventory: number; price: number; moq: number }>;
    setConfig: { enabled: boolean; setLabels: string[]; moqSets: number; pricePerSet: number | null; showFreeSizes: boolean };
  }> {
    const variants: Array<{
      id: string;
      color: string;
      photos: string[];
      sizes: Array<{ label: string; inventory: number; price: number; moq: number }>;
      setConfig: { enabled: boolean; setLabels: string[]; moqSets: number; pricePerSet: number | null; showFreeSizes: boolean };
    }> = [];

    const readList = (v: any) =>
      String(v || '')
        .split(/[,;\n\r]+/)
        .map((x) => x.trim())
        .filter(Boolean);

    for (let i = 1; i <= 6; i++) {
      const color = String(rawRow[`variant${i}Color`] || '').trim();
      const sizeInventory = String(rawRow[`variant${i}SizeInventory`] || '').trim();
      const photos = readList(rawRow[`variant${i}Photos`] || '');
      if (!color || !sizeInventory) continue;

      const sizes = this.parseSizeInventory(sizeInventory, fallbackPrice);
      if (!sizes.length) continue;

      variants.push({
        id: `cv-${i}-${color.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        color,
        photos,
        sizes,
        setConfig: {
          enabled: false,
          setLabels: [],
          moqSets: 1,
          pricePerSet: null,
          showFreeSizes: true
        }
      });
    }

    return variants;
  }

  private parseColorVariantsJson(
    raw: any,
    fallbackPrice: number
  ): Array<{
    id: string;
    color: string;
    photos: string[];
    sizes: Array<{ label: string; inventory: number; price: number; moq: number }>;
    setConfig: { enabled: boolean; setLabels: string[]; moqSets: number; pricePerSet: number | null; showFreeSizes: boolean };
  }> {
    if (!raw) return [];
    const txt = String(raw).trim();
    if (!txt) return [];

    try {
      const parsed = JSON.parse(txt);
      if (!Array.isArray(parsed)) return [];

      const variants = parsed
        .map((v: any, idx: number) => {
          const color = String(v?.color || '').trim();
          if (!color) return null;

          const photos = Array.isArray(v?.photos)
            ? v.photos.map((x: any) => String(x || '').trim()).filter(Boolean)
            : [];

          const sizes = Array.isArray(v?.sizes)
            ? v.sizes
                .map((s: any) => {
                  const label = String(s?.label || '').trim().toUpperCase();
                  const inventory = Math.max(0, Math.floor(Number(s?.inventory || 0)));
                  const price = Number(s?.price || fallbackPrice || 0);
                  const moq = Math.max(1, Math.floor(Number(s?.moq || 1)));
                  if (!label) return null;
                  return { label, inventory, price: Math.max(0, price), moq };
                })
                .filter(Boolean)
            : [];

          if (!sizes.length) return null;

          return {
            id: String(v?.id || `cv-${idx + 1}-${color.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
            color,
            photos,
            sizes,
            setConfig: {
              enabled: false,
              setLabels: [],
              moqSets: 1,
              pricePerSet: null,
              showFreeSizes: true
            }
          };
        })
        .filter(Boolean) as Array<{
          id: string;
          color: string;
          photos: string[];
          sizes: Array<{ label: string; inventory: number; price: number; moq: number }>;
          setConfig: { enabled: boolean; setLabels: string[]; moqSets: number; pricePerSet: number | null; showFreeSizes: boolean };
        }>;

      return variants;
    } catch (e) {
      console.warn('Invalid colorVariantsJson in CSV row, skipping variants parse:', e);
      return [];
    }
  }

  private aggregateSizesFromColorVariantsForBulk(
    variants: Array<{ sizes: Array<{ label: string; inventory: number; price: number; moq: number }> }>
  ): Array<{ label: string; inventory: number; price: number; moq: number }> {
    const sizeMap = new Map<string, { inventory: number; price: number; moq: number }>();
    for (const v of variants || []) {
      for (const s of v.sizes || []) {
        const label = String(s.label || '').trim().toUpperCase();
        if (!label) continue;
        const inv = Math.max(0, Number(s.inventory) || 0);
        const price = Math.max(0, Number(s.price) || 0);
        const moq = Math.max(1, Number(s.moq) || 1);
        const cur = sizeMap.get(label);
        if (!cur) {
          sizeMap.set(label, { inventory: inv, price, moq });
        } else {
          cur.inventory += inv;
          if (price > 0 && cur.price > 0) cur.price = Math.min(cur.price, price);
          else cur.price = cur.price || price;
          cur.moq = Math.min(cur.moq, moq);
        }
      }
    }
    return Array.from(sizeMap.entries()).map(([label, x]) => ({ label, ...x }));
  }

  private escapeCSV(val: string) {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }

  // ===== Image Upload Functions =====
  
  getImagePreviews(rowIndex: number, fieldName: string): string[] {
    const key = `${rowIndex}_${fieldName}`;
    return this.imagePreviews[key] || [];
  }

  isUploadingImages(rowIndex: number, fieldName: string): boolean {
    const key = `${rowIndex}_${fieldName}`;
    return this.uploadingImages[key] || false;
  }

  async handleImageUpload(event: any, rowIndex: number, fieldName: string): Promise<void> {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const key = `${rowIndex}_${fieldName}`;
    this.uploadingImages[key] = true;

    try {
      const uploadedUrls: string[] = [];
      
      // Upload each file
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const url = await this.uploadImageToStorage(file);
        uploadedUrls.push(url);
        
        // Update preview
        if (!this.imagePreviews[key]) {
          this.imagePreviews[key] = [];
        }
        this.imagePreviews[key].push(url);
      }

      // Update the CSV preview field with uploaded URLs
      const currentValue = this.csvPreview[rowIndex][fieldName] || '';
      const existingUrls = currentValue ? currentValue.split(/[,;\n\r]+/).map((u: string) => u.trim()).filter((u: string) => u) : [];
      const allUrls = [...existingUrls, ...uploadedUrls];
      this.csvPreview[rowIndex][fieldName] = allUrls.join(', ');

    } catch (error: any) {
      console.error('Error uploading images:', error);
      alert('Failed to upload images: ' + (error.message || 'Unknown error'));
    } finally {
      this.uploadingImages[key] = false;
      // Reset file input
      event.target.value = '';
    }
  }

  removeImagePreview(rowIndex: number, fieldName: string, urlToRemove: string): void {
    const key = `${rowIndex}_${fieldName}`;
    if (this.imagePreviews[key]) {
      this.imagePreviews[key] = this.imagePreviews[key].filter(url => url !== urlToRemove);
    }

    // Also remove from CSV preview field
    const currentValue = this.csvPreview[rowIndex][fieldName] || '';
    const urls = currentValue.split(/[,;\n\r]+/).map((u: string) => u.trim()).filter((u: string) => u && u !== urlToRemove);
    this.csvPreview[rowIndex][fieldName] = urls.join(', ');
  }

  triggerFileInput(rowIndex: number, fieldName: string): void {
    const inputId = `fileInput_${rowIndex}_${fieldName}`;
    const input = document.getElementById(inputId) as HTMLInputElement;
    if (input) {
      input.click();
    }
  }

  private async uploadImageToStorage(file: File): Promise<string> {
    // Compress image
    const compressedBlob = await this.compressImage(file, 1200, 0.8);
    
    // Generate file path
    const filePath = `stores/${this.storeId}/products/bulk-upload/${uuidv4()}.webp`;
    const storageRef = ref(this.storage, filePath);
    
    // Upload
    const snapshot = await uploadBytes(storageRef, compressedBlob);
    
    // Get download URL
    return await getDownloadURL(snapshot.ref);
  }

  private compressImage(file: File, maxWidth: number, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          if (width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
          }

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not get canvas context'));
            return;
          }

          ctx.drawImage(img, 0, 0, width, height);
          
          canvas.toBlob(
            (blob) => {
              if (blob) {
                resolve(blob);
              } else {
                reject(new Error('Failed to compress image'));
              }
            },
            'image/webp',
            quality
          );
        };
        img.onerror = () => reject(new Error('Failed to load image'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  async onBulkSetActive(event: { rows: any[]; active: boolean }) {
    if (!event || !event.rows?.length) return;
    const { rows, active } = event;

    let success = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const ref = doc(this.db, `stores/${this.storeId}/products/${row.id}`);
        await updateDoc(ref, { activeStatus: active });
        success++;
        const found = this.products.find(p => p.id === row.id);
        if (found) found.activeStatus = active;
      } catch (err) {
        console.error('Failed to update status:', row.id, err);
        failed++;
      }
    }

    alert(`✅ Updated ${success} products ${active ? 'Active' : 'Inactive'}${failed ? `, ${failed} failed` : ''}`);
  }
   cancelBulkUpload() {
    this.csvPreview = [];
    this.csvHeaders = [];
    this.imagePreviews = {};
    this.uploadingImages = {};
    this.showCsvModal = false;
  }

  // ===== Bulk Price Update Functions =====
  
  onSelectionChange(selectedRows: any[]) {
    this.selectedProducts = selectedRows as ProductRow[];
  }

  openStockTransferModal(): void {
    if ((this.userRole || '') !== 'store-admin') return;
    if (this.selectedProducts.length === 0) {
      alert('Please select at least 1 product to transfer stock.');
      return;
    }
    this.transferProducts = [...this.selectedProducts];
    this.transferQtyBySize = {};

    // Compute intersection of branch locations across selected products
    const locArrays: string[][] = this.transferProducts.map(p =>
      Array.isArray(p.businessLocationIds) ? (p.businessLocationIds as string[]) : []
    );
    let commonIds = new Set<string>(locArrays[0] || []);
    for (let i = 1; i < locArrays.length; i++) {
      const current = new Set(locArrays[i] || []);
      commonIds = new Set(Array.from(commonIds).filter(id => current.has(id)));
    }
    if (commonIds.size === 0) {
      alert('Selected products do not share a common branch location. Please select products that all have the same target branch.');
      this.transferProducts = [];
      return;
    }

    // Default target = first common branch id
    const [firstCommon] = Array.from(commonIds);
    this.transferTargetLocationId = firstCommon || null;

    // Initialise qty map: plain size labels, or `cv:variantId:sizeLabel` for multi-color products
    for (const p of this.transferProducts) {
      const pid = p.id;
      this.transferQtyBySize[pid] = {};
      const anyP = p as any;
      if (anyP.useColorVariants && Array.isArray(anyP.colorVariants) && anyP.colorVariants.length) {
        for (const v of anyP.colorVariants) {
          const vid = String(v?.id || '').trim();
          if (!vid) continue;
          for (const s of v.sizes || []) {
            const label = (s.label || '').toString();
            if (!label) continue;
            this.transferQtyBySize[pid][variantStockKey(vid, label)] = 0;
          }
        }
      } else {
        const sizes = Array.isArray(p.sizes) ? p.sizes : [];
        for (const s of sizes) {
          const label = (s.label || '').toString();
          if (!label) continue;
          this.transferQtyBySize[pid][label] = 0;
        }
      }
    }

    this.showStockTransferModal = true;
  }

  closeStockTransferModal(): void {
    this.showStockTransferModal = false;
    this.transferProducts = [];
    this.transferTargetLocationId = null;
    this.transferQtyBySize = {};
    this.transferringStock = false;
  }

  getTransferTargetOptions(): { id: string; name: string }[] {
    if (!this.transferProducts || this.transferProducts.length === 0) return [];
    const locArrays: string[][] = this.transferProducts.map(p =>
      Array.isArray(p.businessLocationIds) ? (p.businessLocationIds as string[]) : []
    );
    if (locArrays.length === 0) return [];
    let commonIds = new Set<string>(locArrays[0] || []);
    for (let i = 1; i < locArrays.length; i++) {
      const current = new Set(locArrays[i] || []);
      commonIds = new Set(Array.from(commonIds).filter(id => current.has(id)));
    }
    return Array.from(commonIds).map(id => ({ id, name: this.locationIdToName[id] || id }));
  }

  async confirmStockTransfer(): Promise<void> {
    if (!this.transferProducts || this.transferProducts.length === 0) return;
    if (!this.transferTargetLocationId) {
      alert('Select a target location.');
      return;
    }
    const targetLocId = this.transferTargetLocationId;
    const qtyBySize = { ...this.transferQtyBySize };
    const anyQty = Object.values(qtyBySize).some(map =>
      map && Object.values(map).some(v => Number(v) > 0)
    );
    if (!anyQty) {
      alert('Enter quantity to transfer (size-wise).');
      return;
    }

    // Step 1: open delivery note form before actually transferring stock
    this.pendingTransferQtyBySize = qtyBySize;
    this.pendingTransferProducts = [...this.transferProducts];
    this.pendingTargetLocationId = targetLocId;
    this.prepareDeliveryForm();
    this.showDeliveryNoteModal = true;
  }

  private prepareDeliveryForm(): void {
    const now = new Date();
    const datePart = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('');
    const timePart = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
    const autoNo = `DN-${datePart}-${timePart}`;

    this.deliveryForm.deliveryNoteNo = autoNo;
    this.deliveryForm.dispatchDocNo = autoNo;
    // Keep other fields as user-editable and blank by default
  }

  cancelDeliveryNote(): void {
    this.showDeliveryNoteModal = false;
    this.pendingTransferQtyBySize = {};
    this.pendingTargetLocationId = null;
    this.pendingTransferProducts = [];
  }

  /** Helper getter/setter for nested qty binding in template */
  setTransferQty(productId: string, sizeLabel: string, value: any): void {
    const q = Math.max(0, Number(value) || 0);
    if (!this.transferQtyBySize[productId]) {
      this.transferQtyBySize[productId] = {};
    }
    this.transferQtyBySize[productId][sizeLabel] = q;
  }

  /** Template: branch stock key for color × size (matches `locationStock`). */
  variantTransferKey(variantId: string, sizeLabel: string): string {
    return variantStockKey(String(variantId || '').trim(), String(sizeLabel || '').trim());
  }

  /** Internal: parse `cv:variantId:sizeLabel` from transfer qty maps. */
  private parseCvStockKey(key: string): { variantId: string; sizeLabel: string } | null {
    const m = String(key).match(/^cv:([^:]+):(.+)$/);
    if (!m) return null;
    return { variantId: m[1], sizeLabel: m[2] };
  }

  async submitDeliveryNoteAndTransfer(): Promise<void> {
    if (!this.pendingTransferProducts || this.pendingTransferProducts.length === 0 || !this.pendingTargetLocationId) {
      alert('Something went wrong. Please reopen stock transfer.');
      return;
    }

    const targetLocId = this.pendingTargetLocationId;
    const qtyBySize = { ...this.pendingTransferQtyBySize };
    const anyQty = Object.values(qtyBySize).some(map =>
      map && Object.values(map).some(v => Number(v) > 0)
    );
    if (!anyQty) {
      alert('Enter quantity to transfer (size-wise).');
      return;
    }

    this.transferringStock = true;
    try {
      // === 1) Apply stock transfer for each selected product (per-product transaction) ===
      for (const p of this.pendingTransferProducts) {
        const productId = p.id;
        const perProductQty = qtyBySize[productId] || {};
        const hasQty = perProductQty && Object.values(perProductQty).some(v => Number(v) > 0);
        if (!hasQty) continue;

        const ref = doc(this.db, 'stores', this.storeId, 'products', productId);
        await runTransaction(this.db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error('Product not found.');
          const data: any = snap.data();

          const locationStock: Record<string, Record<string, number>> =
            data.locationStock && typeof data.locationStock === 'object' ? { ...data.locationStock } : {};
          const targetStock = { ...(locationStock[targetLocId] || {}) };

          if (data.useColorVariants && Array.isArray(data.colorVariants) && data.colorVariants.length) {
            const colorVariants = data.colorVariants.map((v: any) => ({
              ...v,
              sizes: (v.sizes || []).map((s: any) => ({ ...s }))
            }));

            for (const [key, rawQty] of Object.entries(perProductQty)) {
              const sendQty = Math.max(0, Number(rawQty) || 0);
              if (sendQty <= 0) continue;
              const parsed = this.parseCvStockKey(String(key));
              if (!parsed) continue;
              const { variantId, sizeLabel } = parsed;
              const vIdx = colorVariants.findIndex((v: any) => String(v.id) === String(variantId));
              if (vIdx < 0) {
                throw new Error(`Unknown color variant for product "${p.name || p.sku || p.id}".`);
              }
              const sizes = colorVariants[vIdx].sizes || [];
              const sIdx = sizes.findIndex((s: any) => String(s.label) === String(sizeLabel));
              if (sIdx < 0) {
                throw new Error(`Unknown size "${sizeLabel}" for product "${p.name || p.sku || p.id}".`);
              }
              const currentMain = Math.max(0, Number(sizes[sIdx].inventory || 0) || 0);
              if (sendQty > currentMain) {
                throw new Error(
                  `Not enough stock in Main for "${p.name || p.sku || p.id}", ` +
                    `${colorVariants[vIdx].color || 'variant'} / ${sizeLabel}. Available: ${currentMain}, requested: ${sendQty}`
                );
              }
              sizes[sIdx].inventory = currentMain - sendQty;
              const sk = variantStockKey(variantId, sizeLabel);
              const existing = Math.max(0, Number(targetStock[sk] || 0) || 0);
              targetStock[sk] = existing + sendQty;
            }

            const totalInventory = totalInventoryFromColorVariants(colorVariants);
            const sizesAgg = aggregateSizesFromColorVariants(colorVariants);
            locationStock[targetLocId] = targetStock;
            tx.update(ref, { colorVariants, sizes: sizesAgg, totalInventory, locationStock });
            return;
          }

          const sizes: any[] = Array.isArray(data.sizes) ? data.sizes.map((s: any) => ({ ...s })) : [];
          if (sizes.length === 0) throw new Error('No sizes found on this product.');

          for (const s of sizes) {
            const label = (s.label || '').toString();
            const sendQty = Math.max(0, Number(perProductQty[label] || 0) || 0);
            if (sendQty <= 0) continue;
            const currentMain = Math.max(0, Number(s.inventory || 0) || 0);
            if (sendQty > currentMain) {
              throw new Error(`Not enough stock in Main for product "${p.name || p.sku || p.id}", size "${label}". Available: ${currentMain}, requested: ${sendQty}`);
            }
            s.inventory = currentMain - sendQty;
            const existing = Math.max(0, Number(targetStock[label] || 0) || 0);
            targetStock[label] = existing + sendQty;
          }

          const totalInventory = sizes.reduce((sum, s) => sum + (Math.max(0, Number(s.inventory || 0) || 0)), 0);
          locationStock[targetLocId] = targetStock;
          tx.update(ref, { sizes, totalInventory, locationStock });
        });
      }

      // Ledger for stock chain report (Transfer In / Out by division–department)
      const transferLedgerItems: Array<{
        productId: string;
        productName: string;
        sizeLabel: string;
        quantity: number;
        unitCost: number;
        lineValue: number;
      }> = [];
      for (const p of this.pendingTransferProducts) {
        const perProductQty = qtyBySize[p.id] || {};
        const cost =
          Number((p as any).costPerItem ?? (p as any).cost ?? 0) || 0;
        for (const [mapKey, rawQty] of Object.entries(perProductQty)) {
          const q = Math.max(0, Number(rawQty) || 0);
          if (q <= 0) continue;
          const lineValue = Math.round(q * cost * 100) / 100;
          const parsed = this.parseCvStockKey(mapKey);
          let displaySize = mapKey;
          if (parsed && Array.isArray((p as any).colorVariants)) {
            const v = (p as any).colorVariants.find((x: any) => String(x.id) === parsed.variantId);
            const c = (v?.color || '').trim();
            displaySize = c ? `${c} / ${parsed.sizeLabel}` : parsed.sizeLabel;
          }
          transferLedgerItems.push({
            productId: p.id,
            productName: String((p as any).name || ''),
            sizeLabel: displaySize,
            quantity: q,
            unitCost: cost,
            lineValue
          });
        }
      }
      if (transferLedgerItems.length > 0) {
        const ledgerRef = doc(collection(this.db, 'stores', this.storeId, 'stockTransfers'));
        await setDoc(ledgerRef, {
          createdAt: Timestamp.now(),
          fromLocationId: 'primary',
          toLocationId: targetLocId,
          toLocationName: this.locationIdToName[targetLocId] || targetLocId,
          items: transferLedgerItems,
          deliveryNoteNo: this.deliveryForm.deliveryNoteNo || '',
          source: 'product-stock-transfer'
        });
      }

      // === 2) Build combined delivery note (no DB persistence) ===
      const items: StockTransferDeliveryNoteItem[] = [];
      let totalQty = 0;
      let subTotal = 0;
      const hsnDefault = '62114210';

      for (const p of this.pendingTransferProducts) {
        const perProductQty = qtyBySize[p.id] || {};
        const hasQty = perProductQty && Object.values(perProductQty).some(v => Number(v) > 0);
        if (!hasQty) continue;

        const productName = p.name || '';
        const sizePriceMap: Record<string, number> = {};
        const sizesArr: any[] = Array.isArray(p.sizes) ? (p as any).sizes : [];
        const fallbackPrice = Number((p as any)?.price || 0) || 0;
        for (const s of sizesArr) {
          const label = (s.label || '').toString();
          const rate = Number(s.price || fallbackPrice || 0) || 0;
          if (label) sizePriceMap[label] = rate;
        }

        for (const [mapKey, qty] of Object.entries(perProductQty)) {
          const q = Math.max(0, Number(qty) || 0);
          if (q <= 0) continue;
          const parsed = this.parseCvStockKey(mapKey);
          let rate = sizePriceMap[mapKey] ?? fallbackPrice;
          let desc = productName;
          let sizeCol = mapKey;
          if (parsed && Array.isArray((p as any).colorVariants)) {
            const v = (p as any).colorVariants.find((x: any) => String(x.id) === parsed.variantId);
            const sz = v?.sizes?.find((s: any) => String(s.label) === parsed.sizeLabel);
            rate = Number(sz?.price || v?.price || fallbackPrice) || fallbackPrice;
            const color = (v?.color || '').trim();
            desc = color ? `${productName} (${color})` : productName;
            sizeCol = parsed.sizeLabel;
          }
          const amount = Math.round(q * rate * 100) / 100;
          totalQty += q;
          subTotal += amount;
          items.push({
            description: desc,
            hsn: hsnDefault,
            size: sizeCol,
            quantity: q,
            rate,
            unit: 'Pcs',
            discountPercent: 0,
            amount
          });
        }
      }

      const fromName = this.storeProfile?.brandName || this.storeDoc?.name || 'Main Store';
      const storeAddress = (this.storeProfile?.address || this.storeDoc?.address || '') as string;
      const storeGstin = (this.storeProfile?.gstin || this.storeProfile?.gstNo || '') as string;
      const storeContactParts: string[] = [];
      if (this.storeProfile?.phone) storeContactParts.push(`Phone: ${this.storeProfile.phone}`);
      if (this.storeProfile?.email) storeContactParts.push(`Email: ${this.storeProfile.email}`);
      const storeContact = storeContactParts.join(' | ');

      const toName = this.locationIdToName[targetLocId] || targetLocId;
      const toAddress = this.locationIdToAddress[targetLocId] || '';
      const toStateName = this.locationIdToState[targetLocId] || '';
      const toCity = this.locationIdToCity[targetLocId] || '';
      const toPinCode = this.locationIdToPinCode[targetLocId] || '';
      const toPhone = this.locationIdToPhone[targetLocId] || '';
      const toEmail = this.locationIdToEmail[targetLocId] || '';
      const toGstin = this.locationIdToGstin[targetLocId] || '';

      const cgstPercent = 2.5;
      const sgstPercent = 2.5;
      const cgstAmount = Math.round(subTotal * (cgstPercent / 100) * 100) / 100;
      const sgstAmount = Math.round(subTotal * (sgstPercent / 100) * 100) / 100;
      const rawTotal = subTotal + cgstAmount + sgstAmount;
      const grandTotal = Math.round(rawTotal);
      const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;

      const payload: StockTransferDeliveryNoteData = {
        storeName: fromName,
        storeAddress,
        storeGstin,
        storeContact,
        storeStateName: (this.storeProfile?.state || this.storeDoc?.state || '') as string,
        storeStateCode: (this.storeProfile?.stateCode || '') as string,
        fromLocationName: fromName,
        fromAddress: storeAddress,
        toLocationName: toName,
        toAddress,
        toStateName,
        // If you later store specific state code per location, plug that here
        toStateCode: undefined,
        toCity,
        toPinCode,
        toPhone,
        toEmail,
        toGstin,
        placeOfSupply: toStateName || undefined,
        deliveryNoteNo: this.deliveryForm.deliveryNoteNo,
        eWayBillNo: this.deliveryForm.eWayBillNo || undefined,
        dispatchDocNo: this.deliveryForm.dispatchDocNo,
        referenceNo: this.deliveryForm.referenceNo || undefined,
        dispatchedThrough: this.deliveryForm.dispatchedThrough || undefined,
        destination: this.deliveryForm.destination || undefined,
        lrNo: this.deliveryForm.lrNo || undefined,
        vehicleNo: this.deliveryForm.vehicleNo || undefined,
        printedAt: new Date(),
        items,
        totalQty,
        subTotal,
        cgstPercent,
        sgstPercent,
        cgstAmount,
        sgstAmount,
        roundOff,
        grandTotal
      };

      await this.deliveryNoteService.downloadDeliveryNote(payload);

      this.closeStockTransferModal();
      this.cancelDeliveryNote();
      await this.loadLocationMap();
      await this.loadUserContext();
      await this.loadProducts();
      alert('Stock transferred and delivery note generated.');
    } catch (e: any) {
      console.error(e);
      alert(e?.message || 'Stock transfer failed.');
    } finally {
      this.transferringStock = false;
    }
  }

  getPriceMarkdownButton() {
    // Only show for Pro plan and permitted roles
    if (
      this.currentPlan !== 'pro' ||
      !['store-admin', 'inventory-manager', 'sales-person'].includes(this.userRole || '')
    ) {
      return undefined;
    }
    return {
      label: 'Price Markdown',
      icon: 'bi bi-tag',
      class: 'btn-warning',
      click: () => this.openPriceUpdateModal(),
      visible: () => true
    };
  }

  /** Custom row action: Download Labels (per size, per unit — like purchase). */
  get productCustomActions() {
    return [
      {
        label: 'Location & size-wise inventory',
        icon: 'bi bi-box-seam me-1',
        class: 'text-primary',
        click: (row: ProductRow) => this.openInventoryModal(row),
        visible: () => true
      },
      {
        label: 'Download Labels',
        icon: 'bi bi-tag-fill me-1',
        class: 'text-success',
        click: (row: ProductRow) => this.downloadLabelsForProduct(row),
        visible: () => ['store-admin', 'inventory-manager', 'sales-person'].includes(this.userRole || '')
      }
    ];
  }

  openInventoryModal(row: ProductRow): void {
    this.inventoryModalProduct = row;
    this.showInventoryModal = true;
    this.expandedLocationInModal = null;
  }

  closeInventoryModal(): void {
    this.showInventoryModal = false;
    this.inventoryModalProduct = null;
    this.expandedLocationInModal = null;
  }

  getInventoryTotalForLocation(row: ProductRow, locId: string): number {
    if (locId === 'main') return Number(row.totalInventory) || 0;
    const stock = row.locationStock?.[locId];
    if (!stock) return 0;
    return Object.values(stock).reduce((sum, v) => sum + (Number(v) || 0), 0);
  }

  getSizeWiseForLocation(row: ProductRow, locId: string): { label: string; inventory: number }[] {
    const sizes = Array.isArray(row.sizes) ? row.sizes : [];
    const isMain = locId === 'main';
    if (sizes.length === 0) return [];
    if (isMain) {
      return sizes.map(s => ({ label: s.label || '—', inventory: Number(s.inventory) || 0 }));
    }
    const stock = row.locationStock?.[locId] || {};
    return sizes.map(s => ({ label: s.label || '—', inventory: Number(stock[s.label || '']) || 0 }));
  }

  toggleLocationExpand(locId: string): void {
    this.expandedLocationInModal = this.expandedLocationInModal === locId ? null : locId;
  }

  /** Branch locations only (exclude main) for inventory modal list */
  getInventoryModalBranchLocationIds(): string[] {
    return this.inventoryModalProduct?.businessLocationIds || [];
  }

  private buildLabelItemsFromProduct(row: ProductRow): ProductLabelItem[] {
    const items: ProductLabelItem[] = [];
    const baseSku = (row.sku || row.id || '').toString().trim() || 'SKU';
    const sizes = Array.isArray(row.sizes) ? row.sizes : [];
    if (sizes.length === 0) {
      const total = Number(row.totalInventory) || 0;
      if (total > 0) {
        const skuFull = baseSku;
        const price = Number(row.price ?? 0) || 0;
        for (let i = 0; i < total; i++) {
          items.push({ sku: skuFull, textBottom: skuFull, price: price > 0 ? price : undefined });
        }
      }
      return items;
    }
    for (const s of sizes) {
      const label = (s.label || 'FS').trim();
      const inv = Math.max(0, Number(s.inventory) || 0);
      const sizePart = (label === 'FS' || label === 'Free Size' || label === '') ? '' : label;
      const skuFull = [baseSku, sizePart].filter(Boolean).join('-');
      for (let i = 0; i < inv; i++) {
        const sizePrice = Number(s.price ?? row.price ?? 0) || 0;
        items.push({ sku: skuFull, textBottom: skuFull, price: sizePrice > 0 ? sizePrice : undefined });
      }
    }
    return items;
  }

  async downloadLabelsForProduct(row: ProductRow): Promise<void> {
    const labelItems = this.buildLabelItemsFromProduct(row);
    if (labelItems.length === 0) {
      alert('No inventory/sizes for this product. Add sizes and inventory first.');
      return;
    }
    try {
      await this.downloadProductLabelsPDF(labelItems);
    } catch (e) {
      console.error(e);
      alert('Failed to generate labels. Try again.');
    }
  }

  private ensureLib(globalName: string, src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if ((window as any)[globalName]) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  private async downloadProductLabelsPDF(labelItems: ProductLabelItem[]): Promise<void> {
    await this.ensureLib('JsBarcode', 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
    await this.ensureLib('jspdf', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
    const { jsPDF } = (window as any).jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const label = { w: 38, h: 21, fBot: 7, barH: 12 };
    const page = { w: 210, h: 297, margin: 6, gap: 3 };
    const innerW = page.w - page.margin * 2;
    const cols = Math.max(1, Math.floor((innerW + page.gap) / (label.w + page.gap)));
    const xStart = page.margin;
    let x = xStart, y = page.margin;
    const canvas = document.createElement('canvas');
    const skuRowY = label.h - 5.5;
    const priceRowY = label.h - 2;
    const barcodeAreaHeight = skuRowY - 1;
    const barcodeDrawHeight = Math.min(label.barH, barcodeAreaHeight * 0.9);
    let col = 0;
    for (let i = 0; i < labelItems.length; i++) {
      if (y + label.h + page.margin > page.h) {
        doc.addPage();
        y = page.margin;
        x = xStart;
        col = 0;
      }
      const it = labelItems[i];
      doc.setDrawColor(225);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, y, label.w, label.h, 2, 2);
      try {
        const barcodeText = it.sku || 'N/A';
        (window as any).JsBarcode(canvas, barcodeText, {
          format: 'CODE128',
          displayValue: false,
          width: 1.3,
          height: barcodeDrawHeight,
          margin: 0,
          textMargin: 0
        });
        const data = canvas.toDataURL('image/png');
        const barcodeYCenter = y + (barcodeAreaHeight / 2);
        doc.addImage(data, 'PNG', x + 2, barcodeYCenter - barcodeDrawHeight / 2, label.w - 4, barcodeDrawHeight, undefined, 'FAST');
      } catch (err) {
        console.warn('Barcode fail', it.sku, err);
      }
      doc.setFontSize(label.fBot);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20);
      const skuTxt = it.sku || '';
      const skuTxtWidth = doc.getTextWidth(skuTxt);
      doc.text(skuTxt, x + (label.w / 2) - (skuTxtWidth / 2), y + skuRowY);

      const priceNum = typeof it.price === 'number' ? it.price : undefined;
      if (priceNum !== undefined && !Number.isNaN(priceNum) && priceNum > 0) {
        const priceTxt = `₹${priceNum.toFixed(2)}`;
        doc.setFontSize(label.fBot - 1);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(55);
        const priceTxtWidth = doc.getTextWidth(priceTxt);
        const priceXCenter = x + (label.w / 2) - (priceTxtWidth / 2);
        doc.text(priceTxt, priceXCenter, y + priceRowY);
      }
      col++;
      if (col >= cols) {
        col = 0;
        x = xStart;
        y += label.h + page.gap;
      } else {
        x += label.w + page.gap;
      }
    }
    const fname = `product_labels_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(fname);
  }

  // Helper methods for template
  toNumber(value: any): number {
    return Number(value) || 0;
  }

  roundPrice(value: number): number {
    return Math.round(value * 100) / 100;
  }

  calculateNewPrice(currentPrice: number, updateValue: number, updateType: 'increase' | 'decrease', updateMode: 'absolute' | 'percentage'): number {
    let newPrice: number;
    if (updateMode === 'percentage') {
      const percentageChange = updateValue / 100;
      if (updateType === 'increase') {
        newPrice = currentPrice * (1 + percentageChange);
      } else {
        newPrice = currentPrice * (1 - percentageChange);
      }
    } else {
      // Absolute change
      if (updateType === 'increase') {
        newPrice = currentPrice + updateValue;
      } else {
        newPrice = currentPrice - updateValue;
      }
    }
    return this.roundPrice(newPrice);
  }

  openPriceUpdateModal() {
    if (this.selectedProducts.length === 0) {
      alert('Please select at least one product');
      return;
    }
    this.priceUpdateType = 'increase';
    this.priceUpdateMode = 'absolute';
    this.priceUpdateValue = 0;
    this.showPriceUpdateModal = true;
  }

  closePriceUpdateModal() {
    this.showPriceUpdateModal = false;
    this.priceUpdateValue = 0;
  }

  async confirmPriceUpdate() {
    if (this.selectedProducts.length === 0) {
      alert('No products selected');
      return;
    }

    if (!this.priceUpdateValue || this.priceUpdateValue <= 0) {
      alert('Please enter a valid price value');
      return;
    }

    this.updatingPrices = true;
    let success = 0;
    let failed = 0;
    const errors: string[] = [];

    try {
      for (const product of this.selectedProducts) {
        try {
          // Get current product data to check compare price
          const productRef = doc(this.db, `stores/${this.storeId}/products/${product.id}`);
          const productSnap = await getDoc(productRef);
          
          if (!productSnap.exists()) {
            failed++;
            errors.push(`${product.name || product.id}: Product not found`);
            continue;
          }

          const productData = productSnap.data() as any;
          const currentPrice = Number(productData.price || 0);
          const comparePrice = Number(productData.discount || 0); // Compare price is stored in 'discount' field

          // Calculate new price
          let newPrice: number;
          if (this.priceUpdateMode === 'percentage') {
            const percentageChange = this.priceUpdateValue / 100;
            if (this.priceUpdateType === 'increase') {
              newPrice = currentPrice * (1 + percentageChange);
            } else {
              newPrice = currentPrice * (1 - percentageChange);
            }
          } else {
            // Absolute change
            if (this.priceUpdateType === 'increase') {
              newPrice = currentPrice + this.priceUpdateValue;
            } else {
              newPrice = currentPrice - this.priceUpdateValue;
            }
          }

          // Round to 2 decimal places
          newPrice = Math.round(newPrice * 100) / 100;

          // Validation: Selling price should NEVER exceed compare price
          if (comparePrice > 0 && newPrice > comparePrice) {
            failed++;
            errors.push(`${product.name || product.id}: New price (₹${newPrice}) exceeds compare price (₹${comparePrice})`);
            continue;
          }

          // Validation: Price should not be negative
          if (newPrice < 0) {
            failed++;
            errors.push(`${product.name || product.id}: Price cannot be negative`);
            continue;
          }

          // Update the product
          await updateDoc(productRef, { price: newPrice });
          success++;

          // Update local data
          const found = this.products.find(p => p.id === product.id);
          if (found) {
            (found as any).price = newPrice;
          }

        } catch (err: any) {
          console.error(`Failed to update price for product ${product.id}:`, err);
          failed++;
          errors.push(`${product.name || product.id}: ${err.message || 'Update failed'}`);
        }
      }

      // Show results
      let message = `✅ Updated ${success} product(s)`;
      if (failed > 0) {
        message += `\n❌ Failed: ${failed} product(s)`;
        if (errors.length > 0) {
          message += '\n\nErrors:\n' + errors.slice(0, 5).join('\n');
          if (errors.length > 5) {
            message += `\n... and ${errors.length - 5} more`;
          }
        }
      }
      alert(message);

      // Reload products to reflect changes
      if (success > 0) {
        await this.loadProducts();
      }

      // Close modal if all succeeded
      if (failed === 0) {
        this.closePriceUpdateModal();
      }

    } catch (err) {
      console.error('Bulk price update failed:', err);
      alert('Failed to update prices. Please check console for details.');
    } finally {
      this.updatingPrices = false;
    }
  }
}