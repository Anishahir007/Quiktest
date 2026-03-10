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
import { v4 as uuidv4 } from 'uuid';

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
  selectedSizes?: string[]; // Kept for display/filtering purposes
  sizes?: { label: string; inventory: number; price?: number }[];
  sizeInventory?: string;
  tags?: string[];
  trackInventory?: boolean;
  totalInventory?: number;
  activeStatus?: boolean;
  costPerItem?: number;
  setConfig?: any;
  slug?: string;
  nameKeywords?: string[];
  createdAt?: Date | null;
  rack?: string;
  row?: string;
  
  rowHighlightClass?: string; // Field to hold the conditional CSS class
  
  // NEW Status fields
  inventoryStatusText: string;
  inventoryStatusClass: string;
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
  db: Firestore;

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
    { field: 'inventoryStatusText', label: 'Stock Status' }, // 👈 MODIFIED FIELD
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
    private planService: PlanService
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
    this.loadProducts();
    this.loadUserRole();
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

  private async loadUserRole() {
    this.userRole = await this.authSvc.getCurrentUserRole();
    console.log(this.userRole);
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
        if (Array.isArray(data.sizes)) {
          totalInventory = data.sizes.reduce((sum: number, s: { inventory?: number }) => sum + (Number(s.inventory) || 0), 0);
        } else {
          totalInventory = Number(data.totalInventory) || 0;
        } 
        
        // --- ROW HIGHLIGHT LOGIC (Kept but not used for inventory) ---
        let highlightClass = '';
        // if (totalInventory < 10) { highlightClass = 'low-stock-highlight'; } // REMOVED INVENTORY CHECK
        // -----------------------------------------

        // === NEW CELL STATUS GENERATION LOGIC ===
        let inventoryStatusText: string;
        let inventoryStatusClass: string;

        if (totalInventory === 0) {
          inventoryStatusText = `CRITICAL (${totalInventory})`;
          inventoryStatusClass = 'inventory-critical'; // Red
        } else if (totalInventory < lowStockThreshold) {
          inventoryStatusText = `LOW (${totalInventory})`;
          inventoryStatusClass = 'inventory-low'; // Yellow
        } else {
          inventoryStatusText = `OK (${totalInventory})`;
          inventoryStatusClass = 'inventory-ok'; // Green
        }
        // ========================================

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
          
          inventoryStatusText: inventoryStatusText,
          inventoryStatusClass: inventoryStatusClass

        } as ProductRow;
      });
      this.allProducts = [...this.products]; // Store all products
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

      const inventoryCount = Number(product.totalInventory) || 0;
      if (inventoryCount < this.LOW_STOCK_THRESHOLD) {
        lowStock++;
        if (isRecent) lowStockDelta++;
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

      for (const row of normalized) {
        // --- Apply Generated SKU (only if it was marked for generation) ---
        const index = normalized.indexOf(row); // Get the current row index
        const originalSku = (this.csvPreview[index]?.['sku'] || '').trim();
        
        // Only use generated SKU if it was marked for generation (placeholder)
        // If user manually entered a SKU, keep that instead
        if (generatedSkus[index] && originalSku === '_GENERATE_SKU_') {
            row.sku = generatedSkus[index]; // Use the guaranteed unique SKU
        } else if (originalSku && originalSku !== '_GENERATE_SKU_') {
            // User manually entered a SKU, use that
            row.sku = originalSku;
        }
        // -------------------------

        const id = (row.id && String(row.id).trim()) || undefined;
        const docRef = id
          ? doc(this.db, `stores/${this.storeId}/products/${id}`)
          : doc(colRef);

        const { id: _omit, discount: _omitDiscount, sizeInventory, photos: photosRaw, ...rowData } = row; 
        const tagsLower = (row.tags || []).map((t: string) => t.toLowerCase());
        
        // 💡 FIX: Get selling price for variants
        const defaultPrice = rowData.price || 0; 

        // 💡 FIX: Pass the selling price to the size parser
        const sizes = this.parseSizeInventory(sizeInventory, defaultPrice);
        
        const trackInventory = rowData.trackInventory ?? (sizes.length > 0);
        const totalInventory = sizes.reduce((sum, s) => sum + s.inventory, 0);
        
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
        label: 'Download Labels',
        icon: 'bi bi-tag-fill me-1',
        class: 'text-success',
        click: (row: ProductRow) => this.downloadLabelsForProduct(row),
        visible: () => ['store-admin', 'inventory-manager', 'sales-person'].includes(this.userRole || '')
      }
    ];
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