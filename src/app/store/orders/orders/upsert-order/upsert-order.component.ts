import { Component, OnInit, ViewEncapsulation, OnDestroy, NgZone } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  getDoc,
  getDocs,
  addDoc,
  Timestamp, 
} from '@angular/fire/firestore';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { getGstRate, calculateGstComponents, normalizeState, determineGstSplit } from '../../../../utils/gst-slab.util';

// --- Types copied from CheckoutComponent for full sync ---
type Tier = { min: number; max?: number | null; rate: number; label?: string };
type ShippingSettings = { enabled: boolean; defaultRate: number; applyDefaultIfNoTier: boolean; tiers: Tier[] };

type Totals = {
  pricingMode: 'inclusive' | 'exclusive';
  subtotal: number; // Net Subtotal (Excl. Tax)
  discount: number;
  shipping: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  grandTotal: number;
  lines?: any[]; // Detailed tax breakdown per line
};

// --- End Types ---

@Component({
  selector: 'app-upsert-order',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './upsert-order.component.html',
  styleUrls: ['./upsert-order.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class UpsertOrderComponent implements OnInit, OnDestroy {
  storeId!: string;
  products: any[] = [];
  customers: any[] = [];
  selectedProduct: any = null;
  selectedCustomer: any = null;
  orderItems: any[] = [];
  orderNotes = '';
  /** yyyy-MM-dd for date picker — business date for this manual order */
  orderDateInput = '';

  // 💡 Stores the full financial breakdown
  fullTotals: Totals = {
    pricingMode: 'inclusive',
    subtotal: 0, discount: 0, shipping: 0,
    tax: { cgst: 0, sgst: 0, igst: 0, total: 0 },
    grandTotal: 0, lines: []
  };

  // --- Other state ---
  productSearch = '';
  dropdownOpen = false;
  sizeGroups = { sets: [] as any[][], freeSizes: [] as any[] };

  private focusHandler?: () => void;
  private prevCustomerCount = 0;
  private subs: Subscription[] = [];
  
  // Settings
  shippingSettings: ShippingSettings | null = null;
  taxSettings: any = null;

  // Store Locations
  locations: any[] = [];
  selectedLocation: any = null;
  invoiceFormat: 'format1' | 'format3' = 'format1';
  storeProfile: any = null;

  constructor(
    private firestore: Firestore, 
    private route: ActivatedRoute, 
    private zone: NgZone,
    private router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) return;
    this.storeId = slug;

    this.loadProducts();
    this.loadCustomers();
    await this.loadStoreProfile(); // Load profile first to use in locations
    this.loadLocations();
    
    await this.fetchShippingSettings();
    await this.fetchTaxSettings();
    this.computeFullTotals();

    this.orderDateInput = this.localDateInputValue();

    this.focusHandler = () => this.zone.run(() => this.refreshCustomersIfChanged());
    window.addEventListener('focus', this.focusHandler);
  }

  async loadStoreProfile(): Promise<void> {
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        this.storeProfile = snap.data();
      }
    } catch (error) {
      console.error('Error loading store profile:', error);
    }
  }

  async loadLocations(): Promise<void> {
    try {
      // 1. Load sub-locations
      const colRef = collection(this.firestore, `stores/${this.storeId}/locations`);
      const snap = await getDocs(colRef);
      const subLocations = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));

      // 2. Add Primary Store from profile
      const primaryLocation = {
        id: 'primary',
        name: this.storeProfile?.brandName || 'Primary Store',
        address: this.storeProfile?.address || '',
        phone: this.storeProfile?.contactNo || '',
        email: this.storeProfile?.email || '',
        gstin: this.storeProfile?.gstNo || '',
        city: this.storeProfile?.city || '',
        state: this.storeProfile?.state || '',
        isDefault: subLocations.length === 0
      };

      this.locations = [primaryLocation, ...subLocations];

      // 3. Set default
      this.selectedLocation = this.locations.find(l => (l as any).isDefault) || this.locations[0] || null;
    } catch (error) {
      console.error('Error loading locations:', error);
    }
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    if (this.focusHandler) window.removeEventListener('focus', this.focusHandler);
  }
  
  private money(n: any) { 
    return Math.round(Number(n || 0) * 100) / 100; 
  }

  /** Local calendar date as yyyy-MM-dd (for date input default / binding). */
  private localDateInputValue(d: Date = new Date()): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** Firestore timestamp for chosen order day (local timezone, noon to reduce DST edge cases). */
  private timestampFromOrderDateInput(): Timestamp {
    const s = (this.orderDateInput || '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!match) return Timestamp.now();
    const y = Number(match[1]);
    const mo = Number(match[2]) - 1;
    const d = Number(match[3]);
    const local = new Date(y, mo, d, 12, 0, 0, 0);
    if (Number.isNaN(local.getTime())) return Timestamp.now();
    return Timestamp.fromDate(local);
  }
  
  private stateToCode(s: string): string {
    const name = (s || '').trim().toLowerCase();
    const map: Record<string, string> = {
      'andhra pradesh': 'AP','arunachal pradesh': 'AR','assam': 'AS','bihar': 'BR','chhattisgarh':'CT',
      'goa':'GA','gujarat':'GJ','haryana':'HR','himachal pradesh':'HP','jharkhand':'JH','karnataka':'KA',
      'kerala':'KL','madhya pradesh':'MP','maharashtra':'MH','manipur':'MN','meghalaya':'ML','mizoram':'MZ',
      'nagaland':'NL','odisha':'OR','punjab':'PB','rajasthan':'RJ','sikkim':'SK','tamil nadu':'TN',
      'telangana':'TS','tripura':'TR','uttar pradesh':'UP','uttarakhand':'UT','west bengal':'WB',
      'andaman and nicobar islands':'AN','chandigarh':'CH','dadra and nagar havili and daman and diu':'DN',
      'delhi':'DL','jammu and kashmir':'JK','ladakh':'LA','lakshadweep':'LD','puducherry':'PY'
    };
    if (!name) return '';
    for (const k of Object.keys(map)) if (name === k) return map[k];
    return name.toUpperCase();
  }

  /* ---------- Product list & dropdown ---------- */
  loadProducts(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/products`);
    const s = collectionData(ref, { idField: 'id' }).subscribe({
      next: (data: any[]) => {
        // stable ordering & ensure fields exist
        this.products = (data || []).map(p => ({ price: 0, photos: [], sizes: [], categoryId: p.category || null, ...p }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      },
      error: err => {
        console.error('loadProducts error', err);
        this.products = [];
      }
    });
    this.subs.push(s);
  }

  openDropdown() { this.dropdownOpen = true; }
  closeDropdown() { this.dropdownOpen = false; }
  onProductInput() {
    this.dropdownOpen = true;
  }
  closeDropdownWithDelay(): void {
    setTimeout(() => (this.dropdownOpen = false), 180);
  }

  filteredProducts(): any[] {
    const q = (this.productSearch || '').trim().toLowerCase();
    if (!q) return [];
    return this.products.filter(
      p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.tags || []).some((t: string) => (t || '').toLowerCase().includes(q))
    );
  }

  displayProducts(): any[] {
    const q = (this.productSearch || '').trim();
    if (q) return this.filteredProducts();
    // show top 12 by default, deterministic order
    return this.products.slice(0, 12);
  }

  selectProduct(product: any): void {
    this.selectedProduct = product;
    this.productSearch = product.name || '';
    this.dropdownOpen = false;
    this.sizeGroups = this.groupSizes(product);
  }

  /* ---------- Customers ---------- */
  loadCustomers(force = false): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/customers`);
    const s = collectionData(ref, { idField: 'id' }).subscribe({
      next: data => {
        this.customers = (data || []).sort((a: any, b: any) => (a.firstName || '').localeCompare(b.firstName || ''));
        if (force && this.customers.length > 0) {
          this.selectedCustomer = this.customers[this.customers.length - 1];
        }
        this.prevCustomerCount = this.customers?.length || 0; // Update count after loading
      },
      error: err => {
        console.error('loadCustomers error', err);
        this.customers = [];
      }
    });
    this.subs.push(s);
  }

  rememberCustomerCount() {
    this.prevCustomerCount = this.customers?.length || 0;
  }
  private refreshCustomersIfChanged() {
    const currentCount = this.customers?.length || 0;
    if (currentCount > this.prevCustomerCount) {
      // New customer added externally — reload/pick it
      this.loadCustomers(true); // Force reload and selection of the new customer
    }
  }

  /* ---------- Settings ---------- */
  async fetchShippingSettings(): Promise<void> {
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/shipping`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
          const raw = snap.data() as any;
          this.shippingSettings = {
              enabled: !!raw.enabled,
              defaultRate: +raw.defaultRate || 0,
              applyDefaultIfNoTier: !!raw.applyDefaultIfNoTier,
              tiers: (raw.tiers || []).map((t: any) => ({ min: +t.min || 0, max: t.max ? +t.max : null, rate: +t.rate || 0, label: t.label || '' }))
          };
      }
    } catch (e) {
      console.warn('Failed to fetch shipping settings', e);
    }
  }

  async fetchTaxSettings(): Promise<void> {
    // We fetch pricingMode from customisation settings
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
         const data = snap.data() as any;
         this.taxSettings = { pricingMode: data.pricingMode || 'inclusive' };
         this.fullTotals.pricingMode = this.taxSettings.pricingMode;
      }
    } catch (e) {
      console.warn('Failed to fetch customisation settings', e);
    }
  }

  /* ---------- Sizes / sets ---------- */
  /**
   * Builds size groups for the product.
   * - If product has explicit set config (setConfig.enabled and set sizes), show those as "Set Sizes".
   * - Individual sizes are always shown as "Single Sizes" (one button per size).
   * No auto-grouping of consecutive sizes into sets — only explicit sets are shown under Set Sizes.
   */
  groupSizes(product: any) {
    const allSizes = ['XS','S','M','L','XL','2XL','3XL','4XL','5XL'];
    const labelIndex: Record<string, number> = {};
    allSizes.forEach((s, i) => (labelIndex[s] = i));

    const rawSizes = (product.sizes || [])
      .map((s: any) => ({ label: s.label, inventory: Number(s.inventory || 0), price: s.price ?? product.price }))
      .filter((s: any) => (s.inventory || 0) > 0)
      .sort((a: any, b: any) => (labelIndex[a.label] ?? 999) - (labelIndex[b.label] ?? 999));

    const sets: any[][] = [];
    const freeSizes: any[] = [...rawSizes];

    // Only add to "Set Sizes" if product explicitly has set config (sold as set)
    const setConfig = product.setConfig;
    if (setConfig?.enabled && Array.isArray(setConfig?.setLabels) && setConfig.setLabels.length >= 2) {
      const setLabels = setConfig.setLabels;
      const setRows = setLabels
        .map((label: string) => rawSizes.find((s: any) => s.label === label))
        .filter(Boolean);
      if (setRows.length === setLabels.length) {
        sets.push(setRows);
      }
    }

    return { sets, freeSizes };
  }

  addToOrder(sizes: any[]) {
    if (!this.selectedProduct) return;
    const isSet = sizes.length > 1;
    // Price = Unit price (single product or single set price)
    const price = isSet
      ? this.getSetPrice(this.selectedProduct, sizes)
      : Number(sizes[0].price ?? this.selectedProduct.price ?? 0);
    const inventory = isSet ? this.getSetInventory(sizes) : sizes[0].inventory || 0;

    // if same product + exact same sizes exists in order, increment qty
    const existing = this.orderItems.find(it =>
      it.product.id === this.selectedProduct.id &&
      JSON.stringify(it.sizes.map((x: any) => x.label)) === JSON.stringify(sizes.map((x: any) => x.label))
    );
    if (existing) {
      existing.qty = Math.min(existing.available, (existing.qty || 0) + 1);
    } else {
      this.orderItems.push({
        product: this.selectedProduct,
        sizes,
        qty: 1,
        price, // Unit price (used for tax rate calculation)
        available: inventory
      });
    }
    
    this.computeFullTotals(); 

    this.selectedProduct = null;
    this.productSearch = '';
    this.sizeGroups = { sets: [], freeSizes: [] };
  }

  getSetPrice(product: any, set: any[]): number {
    return set.reduce((t, s) => t + (Number(s.price) || Number(product.price) || 0), 0);
  }
  getSetInventory(set: any[]): number {
    return Math.min(...set.map(s => s.inventory || 0));
  }
  isSetDisabled(set: any[]): boolean {
    return set.some(s => (s.inventory || 0) <= 0);
  }

  /* ---------- Quantity helpers ---------- */
  increaseQty(item: any) {
    item.qty = Math.min(item.available, (item.qty || 0) + 1);
    this.computeFullTotals();
  }
  decreaseQty(item: any) {
    item.qty = Math.max(1, (item.qty || 1) - 1);
    this.computeFullTotals();
  }
  validateQty(item: any) {
    if (!item) return;
    if (item.qty > item.available) item.qty = item.available;
    if (item.qty < 1) item.qty = 1;
    this.computeFullTotals();
  }

  removeItem(item: any) {
    this.orderItems = this.orderItems.filter(i => i !== item);
    this.computeFullTotals();
  }

  /* ---------- Pricing Getters (Template) ---------- */
  
  // Gets Gross Subtotal (Before Discount) for UI display
  getGrossSubtotalBase(): number {
    return this.money(this.orderItems.reduce((t, i) => t + (i.price * i.qty), 0));
  }

  getSubtotal(): number {
    return this.fullTotals.subtotal;
  }
  
  getTaxAmount(): number {
    return this.fullTotals.tax.total;
  }
  
  getShippingCharge(): number {
    return this.fullTotals.shipping;
  }

  getDiscountAmount(): number {
      return 0; // Discount is 0
  }

  getTotalAmount(): number {
    return this.fullTotals.grandTotal;
  }
  
  updateTotals() {
    this.computeFullTotals();
  }

  // Helper method used internally by pricing logic
  private computeInternalShipping(amount: number): number {
    const cfg = this.shippingSettings;
    if (cfg?.enabled) {
        for (const t of cfg.tiers || []) {
            if (amount >= (t.min || 0) && (t.max == null || amount <= t.max)) return Number(t.rate || 0);
        }
        if (cfg.applyDefaultIfNoTier) return Number(cfg.defaultRate || 0);
        return 0;
    }
    // Fallback
    return this.orderItems.length > 0 ? 99 : 0;
  }


  /** ======================== FULL TAX CALCULATION (CORE LOGIC) ======================== **/
  computeFullTotals(): void {
    const pricingMode: 'inclusive' | 'exclusive' = this.fullTotals.pricingMode; 
    
    let totalGrossInvoice = 0;
    let totalSubtotalNet = 0;
    let totalTaxAmount = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    const discount = 0; 
    const itemLines: any[] = []; 

    const isGstInvoice = this.invoiceFormat === 'format1';
    
    // Get store state and customer state for GST split calculation
    const storeState = this.storeProfile?.state || '';
    const customerState = this.selectedCustomer?.state || '';

    // 1. ITERATE THROUGH EACH ITEM LINE to calculate item-specific tax rate
    for (const item of this.orderItems) {
        
        // --- 🎯 USE BASE PRODUCT PRICE FOR RATE DETERMINATION ---
        const baseUnitPriceFromDB = item.product.price || 0; 
        const itemLineUnitPrice = item.price; 
        const itemTotalGrossOrNet = this.money(itemLineUnitPrice * item.qty); 
        
        // Determine piece count for sets
        const pieceCount = item.sizes?.length || 1;
        
        // Use utility for calculation with state-based split
        const itemGst = isGstInvoice 
          ? calculateGstComponents(itemTotalGrossOrNet, baseUnitPriceFromDB, pricingMode, pieceCount, storeState, customerState)
          : { baseAmount: itemTotalGrossOrNet, gstAmount: 0, totalWithGst: itemTotalGrossOrNet, rate: 0, cgst: 0, sgst: 0, igst: 0 };
        
        let lineTax = itemGst.gstAmount;
        let lineNet = itemGst.baseAmount;
        let lineGross = pricingMode === 'inclusive' ? itemTotalGrossOrNet : (itemGst.totalWithGst || itemTotalGrossOrNet);
        
        totalSubtotalNet = this.money(totalSubtotalNet + lineNet);
        totalTaxAmount = this.money(totalTaxAmount + lineTax);
        totalCgst = this.money(totalCgst + (itemGst.cgst || 0));
        totalSgst = this.money(totalSgst + (itemGst.sgst || 0));
        totalIgst = this.money(totalIgst + (itemGst.igst || 0));
        totalGrossInvoice = this.money(totalGrossInvoice + lineGross);

        itemLines.push({ 
            productId: item.product.id,
            net: lineNet,
            tax: lineTax,
            rate: itemGst.rate / 100
        });
    }

    // 2. Aggregate Totals and Shipping
    const localShipping = this.computeInternalShipping(totalGrossInvoice); 
    const grandTotal = this.money(totalGrossInvoice + localShipping);

    // 3. Update State with correct CGST/SGST/IGST split
    this.fullTotals = {
      pricingMode: pricingMode,
      subtotal: totalSubtotalNet,
      discount: discount,
      shipping: localShipping,
      tax: { 
        cgst: totalCgst, 
        sgst: totalSgst, 
        igst: totalIgst, 
        total: totalTaxAmount 
      },
      grandTotal: grandTotal,
      lines: itemLines, 
    };
  }

  /* ---------- Submit Order ---------- */
  async submitOrder(): Promise<void> {
    if (!this.selectedCustomer || this.orderItems.length === 0) {
      alert('⚠️ Please select a customer and add at least one product.');
      return;
    }
    this.computeFullTotals(); // Final re-computation before submission

    const c = this.selectedCustomer;

    const orderData: any = {
      channel: 'Manual',
      paymentMethod: 'Manual',
      pricingMode: this.fullTotals.pricingMode,
      location: this.selectedLocation, // 🎯 Store location info
      status: 'Pending',
      createdAt: Timestamp.now(),
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      email: c.email || '',
      phone: c.phone || '',
      address: c.address || '',
      apartment: c.apartment || '',
      landmark: c.landmark || '',
      city: c.city || '',
      state: c.state || '',
      pin: c.pin || '',
      
      // 💡 FINAL SYNCHRONIZED TOTALS (Using fullTotals)
      discount: this.fullTotals.discount, // 0
      shipping: this.fullTotals.shipping,
      subtotal: this.fullTotals.subtotal, // Net Subtotal (Excl. Tax)
      tax: this.fullTotals.tax,
      total: this.fullTotals.grandTotal, // Grand Total (Final Invoice Amount)
      
      notes: this.orderNotes || '',
      customerId: c.id || null,
      customerName: `${(c.firstName || '').trim()} ${(c.lastName || '').trim()}`.trim() || c.name || undefined,
    };

    // Convert order items (match storefront schema)
    orderData.items = this.orderItems.map(i => {
      const pieceCount = i.sizes?.length || 1;
      return {
        id: i.product.id,
        productId: i.product.id,
        name: i.product.name,
        isSet: i.sizes.length > 1,
        pieceCount: pieceCount, // 🎯 Store piece count for future tax calculations
        selectedSetSizes: i.sizes.map((s: any) => s.label),
        selectedSize: i.sizes.length === 1 ? i.sizes[0].label : null,
        quantity: i.qty,
        unitPrice: i.price, // Gross price per unit (pre-discount)
        total: this.money(i.price * i.qty), 
        photos: i.product.photos || []
      };
    });

    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const docRef = await addDoc(ordersRef, orderData);
      
      alert(`✅ Manual order #${docRef.id} placed successfully!`); 
      
      this.router.navigate(['/stores', this.storeId, 'orders', 'view', docRef.id]); 
      
      // Reset form
      this.selectedCustomer = null;
      this.selectedProduct = null;
      this.orderItems = [];
      this.orderNotes = '';
      this.orderDateInput = this.localDateInputValue();
      this.computeFullTotals(); // Recalculate to reset display
    } catch (err) {
      console.error('❌ Failed to place manual order:', err);
      alert('❌ Something went wrong. Check console for details.');
    }
  }
}