import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  Firestore, 
  collection, 
  query, 
  where, 
  getDocs, 
  limit,
  doc,
  getDoc,
  addDoc,
  Timestamp,
  runTransaction,
  orderBy,
  setDoc
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { InvoiceService, InvoiceData } from './services/invoice.service';
import { getGstRate, calculateGstComponents, normalizeState, determineGstSplit } from '../../utils/gst-slab.util';
import { variantStockKey } from '../products/product-color-variant.util';
import {
  CrmTransportMasterRow,
  fetchTransportMastersForStore
} from '../crm/crm-transport-masters.util';
import { RouterModule } from '@angular/router';
import { SuppressNumberWheelDirective } from './suppress-number-wheel.directive';

interface SizeOption {
  id: string;
  label: string;
  type: 'single' | 'set';
  sizes: string[];
  price: number;
  /** Set when option is a color+size variant (main stock on colorVariants[].sizes). */
  variantId?: string;
  color?: string;
}

interface OrderItem {
  productId: string;
  name: string;
  sku: string;
  sizeOptions: SizeOption[];
  selectedOptionId: string;
  qty: number;
  price: number;
  total: number;
  photo?: string;
  availableInventory?: number; // Available inventory for selected size
  originalProduct?: any; // Store original product for inventory lookup
}

interface Totals {
  subtotal: number;
  shipping: number;
  tax: number;
  discount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface SalesPersonEntry {
  id: string;
  name: string;
  commissionType?: 'percentage' | 'fixed';
  commissionRate?: number;
  fixedCommissionAmount?: number;
}

export interface AgentEntry {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pin?: string;
  gstin?: string;
  commissionType?: 'percentage' | 'fixed' | 'tiered' | 'category';
  commissionRate?: number;
  fixedAmount?: number;
  tieredRanges?: Array<{ min: number; max: number; rate: number }>;
  maxCommissionCap?: number;
}

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, SuppressNumberWheelDirective],
  templateUrl: './pos.component.html',
  styleUrls: ['./pos.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class PosComponent implements OnInit, OnDestroy {
  @ViewChild('productSearchInput') productSearchInput!: ElementRef<HTMLInputElement>;
  @ViewChild('barcodeVideo') barcodeVideo!: ElementRef<HTMLVideoElement>;

  storeId = '';
  loading = false;
  currentUserId: string | null = null;
  currentUserRoleResolved = '';
  loadedDraftId: string | null = null;
  loadedDraftOrderNumber: string | null = null;
  /** Manufacturer PO: sequential sales order # from Firestore counter; set when loading a draft. */
  loadedDraftSalesOrderNumber: number | null = null;
  loadedDraftPaidAmount = 0;

  // Barcode Scanner
  showBarcodeScanner = false;
  useHtml5Scanner = false;
  barcodeScanError = '';
  barcodeScannerUnsupported = false;
  private barcodeScanHandled = false;
  private barcodeStream: MediaStream | null = null;
  private barcodeDetector: any = null;
  private barcodeScanRaf: number | null = null;
  private html5QrCode: any = null;

  // Mobile size picker (product for which size selection is open)
  sizePickerProduct: any = null;
  formCollapsed = true;

  // Product Search
  productSearch = '';
  searchResults: any[] = [];
  showSearchResults = false;

  // Customer
  customers: any[] = [];
  filteredCustomers: any[] = [];
  selectedCustomer: any = null;
  customerSearch = '';
  showCustomerDropdown = false;
  showAddCustomerModal = false;
  billingAddressSaved = false;
  /** Last order (purchase) of selected customer for display below POS list */
  customerLastOrder: any = null;
  customerLastOrderLoading = false;
  /** Credit management is temporarily disabled in manufacturer POS flow. */
  customerCreditAccount: any | null = null;
  customerCreditAccountLoading = false;
  /** Legacy toggle; not used in manufacturer partial-payment rule. */
  billOnCredit = false;

  // Status & Invoice Format
  status: 'draft' | 'publish' = 'publish';
  invoiceFormat: 'format1' | 'format3' = 'format1'; // format1: GST, format3: Non-GST

  // Order Items
  orderItems: OrderItem[] = [];

  // Totals
  totals: Totals = {
    subtotal: 0,
    shipping: 0,
    tax: 0,
    discount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    total: 0
  };

  // Discount: percentage or fixed amount (applied on subtotal + tax + shipping)
  discountType: 'percentage' | 'fixed' | null = null;
  discountValue: number = 0;
  customerAutoDiscountPct: number | null = null;
  get isCrmDiscountLocked(): boolean {
    return !!this.selectedCustomer;
  }

  // Store Locations
  locations: any[] = [];
  selectedLocation: any = null;
  userLocationId: string | null = null;

  // Sales Person (for POS order assignment)
  salesPersonsList: SalesPersonEntry[] = [];
  selectedSalesPerson: SalesPersonEntry | null = null;
  agentsList: AgentEntry[] = [];
  selectedAgent: AgentEntry | null = null;
  transportMastersList: CrmTransportMasterRow[] = [];

  // Store Type
  storeType: string = 'retailer'; // Default to 'retailer', 'manufacturer', 'wholesaler'
  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }

  // Credit notes
  creditNoteInput = '';
  appliedCreditNotes: any[] = [];
  creditNoteError = '';
  creditNoteDeduction = 0;
  creditNoteLookupLoading = false;

  // Products Grid (Right Side)
  allProducts: any[] = [];
  filteredProducts: any[] = [];
  selectedFilter: 'all' | 'categories' | 'collections' | 'category' | 'collection' = 'all';
  categories: any[] = [];
  collections: any[] = [];
  selectedCategoryId: string | null = null;
  selectedCollectionId: string | null = null;

  // Settings
  shippingSettings: any = null;
  /** POS: use typed amount instead of tier-based shipping from settings */
  shippingManualOverride = false;
  manualShippingCharge = 0;
  /** Ignore ngModelChange when totals() syncs the input from auto shipping */
  private syncingShippingFromTotals = false;
  taxSettings: any = null;
  pricingMode: 'inclusive' | 'exclusive' = 'inclusive';
  storeInfo: any = null;
  storeCustomisation: any = null;
  storeProfile: any = null;

  // Payment Modal
  showPaymentModal = false;
  paymentMethod: 'cash' | 'card' | 'upi' | 'wallet' | 'multiple' = 'cash';
  cashAmount = 0;
  change = 0;
  
  // Multiple Payment
  multiplePayments: Array<{method: string, amount: number, enabled: boolean}> = [
    { method: 'cash', amount: 0, enabled: false },
    { method: 'card', amount: 0, enabled: false },
    { method: 'upi', amount: 0, enabled: false },
    { method: 'wallet', amount: 0, enabled: false }
  ];

  /** Manufacturer PO: payment proof image required; uploaded before a pending payment is saved. */
  paymentProofFile: File | null = null;

  // New Customer
  newCustomer: any = {
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pin: '',
    customerGstNumber: '',
    transportMasterId: '',
    gstNumber: '',
    transporterName: '',
    agencyName: ''
  };

  billingAddress: any = {
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pin: '',
    gstin: ''
  };

  private readonly sizePriority: string[] = [
    'XXS','XS','S','M','L','XL','2XL','3XL','4XL','5XL','FREE','FREESIZE'
  ];

  private normalizeSizeLabel(label?: string): string {
    if (!label) return '';
    const clean = label.replace(/\s+/g, '').toUpperCase();
    const aliases: Record<string, string> = {
      'XXL': '2XL',
      '2X': '2XL',
      'XXXL': '3XL',
      '3X': '3XL',
      'XXXXL': '4XL',
      '4X': '4XL',
      'XXXXXL': '5XL',
      '5X': '5XL',
      'FS': 'FREE',
      'ONESIZE': 'FREE',
      'ONESIZEFITSALL': 'FREE',
      'FREE SIZE': 'FREE',
      'FREESIZE': 'FREE',
      'EXTRASMALL': 'XS',
      'SMALL': 'S',
      'MEDIUM': 'M',
      'LARGE': 'L',
      'EXTRALARGE': 'XL'
    };
    return aliases[clean] || clean;
  }

  private getSizeIndex(label: string | undefined): number {
    if (!label) return Number.MAX_SAFE_INTEGER;
    const normalized = this.normalizeSizeLabel(label);
    const idx = this.sizePriority.indexOf(normalized);
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
  }

  private attachSizeOptions(product: any): any {
    if (!product) return product;
    // Always rebuild size options to ensure store type is applied correctly
    // This ensures retailer/manufacturer/wholesaler logic is properly applied
    product._sizeOptions = this.buildSizeOptions(product);
    return product;
  }

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private storage: Storage,
    private toast: ToastService,
    private authService: AuthService,
    private router: Router,
    private invoiceService: InvoiceService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnDestroy(): void {
    void this.closeBarcodeScanner();
  }

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.router.navigate(['/not-found']);
      return;
    }
    this.storeId = slug;

    // Load store info first to get store type
    await this.loadStoreInfo();
    await this.loadCurrentUserRoleContext();
    if (this.isManufacturerStore) {
      this.status = 'draft';
    }
    this.ensureValidStatusForRole();
    this.userLocationId = await this.authService.getCurrentUserLocationId();

    if (this.isManufacturerStore) {
      await this.loadTransportMastersForPos();
    }

    // Then load everything else
    await Promise.all([
      this.loadCustomers(),
      this.loadProducts(),
      this.loadCategories(),
      this.loadCollections(),
      this.loadSettings(),
      this.loadStoreProfile(),
      this.loadLocations(),
      this.loadSalesPersons(),
      this.loadAgents()
    ]);

    // If opened with ?draftId=xxx, load that draft into the cart
    const draftId = this.route.snapshot.queryParamMap.get('draftId');
    if (draftId) {
      await this.loadDraftIntoCart(draftId);
    }
  }

  private normalizeRole(value: string | null | undefined): string {
    return String(value || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      this.currentUserId = uid || null;
      let resolved = await this.authService.getCurrentUserRole();
      if (uid && this.storeId) {
        const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${uid}`);
        const storeUserSnap = await getDoc(storeUserRef);
        if (storeUserSnap.exists()) {
          const d: any = storeUserSnap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRoleResolved = this.normalizeRole(resolved);
    } catch {
      this.currentUserRoleResolved = '';
    }
  }

  /** Manufacturer-only: only Admin / Account Manager / Account Executive can publish invoices. */
  get canPublishManufacturerInvoice(): boolean {
    if (!this.isManufacturerStore) return true;
    const r = this.currentUserRoleResolved;
    return (
      r === 'admin' ||
      r === 'store admin' ||
      r === 'store owner' ||
      r === 'account manager' ||
      r === 'accounts manager' ||
      r === 'account executive' ||
      r === 'accounts executive' ||
      r === 'accounts'
    );
  }

  get isPublishRestrictedForCurrentUser(): boolean {
    return this.isManufacturerStore && !this.canPublishManufacturerInvoice;
  }

  get isCurrentUserSalesPerson(): boolean {
    return this.currentUserRoleResolved === 'sales person';
  }

  get currentInvoiceTitleLabel(): string {
    if (this.isManufacturerStore) {
      return 'Sales Order';
    }
    return this.status === 'draft' ? 'POS Sales Invoice' : 'Tax Invoice';
  }

  private ensureValidStatusForRole(): void {
    if (this.isPublishRestrictedForCurrentUser && this.status === 'publish') {
      this.status = 'draft';
    }
  }

  /** Load a draft order into the POS cart (from Draft Orders → Resume in POS). */
  private async loadDraftIntoCart(draftId: string): Promise<void> {
    if (!this.storeId) return;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}`);
      const draftSnap = await getDoc(draftRef);
      if (!draftSnap.exists()) {
        this.toast.show('Draft not found', 'error');
        return;
      }
      const data = draftSnap.data() as any;
      this.loadedDraftId = draftId;
      this.loadedDraftOrderNumber = String(data?.orderNumber || '').trim() || null;
      this.loadedDraftPaidAmount = Math.max(0, Number(data?.paidAmount || 0));
      const soRaw = data?.salesOrderNumber;
      this.loadedDraftSalesOrderNumber =
        soRaw != null && !Number.isNaN(Number(soRaw)) && Number(soRaw) > 0 ? Number(soRaw) : null;
      const items = Array.isArray(data.items) ? data.items : [];
      const orderItems: OrderItem[] = [];
      for (const row of items) {
        const productId = row.productId || row.id;
        const product = this.allProducts.find((p: any) => p.id === productId);
        if (!product) continue;
        const attached = this.attachSizeOptions({ ...product });
        const sizeOptions = attached._sizeOptions || [];
        const selectedSize = row.selectedSize || '';
        const selectedSizes = Array.isArray(row.selectedSizes) ? row.selectedSizes : (selectedSize ? [selectedSize] : []);
        const option =
          (row.selectedOptionId
            ? sizeOptions.find((opt: SizeOption) => opt.id === row.selectedOptionId)
            : undefined) ||
          sizeOptions.find(
            (opt: SizeOption) =>
              (opt.type === 'set' && opt.sizes?.length === selectedSizes.length && opt.sizes?.every((s: string, i: number) => s === selectedSizes[i])) ||
              (opt.type === 'single' && opt.label === selectedSize)
          ) ||
          sizeOptions[0];
        if (!option) continue;
        const savedPhoto = (row.photos && row.photos[0]) || row.photo || '';
        const productPhoto = product.photo || product.images?.[0] || product.photos?.[0];
        orderItems.push({
          productId: product.id,
          name: row.name || product.name || product.title || '',
          sku: row.sku || product.sku || productId,
          sizeOptions,
          selectedOptionId: option.id,
          qty: Number(row.quantity) || 1,
          price: Number(row.unitPrice) || option.price,
          total: Number(row.total) || (Number(row.quantity) || 1) * (Number(row.unitPrice) || option.price),
          photo: savedPhoto || productPhoto,
          availableInventory: product.sizes ? this.getAvailableInventory(product, option) : undefined,
          originalProduct: product
        });
      }
      this.orderItems = orderItems;
      if (data.customerId) {
        const customer = this.customers.find((c: any) => c.id === data.customerId);
        if (customer) {
          this.selectedCustomer = customer;
          this.customerSearch = customer.fullName || '';
          this.applyCustomerDiscount(customer);
          this.applyPreferredAgentForCustomer(customer);
          this.loadCustomerLastOrder();
          if (this.isManufacturerStore) this.loadCustomerCreditAccount();
        }
      } else {
        this.selectedCustomer = null;
        this.selectedAgent = null;
        this.customerSearch = '';
        this.customerAutoDiscountPct = null;
      }
      this.selectedLocation = this.locations.find((l: any) => l.id === data.location?.id) || this.selectedLocation;
      this.invoiceFormat = data.invoiceFormat || 'format1';
      if (!this.selectedCustomer) {
        this.discountType = data.discountType ?? null;
        this.discountValue = data.discountValue ?? 0;
      }
      this.calculateTotals();
      this.toast.show('Draft loaded. Complete payment or save as draft again.', 'success');
    } catch (e) {
      console.error('Load draft error', e);
      this.toast.show('Failed to load draft', 'error');
    }
  }

  @HostListener('document:click', ['$event'])
  handleClickOutside(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.customer-dropdown') && !target.closest('.search-results')) {
      this.showCustomerDropdown = false;
      this.showSearchResults = false;
    }
  }

  // ==================== Settings ====================
  async loadSettings(): Promise<void> {
    try {
      // Load shipping settings
      const shippingRef = doc(this.firestore, `stores/${this.storeId}/settings/shipping`);
      const shippingSnap = await getDoc(shippingRef);
      if (shippingSnap.exists()) {
        this.shippingSettings = shippingSnap.data();
      }

      // Load customisation settings (pricing mode and logo)
      const customRef = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
      const customSnap = await getDoc(customRef);
      if (customSnap.exists()) {
        const data = customSnap.data() as any;
        this.pricingMode = data.pricingMode || 'inclusive';
        this.storeCustomisation = data;
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }

  async loadStoreInfo(): Promise<void> {
    try {
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) {
        this.storeInfo = storeSnap.data();
        // Get store type
        const type = (this.storeInfo?.type || '').toLowerCase();
        if (type.includes('retail')) {
          this.storeType = 'retailer';
        } else if (type.includes('manufactur')) {
          this.storeType = 'manufacturer';
        } else if (type.includes('wholesale')) {
          this.storeType = 'wholesaler';
        } else {
          this.storeType = 'retailer'; // Default to retailer
        }
      }
    } catch (error) {
      console.error('Error loading store info:', error);
      this.storeType = 'retailer'; // Default fallback
    }
    
    // If storeType wasn't set, default to retailer
    if (!this.storeType) {
      this.storeType = 'retailer';
    }
  }

  async loadStoreProfile(): Promise<void> {
    try {
      const profileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        this.storeProfile = profileSnap.data();
      }
    } catch (error) {
      console.error('Error loading store profile:', error);
    }
  }

  async loadLocations(): Promise<void> {
    try {
      // 1. Load sub-locations from collection
      const colRef = collection(this.firestore, `stores/${this.storeId}/locations`);
      const snap = await getDocs(colRef);
      const subLocations = snap.docs.map(d => ({ id: d.id, ...d.data() }));

      // 2. Add the Main Store Profile as the "Primary Location"
      const primaryLocation = {
        id: 'primary',
        name: this.storeProfile?.brandName || this.storeInfo?.name || 'Primary Store',
        address: this.storeProfile?.address || '',
        phone: this.storeProfile?.contactNo || '',
        email: this.storeProfile?.email || '',
        gstin: this.storeProfile?.gstNo || '',
        city: this.storeProfile?.city || '',
        state: this.storeProfile?.state || '',
        isDefault: subLocations.length === 0
      };

      this.locations = [primaryLocation, ...subLocations];
      
      // 3. Set default selection
      // If user is assigned to a branch location, lock POS to that branch
      if (this.userLocationId) {
        this.selectedLocation = this.locations.find((l: any) => l.id === this.userLocationId) || this.selectedLocation;
      }
      this.selectedLocation = this.selectedLocation || this.locations.find(l => l.isDefault) || this.locations[0] || null;
    } catch (error) {
      console.error('Error loading locations:', error);
    }
  }



onLocationChange(loc: any): void {
  this.selectedLocation = loc;
  this.allProducts = this.allProducts.map(p => this.attachSizeOptions({ ...p }));
  this.filteredProducts = this.filteredProducts.map(p => this.attachSizeOptions({ ...p }));
  for (const item of this.orderItems) {
    if (!item.originalProduct) continue;
    const option = item.sizeOptions.find(o => o.id === item.selectedOptionId);
    if (!option) continue;
    const firstSize = option.sizes?.[0] || option.label;
    const newPrice = this.resolveSizePriceForCurrentLocation(
      item.originalProduct,
      firstSize,
      option.variantId
    );
    item.price = newPrice;
    item.total = newPrice * item.qty;
  }
  this.calculateTotals();
}

  async loadSalesPersons(): Promise<void> {
    try {
      const usersRef = collection(this.firestore, `stores/${this.storeId}/users`);
      const snap = await getDocs(usersRef);
      const list: SalesPersonEntry[] = [];
      snap.docs.forEach(d => {
        const data: any = d.data();
        const roleCandidates = [
          this.normalizeRole(String(data?.roleProfileName || '')),
          this.normalizeRole(String(data?.role || '')),
          this.normalizeRole(String(data?.userRole || ''))
        ].filter(Boolean);
        const looksLikeSalesPerson = roleCandidates.some((r) => r === 'sales person' || r === 'salesperson');

        const parsedFixed = Number(data?.fixedCommissionAmount ?? data?.fixedAmount ?? 0) || 0;
        const parsedRate = Number(data?.commissionRate ?? data?.commission ?? data?.commissionPercentage ?? 0) || 0;
        const hasCommissionConfig = parsedFixed > 0 || parsedRate > 0 || String(data?.commissionType || '').trim().length > 0;

        if (looksLikeSalesPerson || hasCommissionConfig) {
          const name = (data['name'] || '').trim() || d.id;
          const normalizedType = String(data?.commissionType || '').toLowerCase().trim();
          const commissionType: 'percentage' | 'fixed' =
            normalizedType === 'fixed' || (normalizedType !== 'percentage' && parsedFixed > 0)
              ? 'fixed'
              : 'percentage';
          list.push({
            id: d.id,
            name,
            commissionType,
            commissionRate: parsedRate,
            fixedCommissionAmount: parsedFixed,
          });
        }
      });
      this.salesPersonsList = list;

      // Keep default blank for non-salesperson users.
      // If logged-in user is a salesperson, lock selection to self.
      const currentUid = this.currentUserId || await this.authService.getCurrentUserId();
      const current = list.find(s => s.id === currentUid);

      if (this.isCurrentUserSalesPerson) {
        this.selectedSalesPerson = current || null;
        return;
      }

      // Preserve existing selection only if it still exists in the latest list.
      if (this.selectedSalesPerson) {
        const stillExists = list.find(s => s.id === this.selectedSalesPerson?.id);
        this.selectedSalesPerson = stillExists || null;
      }
    } catch (error) {
      console.error('Error loading sales persons:', error);
      this.salesPersonsList = [];
    }
  }

  /** Commission amount for currently selected sales person based on order total (before placing order). */
  get selectedSalesPersonCommission(): number {
    const sp = this.selectedSalesPerson;
    if (!sp || !this.totals?.total) return 0;
    if (sp.commissionType === 'fixed') {
      return Math.round((sp.fixedCommissionAmount || 0) * 100) / 100;
    }
    const rate = sp.commissionRate || 0;
    return Math.round((this.totals.total * rate / 100) * 100) / 100;
  }

  /** Commission label for selected sales person (e.g. "5%" or "₹50/order"). */
  get selectedSalesPersonCommissionLabel(): string {
    const sp = this.selectedSalesPerson;
    if (!sp) return '';
    if (sp.commissionType === 'fixed') {
      const amt = sp.fixedCommissionAmount || 0;
      return amt > 0 ? `₹${amt}/order` : '';
    }
    const rate = sp.commissionRate || 0;
    return rate > 0 ? `${rate}%` : '';
  }

  /** Commission amount for currently selected agent based on order total. */
  get selectedAgentCommission(): number {
    const ag = this.selectedAgent;
    if (!ag || !this.totals?.total) return 0;
    const orderValue = Number(this.totals.total || 0);
    if (orderValue <= 0) return 0;

    let commission = 0;
    if (ag.commissionType === 'fixed') {
      commission = Number(ag.fixedAmount || 0);
    } else if (ag.commissionType === 'tiered') {
      const tiers = Array.isArray(ag.tieredRanges) ? [...ag.tieredRanges] : [];
      if (tiers.length) {
        const sortedTiers = tiers
          .map((t) => ({
            min: Number(t?.min || 0),
            max: Number(t?.max || 0),
            rate: Number(t?.rate || 0)
          }))
          .sort((a, b) => a.min - b.min);
        let matched = sortedTiers.find((t) => orderValue >= t.min && orderValue <= t.max) || null;
        if (!matched) {
          for (let i = sortedTiers.length - 1; i >= 0; i--) {
            if (orderValue > sortedTiers[i].max) {
              matched = sortedTiers[i];
              break;
            }
          }
        }
        if (matched) {
          commission = (orderValue * matched.rate) / 100;
        }
      }
    } else {
      // category and percentage both use configured fallback rate on order total
      const rate = Number(ag.commissionRate || 0);
      commission = (orderValue * rate) / 100;
    }
    const cap = Number(ag.maxCommissionCap || 0);
    if (cap > 0 && commission > cap) {
      commission = cap;
    }
    return Math.round(commission * 100) / 100;
  }

  /** Commission label for selected agent (e.g. "5%" or "₹50/order"). */
  get selectedAgentCommissionLabel(): string {
    const ag = this.selectedAgent;
    if (!ag) return '';
    if (ag.commissionType === 'fixed') {
      const amt = Number(ag.fixedAmount || 0);
      return amt > 0 ? `₹${amt}/order` : '';
    }
    if (ag.commissionType === 'tiered') {
      const tiers = Array.isArray(ag.tieredRanges) ? ag.tieredRanges : [];
      if (!tiers.length) return '';
      const current = Number(this.totals?.total || 0);
      const sorted = [...tiers]
        .map((t) => ({ min: Number(t?.min || 0), max: Number(t?.max || 0), rate: Number(t?.rate || 0) }))
        .sort((a, b) => a.min - b.min);
      const matched = sorted.find((t) => current >= t.min && current <= t.max) || sorted[sorted.length - 1];
      return matched?.rate > 0 ? `${matched.rate}% (tier)` : '';
    }
    if (ag.commissionType === 'percentage') {
      const rate = Number(ag.commissionRate || 0);
      return rate > 0 ? `${rate}%` : '';
    }
    if (ag.commissionType === 'category') {
      const rate = Number(ag.commissionRate || 0);
      return rate > 0 ? `${rate}% (category)` : 'Category-wise';
    }
    return '';
  }

  generateOrderNumber(): string {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 1000);
    return `ORD-${timestamp}-${random}`;
  }

  /** Next PO Sales Order sequence (1, 2, 3…) per store — stored at `stores/{id}/counters/posSalesOrder`. */
  private async allocateNextPoSalesOrderSequence(): Promise<number> {
    if (!this.storeId) throw new Error('No store');
    const ref = doc(this.firestore, `stores/${this.storeId}/counters/posSalesOrder`);
    return runTransaction(this.firestore, async (transaction) => {
      const snap = await transaction.get(ref);
      const last = snap.exists() ? Number((snap.data() as any)?.last || 0) : 0;
      const n = (Number.isFinite(last) ? last : 0) + 1;
      transaction.set(ref, { last: n, updatedAt: Timestamp.now() }, { merge: true });
      return n;
    });
  }

  /** Reuse # from loaded draft, or allocate once and cache on the component. */
  private async resolveOrAllocateSalesOrderNumberForDraft(): Promise<number> {
    if (this.loadedDraftSalesOrderNumber != null && this.loadedDraftSalesOrderNumber > 0) {
      return this.loadedDraftSalesOrderNumber;
    }
    const n = await this.allocateNextPoSalesOrderSequence();
    this.loadedDraftSalesOrderNumber = n;
    return n;
  }

  // ==================== Customers ====================
  async loadCustomers(): Promise<void> {
    try {
      const customersRef = collection(this.firestore, `stores/${this.storeId}/customers`);
      const snap = await getDocs(customersRef);
      this.customers = snap.docs.map(d => ({
        id: d.id,
        ...d.data(),
        fullName: `${d.data()['firstName'] || ''} ${d.data()['lastName'] || ''}`.trim()
      }));
    } catch (error) {
      console.error('Error loading customers:', error);
    }
  }

  filterCustomers(): void {
    const searchTerm = this.customerSearch.trim().toLowerCase();
    
    // Clear selected customer if user is typing a new search
    if (this.selectedCustomer && searchTerm !== (this.selectedCustomer.fullName || '').toLowerCase()) {
      this.selectedCustomer = null;
      this.selectedAgent = null;
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.customerAutoDiscountPct = null;
      this.billingAddressSaved = false;
      this.billingAddress = { firstName: '', lastName: '', phone: '', email: '', address: '', city: '', state: '', pin: '', gstin: '' };
      this.billOnCredit = false;
      this.discountType = null;
      this.discountValue = 0;
      this.resetCreditNote(true);
      this.calculateTotals();
    }
    
    if (!searchTerm) {
      this.filteredCustomers = [];
      this.showCustomerDropdown = false;
      return;
    }

    // Filter customers by name, phone, email and (manufacturer-only) GST number
    this.filteredCustomers = this.customers.filter(customer => {
      const fullName = (customer.fullName || '').toLowerCase();
      const firstName = ((customer.firstName || '') + '').toLowerCase();
      const lastName = ((customer.lastName || '') + '').toLowerCase();
      const phone = ((customer.phone || '') + '').replace(/\s+/g, '').toLowerCase();
      const email = ((customer.email || '') + '').toLowerCase();
      const gstNumber = (
        (customer.customerGstNumber || customer.gstin || customer.gstNumber || '') + ''
      ).toLowerCase();
      const searchTermClean = searchTerm.replace(/\s+/g, '').toLowerCase();

      // Match by name (full name, first name, or last name)
      const nameMatch = fullName.includes(searchTerm) || 
                       firstName.includes(searchTerm) || 
                       lastName.includes(searchTerm);
      
      // Match by phone number (with or without spaces)
      const phoneMatch = phone.includes(searchTermClean) || 
                        customer.phone === searchTerm || 
                        customer.phone === searchTermClean;
      
      // Match by email
      const emailMatch = email.includes(searchTerm);
      // Match by GST number
      const gstMatch = this.isManufacturerStore ? gstNumber.includes(searchTerm) : false;

      return nameMatch || phoneMatch || emailMatch || gstMatch;
    });

    this.showCustomerDropdown = true;
  }

  selectCustomer(customer: any): void {
    this.selectedCustomer = customer;
    this.customerSearch = customer.fullName;
    this.showCustomerDropdown = false;
    this.applyCustomerDiscount(customer);
    this.applyPreferredAgentForCustomer(customer);
    // Shipping address remains CRM customer address.
    // Billing is optional and only considered when user explicitly saves billing popup.
    this.billingAddressSaved = false;
    this.billingAddress = { firstName: '', lastName: '', phone: '', email: '', address: '', city: '', state: '', pin: '', gstin: '' };
    this.resetCreditNote(true);
    this.calculateTotals(); // Recompute CGST/SGST/IGST with customer state
    this.loadCustomerLastOrder();
    if (this.isManufacturerStore) this.loadCustomerCreditAccount();
  }

  /**
   * Receiver GSTIN for invoice/billing — never treat transporter `gstNumber` as customer GST
   * when a transporter is set on the lead (CRM Transport master).
   */
  private resolveCustomerGstinForInvoice(c: any): string {
    if (!c) return '';
    const explicit = String(c.customerGstNumber || c.gstin || '').trim();
    if (explicit) return explicit;
    const hasTransporter = !!(
      String(c.transporterName || '').trim() || String(c.transportMasterId || '').trim()
    );
    if (!hasTransporter) {
      return String(c.gstNumber || '').trim();
    }
    return '';
  }

  private resolveTransporterGstinForInvoice(c: any): string {
    if (!c) return '';
    const hasTransporter = !!(
      String(c.transporterName || '').trim() || String(c.transportMasterId || '').trim()
    );
    if (!hasTransporter) return '';
    return String(c.gstNumber || '').trim();
  }

  /**
   * GST invoice “Agent” row: use POS agent master (full name + phone). Falls back to CRM agencyName.
   */
  private applyInvoiceAgentMeta(customerData: any, crmCustomer: any): void {
    if (this.isManufacturerStore && this.selectedAgent) {
      const ag = this.selectedAgent;
      customerData.agentName = String(ag.name || '').trim();
      customerData.agentPhone = String(ag.phone || '').trim();
      customerData.agencyName =
        customerData.agentName || String(crmCustomer?.agencyName || '').trim();
    } else {
      const crmAg = String(crmCustomer?.agencyName || '').trim();
      customerData.agencyName = crmAg;
      customerData.agentName = crmAg;
      customerData.agentPhone = '';
    }
  }

  private async loadTransportMastersForPos(): Promise<void> {
    if (!this.storeId) return;
    try {
      this.transportMastersList = await fetchTransportMastersForStore(this.firestore, this.storeId);
    } catch {
      this.transportMastersList = [];
    }
  }

  onNewCustomerTransportSelect(masterId: string): void {
    const id = String(masterId || '').trim();
    this.newCustomer.transportMasterId = id;
    if (!id) {
      this.newCustomer.transporterName = '';
      this.newCustomer.gstNumber = '';
      return;
    }
    const m = this.transportMastersList.find((t) => t.id === id);
    if (!m) return;
    this.newCustomer.transporterName = m.name;
    this.newCustomer.gstNumber = m.gstNumber;
  }

  private prefillBillingAddressFromCustomer(customer: any): void {
    this.billingAddress = {
      firstName: customer?.firstName || '',
      lastName: customer?.lastName || '',
      phone: customer?.phone || '',
      email: customer?.email || '',
      address: customer?.address || '',
      city: customer?.city || '',
      state: customer?.state || '',
      pin: customer?.pin || '',
      gstin: this.resolveCustomerGstinForInvoice(customer)
    };
  }

  /** Split agent display name into first / last for billing fields */
  private prefillBillingAddressFromAgent(agent: AgentEntry): void {
    const c = this.selectedCustomer || {};
    const full = String(agent?.name || '').trim();
    const parts = full ? full.split(/\s+/) : [];
    const firstFromAgent = parts[0] || '';
    const lastFromAgent = parts.slice(1).join(' ') || '';

    this.billingAddress = {
      firstName: firstFromAgent || String(c.firstName || '').trim(),
      lastName: lastFromAgent || String(c.lastName || '').trim(),
      phone: String(agent.phone || c.phone || '').trim(),
      email: String(agent.email || c.email || '').trim(),
      address: String(agent.address || c.address || '').trim(),
      city: String(agent.city || c.city || '').trim(),
      state: String(agent.state || c.state || '').trim(),
      pin: String(agent.pin || c.pin || '').trim(),
      gstin: String(agent.gstin || this.resolveCustomerGstinForInvoice(c) || '').trim()
    };
  }

  get hasBillingAddressSaved(): boolean {
    return !!this.billingAddressSaved;
  }

  /**
   * Manufacturer POS: apply billing address without a modal — uses the selected agent's
   * address (GSTIN, etc.); missing fields fall back to the selected CRM customer.
   * Requires customer + agent.
   */
  applyBillingAddressInline(): void {
    if (!this.isManufacturerStore) {
      return;
    }
    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer first', 'info');
      return;
    }
    if (!this.selectedAgent) {
      this.toast.show('Please select an agent', 'error');
      return;
    }
    this.prefillBillingAddressFromAgent(this.selectedAgent);
    this.billingAddressSaved = true;
    this.toast.show('Billing address applied from agent', 'success');
  }

  /** Remove applied billing — invoice/receiver uses CRM customer only until applied again. */
  clearAppliedBillingAddress(): void {
    if (!this.isManufacturerStore) return;
    this.billingAddressSaved = false;
    this.billingAddress = {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pin: '',
      gstin: ''
    };
    this.toast.show('Billing address cleared', 'info');
  }

  /** Clear applied billing when user changes agent so totals/invoice stay consistent */
  onAgentSelectionChange(): void {
    this.billingAddressSaved = false;
    this.billingAddress = {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pin: '',
      gstin: ''
    };
  }

  private getInvoiceCustomerData(): {
    name: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    pin: string;
    gstin: string;
    billTo?: {
      name: string;
      phone: string;
      email: string;
      address: string;
      city: string;
      state: string;
      pin: string;
      gstin: string;
    };
    shipTo?: {
      name: string;
      phone: string;
      email: string;
      address: string;
      city: string;
      state: string;
      pin: string;
      gstin: string;
    };
  } {
    const c = this.selectedCustomer || {};
    const b = this.billingAddress || {};
    const useBilling = this.isManufacturerStore && this.hasBillingAddressSaved;

    const shipFirstName = String(c.firstName || '').trim();
    const shipLastName = String(c.lastName || '').trim();
    const shipName = (`${shipFirstName} ${shipLastName}`.trim() || c.fullName || 'Guest').toString().trim();

    const billFirstName = useBilling ? String(b.firstName || c.firstName || '').trim() : shipFirstName;
    const billLastName = useBilling ? String(b.lastName || c.lastName || '').trim() : shipLastName;
    const billName = (`${billFirstName} ${billLastName}`.trim() || shipName).toString().trim();

    const receiverGst = this.resolveCustomerGstinForInvoice(c);
    const shipTo = {
      name: shipName,
      phone: String(c.phone || ''),
      email: String(c.email || ''),
      address: String(c.address || ''),
      city: String(c.city || ''),
      state: String(c.state || ''),
      pin: String(c.pin || ''),
      gstin: receiverGst
    };

    const billTo = {
      name: billName,
      phone: String(useBilling ? b.phone || c.phone || '' : c.phone || ''),
      email: String(useBilling ? b.email || c.email || '' : c.email || ''),
      address: String(useBilling ? b.address || c.address || '' : c.address || ''),
      city: String(useBilling ? b.city || c.city || '' : c.city || ''),
      state: String(useBilling ? b.state || c.state || '' : c.state || ''),
      pin: String(useBilling ? b.pin || c.pin || '' : c.pin || ''),
      gstin: String(useBilling ? (b.gstin || '').trim() || receiverGst : receiverGst)
    };

    // Backward compatible top-level fields:
    // - address/state are used for Place of Supply comparisons => keep as SHIP-TO (CRM).
    // - gstin used by some templates => use BILL-TO GSTIN.
    return {
      name: shipTo.name,
      phone: shipTo.phone,
      email: shipTo.email,
      address: shipTo.address,
      city: shipTo.city,
      state: shipTo.state,
      pin: shipTo.pin,
      gstin: billTo.gstin,
      billTo,
      shipTo
    };
  }

  private applyCustomerDiscount(customer: any): void {
    const pct = this.getApprovedCustomerDiscountPercent(customer);
    this.customerAutoDiscountPct = pct;
    if (pct > 0) {
      this.discountType = 'percentage';
      this.discountValue = pct;
    } else {
      this.discountType = null;
      this.discountValue = 0;
    }
  }

  private getApprovedCustomerDiscountPercent(customer: any): number {
    if (!customer) return 0;
    const approvedFromFlow = Number(customer?.discount?.approvedPercent);
    if (!Number.isNaN(approvedFromFlow) && approvedFromFlow > 0) {
      return Math.min(100, approvedFromFlow);
    }
    const direct = Number(customer?.discountPercent);
    if (!Number.isNaN(direct) && direct > 0) {
      return Math.min(100, direct);
    }
    return 0;
  }

  /** Load credit account for selected customer */
  async loadCustomerCreditAccount(): Promise<void> {
    // Temporarily disabled for manufacturer POS.
    this.customerCreditAccount = null;
    this.customerCreditAccount = null;
    this.customerCreditAccountLoading = false;
  }

  /** Load last order (purchase) for selected customer to show below POS list */
  async loadCustomerLastOrder(): Promise<void> {
    if (!this.storeId || !this.selectedCustomer?.id) {
      this.customerLastOrder = null;
      return;
    }
    this.customerLastOrderLoading = true;
    this.customerLastOrder = null;
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const q = query(
        ordersRef,
        where('customerId', '==', this.selectedCustomer.id),
        orderBy('createdAt', 'desc'),
        limit(1)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const doc = snap.docs[0];
        const data = doc.data();
        const createdAt = data['createdAt'];
        this.customerLastOrder = {
          id: doc.id,
          orderNumber: data['orderNumber'] || doc.id,
          items: Array.isArray(data['items']) ? data['items'] : [],
          total: data['total'] ?? 0,
          createdAt: createdAt?.toDate?.() ?? createdAt ?? null
        };
      }
    } catch (err) {
      console.error('Error loading customer last order:', err);
    } finally {
      this.customerLastOrderLoading = false;
    }
  }

  async loadAgents(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(ref);
      const list = snap.docs.map(d => {
        const data: any = d.data();
        return {
          id: d.id,
          name: String(data?.name || data?.fullName || '').trim(),
          email: String(data?.email || '').trim(),
          phone: String(data?.phone || '').trim(),
          address: String(data?.address || '').trim(),
          city: String(data?.city || '').trim(),
          state: String(data?.state || '').trim(),
          pin: String(data?.pin || '').trim(),
          gstin: String(data?.gstin || data?.gstNumber || '').trim(),
          commissionType: data?.commissionType || 'percentage',
          commissionRate: Number(data?.commissionRate || 0),
          fixedAmount: Number(data?.fixedAmount || data?.fixedCommissionAmount || 0),
          tieredRanges: Array.isArray(data?.tieredRanges) ? data.tieredRanges : [],
          maxCommissionCap: Number(data?.maxCommissionCap || 0)
        } as AgentEntry;
      }).filter(a => !!a.name);
      this.agentsList = list;
      // Keep agent unselected by default. Auto-pick only when selected customer has preferred/CRM agent.
      if (this.selectedCustomer) {
        this.applyPreferredAgentForCustomer(this.selectedCustomer);
      } else if (this.selectedAgent) {
        const stillExists = list.find(a => a.id === this.selectedAgent?.id);
        this.selectedAgent = stillExists || null;
      }
    } catch {
      this.agentsList = [];
      this.selectedAgent = null;
    }
  }

  private applyPreferredAgentForCustomer(customer: any): void {
    if (!customer) {
      this.selectedAgent = null;
      return;
    }

    const preferredIds = [
      String(customer?.preferredAgentId || '').trim(),
      String(customer?.agentId || '').trim(),
      String(customer?.assignedAgentId || '').trim()
    ].filter(Boolean);

    const preferredNames = [
      String(customer?.preferredAgentName || '').trim(),
      String(customer?.agentName || '').trim(),
      String(customer?.agencyName || '').trim()
    ].filter(Boolean);

    let resolved: AgentEntry | null = null;
    if (preferredIds.length > 0) {
      resolved = this.agentsList.find(a => preferredIds.includes(a.id)) || null;
    }
    if (!resolved && preferredNames.length > 0) {
      const preferredLower = preferredNames.map(n => n.toLowerCase());
      resolved = this.agentsList.find(a => preferredLower.includes(String(a.name || '').toLowerCase())) || null;
    }

    this.selectedAgent = resolved || null;
  }

  private async saveCustomerPreferredAgentIfNeeded(): Promise<void> {
    if (!this.selectedCustomer?.id || !this.selectedAgent?.id) return;
    try {
      const customerRef = doc(this.firestore, `stores/${this.storeId}/customers/${this.selectedCustomer.id}`);
      await setDoc(customerRef, {
        preferredAgentId: this.selectedAgent.id,
        preferredAgentName: this.selectedAgent.name || '',
        updatedAt: Timestamp.now()
      }, { merge: true });
    } catch (error) {
      console.error('Error saving customer preferred agent:', error);
    }
  }

  formatOrderDate(d: Date | any): string {
    if (!d) return '—';
    try {
      const date = d instanceof Date ? d : (d?.toDate?.() || new Date(d));
      return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '—';
    }
  }

  openAddCustomerModal(): void {
    this.showAddCustomerModal = true;
  }

  closeAddCustomerModal(): void {
    this.showAddCustomerModal = false;
    this.newCustomer = {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pin: '',
      customerGstNumber: '',
      transportMasterId: '',
      gstNumber: '',
      transporterName: '',
      agencyName: ''
    };
  }

  async saveNewCustomer(): Promise<void> {
    if (!this.newCustomer.firstName || !this.newCustomer.phone) {
      this.toast.show('Please fill all required fields', 'error');
      return;
    }

    this.loading = true;
    try {
      const customerRef = collection(this.firestore, `stores/${this.storeId}/customers`);
      const payload: any = {
        firstName: this.newCustomer.firstName,
        lastName: this.newCustomer.lastName || '',
        phone: this.newCustomer.phone,
        email: String(this.newCustomer.email || '').trim(),
        address: this.newCustomer.address || '',
        city: this.newCustomer.city || '',
        state: this.newCustomer.state || '',
        pin: this.newCustomer.pin || '',
        createdAt: Timestamp.now()
      };
      if (this.isManufacturerStore) {
        payload.customerGstNumber = String(this.newCustomer.customerGstNumber || '').trim();
        payload.gstin = payload.customerGstNumber;
        payload.transportMasterId = String(this.newCustomer.transportMasterId || '').trim();
        payload.transporterName = String(this.newCustomer.transporterName || '').trim();
        payload.gstNumber = String(this.newCustomer.gstNumber || '').trim();
        payload.agencyName = this.newCustomer.agencyName || '';
      }
      await addDoc(customerRef, payload);
      
      this.toast.show('Customer added successfully', 'success');
      await this.loadCustomers();
      this.closeAddCustomerModal();
    } catch (error: any) {
      console.error('Error saving customer:', error);
      this.toast.show('Failed to save customer', 'error');
    } finally {
      this.loading = false;
    }
  }

  // ==================== Products ====================
  async loadProducts(): Promise<void> {
    try {
      const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
      const q = query(productsRef, where('activeStatus', '==', true));
      const snap = await getDocs(q);
      this.allProducts = snap.docs.map(d => this.attachSizeOptions({
        id: d.id,
        ...d.data()
      }));
      // If user is assigned to a branch location, only show products visible at that branch
      if (this.userLocationId) {
        this.allProducts = this.allProducts.filter((p: any) => Array.isArray(p.businessLocationIds) && p.businessLocationIds.includes(this.userLocationId));
      }
      this.filteredProducts = this.allProducts;
    } catch (error) {
      console.error('Error loading products:', error);
    }
  }

  async searchProducts(): Promise<void> {
    const rawSearch = this.productSearch.trim();
    const searchTerm = rawSearch.toLowerCase();
    const compactSearch = searchTerm.replace(/[\s-]+/g, '');
    if (searchTerm.length < 1) {
      this.searchResults = [];
      this.showSearchResults = false;
      this.restoreGridProductsByCurrentFilter();
      return;
    }

    try {
      // Use already-loaded product list so name/SKU/barcode search always works
      // even when nameKeywords are missing or partially indexed.
      const source = Array.isArray(this.allProducts) ? this.allProducts : [];
      const matches = source.filter((p: any) => {
        const name = String(p?.name || '').toLowerCase();
        const sku = String(p?.sku || '').toLowerCase();
        const barcode = String(p?.barcode || '').toLowerCase();
        const nameCompact = name.replace(/[\s-]+/g, '');
        const skuCompact = sku.replace(/[\s-]+/g, '');
        const barcodeCompact = barcode.replace(/[\s-]+/g, '');
        return (
          name.includes(searchTerm) ||
          sku.includes(searchTerm) ||
          barcode.includes(searchTerm) ||
          nameCompact.includes(compactSearch) ||
          skuCompact.includes(compactSearch) ||
          barcodeCompact.includes(compactSearch)
        );
      });

      this.searchResults = matches.slice(0, 20);
      this.showSearchResults = this.searchResults.length > 0;
      // Keep right-side product grid in sync with search box.
      this.filteredProducts = this.searchResults;
    } catch (error) {
      console.error('Search error:', error);
      this.searchResults = [];
      this.showSearchResults = false;
    }
  }

  private restoreGridProductsByCurrentFilter(): void {
    if (this.selectedFilter === 'category' && this.selectedCategoryId) {
      const category = this.categories.find(c => c.id === this.selectedCategoryId);
      const categoryName = (category?.name || '').trim().toLowerCase();
      this.filteredProducts = this.allProducts.filter(p =>
        String(p?.category || '').trim().toLowerCase() === categoryName
      );
      return;
    }

    if (this.selectedFilter === 'collection' && this.selectedCollectionId) {
      const collection = this.collections.find(c => c.id === this.selectedCollectionId);
      this.filteredProducts = (collection && Array.isArray(collection.conditions))
        ? this.allProducts.filter(p => this.matchesCollection(p, collection))
        : [];
      return;
    }

    // For "all", and list modes ("categories"/"collections"), keep existing behavior.
    this.filteredProducts = this.selectedFilter === 'all' ? this.allProducts : [];
  }

  /** Parse size from barcode-style search (e.g. TESKUR-0014-3XL -> 3XL). Use when adding from search result click. */
  getPreferredSizeFromSearch(): string | undefined {
    const raw = (this.productSearch || '').replace(/[\r\n\t]+/g, '').trim().toUpperCase();
    if (!raw || !raw.includes('-')) return undefined;
    const sizePart = raw.substring(raw.lastIndexOf('-') + 1).trim();
    return sizePart || undefined;
  }

  addProductFromSearch(product: any, preferredSizeLabel?: string, preferredOptionId?: string): void {
    if (preferredOptionId && product._sizeOptions?.length) {
      const byId = product._sizeOptions.find((opt: SizeOption) => opt.id === preferredOptionId);
      let robustSetMatch: SizeOption | undefined;
      if (!byId) {
        const m = String(preferredOptionId).match(/^(cvset|set):([^:]*):?(.*)$/);
        if (m) {
          const kind = m[1];
          const vid = String(m[2] || '').trim();
          const labels = String(m[3] || '')
            .split('|')
            .map((x) => String(x || '').trim().toUpperCase())
            .filter(Boolean);
          const sortedLabels = [...labels].sort();
          robustSetMatch = product._sizeOptions.find((opt: SizeOption) => {
            if (kind === 'cvset' && !String(opt.id || '').startsWith(`cvset:${vid}:`)) return false;
            if (kind === 'set' && !String(opt.id || '').startsWith('set:')) return false;
            const optLabels = Array.isArray(opt.sizes)
              ? opt.sizes.map((x: string) => String(x || '').trim().toUpperCase()).filter(Boolean)
              : [];
            if (optLabels.length !== labels.length) return false;
            const sortedOpt = [...optLabels].sort();
            return sortedLabels.every((lb, i) => lb === sortedOpt[i]);
          });
        }
      }
      if (byId || robustSetMatch) {
        this.addProductToOrder(product, byId || robustSetMatch);
        this.productSearch = '';
        this.showSearchResults = false;
        this.productSearchInput?.nativeElement?.focus();
        return;
      }
    }
    const sizeLabel = preferredSizeLabel ?? this.getPreferredSizeFromSearch();
    let option: SizeOption | undefined;
    if (sizeLabel && product._sizeOptions?.length) {
      const preferredNorm = this.normalizeSizeLabel(sizeLabel);
      const match = (opt: SizeOption) =>
        this.normalizeSizeLabel(opt.label) === preferredNorm ||
        (opt.sizes?.some((s: string) => this.normalizeSizeLabel(s) === preferredNorm));
      // Prefer single-size option so scanned size (e.g. 3XL) adds that size, not a set
      option = product._sizeOptions.find((opt: SizeOption) => opt.type === 'single' && match(opt))
        || product._sizeOptions.find((opt: SizeOption) => opt.type === 'set' && match(opt))
        || product._sizeOptions.find((opt: SizeOption) => match(opt));
    }
    this.addProductToOrder(product, option);
    this.productSearch = '';
    this.showSearchResults = false;
    this.productSearchInput?.nativeElement?.focus();
  }

  /** Called when user presses Enter in search (e.g. after hardware barcode scan). */
  async onSearchEnter(event: Event): Promise<void> {
    const e = event as KeyboardEvent;
    if (e.key !== 'Enter') return;
    const code = this.productSearch.trim();
    if (!code) return;
    e.preventDefault();
    const result = await this.findProductByBarcodeOrSku(code);
    if (result?.product) {
      this.playScanBeep();
      this.addProductFromSearch(result.product, result.preferredSizeLabel, result.preferredOptionId);
      this.toast.show('Product added from scan', 'success');
    } else {
      this.searchProducts();
    }
  }

  /** Find product by barcode/SKU. Returns product + preferredSizeLabel when barcode is "baseSKU-Size" (e.g. TESKUR-0014-3XL). */
  async findProductByBarcodeOrSku(code: string): Promise<{ product: any; preferredSizeLabel?: string; preferredOptionId?: string } | null> {
    const raw = (code || '').replace(/[\r\n\t]+/g, '').trim();
    if (!this.storeId || !raw) return null;
    const normalized = raw.toUpperCase();
    const compact = normalized.replace(/[^A-Z0-9]/g, '');
    const optMatch = raw.match(/^QKOPT(?:~~|\|\|)(.+?)(?:~~|\|\|)(.+)$/i);
    if (optMatch) {
      const productId = String(optMatch[1] || '').trim();
      const encodedOpt = String(optMatch[2] || '').trim();
      if (productId && encodedOpt) {
        try {
          let preferredOptionId = encodedOpt;
          try {
            preferredOptionId = decodeURIComponent(encodedOpt);
          } catch {
            preferredOptionId = encodedOpt;
          }
          const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
          const productSnap = await getDoc(productRef);
          if (productSnap.exists()) {
            const product = this.attachSizeOptions({ id: productSnap.id, ...productSnap.data() });
            return { product, preferredOptionId };
          }
        } catch (e) {
          console.error('findProductByBarcodeOrSku option decode error', e);
        }
      }
    }
    const setScanMatch = normalized.match(/^(.+)-SET(?:-(.+))?$/i);
    if (setScanMatch) {
      const baseSku = String(setScanMatch[1] || '').trim();
      const labels = String(setScanMatch[2] || '')
        .split('-')
        .map((x) => String(x || '').trim().toUpperCase())
        .filter(Boolean);
      try {
        const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
        const skuQuery = query(productsRef, where('sku', '==', baseSku), limit(1));
        const skuSnap = await getDocs(skuQuery);
        if (!skuSnap.empty) {
          const d = skuSnap.docs[0];
          const product = this.attachSizeOptions({ id: d.id, ...d.data() });
          const setOptions: SizeOption[] = Array.isArray(product?._sizeOptions)
            ? product._sizeOptions.filter((o: SizeOption) => o.type === 'set')
            : [];
          if (setOptions.length) {
            const target = labels.length
              ? setOptions.find((opt: SizeOption) => {
                  const optLabels = (opt.sizes || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
                  if (optLabels.length !== labels.length) return false;
                  const a = [...optLabels].sort();
                  const b = [...labels].sort();
                  return a.every((v, i) => v === b[i]);
                }) || setOptions[0]
              : setOptions[0];
            if (target?.id) {
              return { product, preferredOptionId: target.id };
            }
          }
          return { product };
        }
      } catch (e) {
        console.error('findProductByBarcodeOrSku set-scan error', e);
      }
    }
    // Compact "SKUSET" / "SKUSETSML" scanner text (hyphens dropped by camera/scanner).
    const compactSetMatch = compact.match(/^([A-Z0-9]+)SET([A-Z0-9]*)$/);
    if (compactSetMatch) {
      const baseCompact = String(compactSetMatch[1] || '').trim();
      const local = this.allProducts.find((p: any) => {
        const skuCompact = String(p?.sku || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return skuCompact === baseCompact;
      });
      if (local) {
        const product = this.attachSizeOptions({ ...local });
        const setOptions: SizeOption[] = Array.isArray(product?._sizeOptions)
          ? product._sizeOptions.filter((o: SizeOption) => o.type === 'set')
          : [];
        if (setOptions.length) return { product, preferredOptionId: setOptions[0].id };
        return { product };
      }
    }

    const setMatch = raw.match(/^QKSET\|([^|]+)\|([^|]*)\|(.+)$/i);
    if (setMatch) {
      const baseSkuRaw = String(setMatch[1] || '').trim();
      const variantId = String(setMatch[2] || '').trim();
      const labels = String(setMatch[3] || '')
        .split(',')
        .map((x) => String(x || '').trim())
        .filter(Boolean);
      if (baseSkuRaw && labels.length) {
        try {
          const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
          const skuCandidates = [...new Set([baseSkuRaw, baseSkuRaw.toUpperCase(), baseSkuRaw.toLowerCase()])];
          for (const skuCandidate of skuCandidates) {
            const skuQuery = query(productsRef, where('sku', '==', skuCandidate), limit(1));
            const skuSnap = await getDocs(skuQuery);
            if (!skuSnap.empty) {
              const d = skuSnap.docs[0];
              const product = this.attachSizeOptions({ id: d.id, ...d.data() });
              const setKey = labels.join('|');
              const preferredOptionId = variantId ? `cvset:${variantId}:${setKey}` : `set:${setKey}`;
              return { product, preferredOptionId };
            }
          }
          const local = this.allProducts.find((p: any) => String(p?.sku || '').toUpperCase() === baseSkuRaw.toUpperCase());
          if (local) {
            const product = this.attachSizeOptions({ ...local });
            const setKey = labels.join('|');
            const preferredOptionId = variantId ? `cvset:${variantId}:${setKey}` : `set:${setKey}`;
            return { product, preferredOptionId };
          }
        } catch (e) {
          console.error('findProductByBarcodeOrSku set decode error', e);
        }
      }
    }
    // Try "baseSKU" + size first so we get preferredSizeLabel; then try full barcode as SKU
    const candidates: { sku: string; sizeLabel?: string }[] = [];
    if (normalized.includes('-')) {
      const baseSku = normalized.substring(0, normalized.lastIndexOf('-')).trim();
      const sizePart = normalized.substring(normalized.lastIndexOf('-') + 1).trim();
      if (baseSku) candidates.push({ sku: baseSku, sizeLabel: sizePart || undefined });
    }
    candidates.push({ sku: normalized });
    try {
      const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
      for (const { sku, sizeLabel } of candidates) {
        const skuQuery = query(productsRef, where('sku', '==', sku), limit(1));
        const skuSnap = await getDocs(skuQuery);
        if (!skuSnap.empty) {
          const d = skuSnap.docs[0];
          const product = this.attachSizeOptions({ id: d.id, ...d.data() });
          return { product, preferredSizeLabel: sizeLabel };
        }
      }
      const barcodeQuery = query(productsRef, where('barcode', '==', raw), limit(1));
      const barcodeSnap = await getDocs(barcodeQuery);
      if (!barcodeSnap.empty) {
        const d = barcodeSnap.docs[0];
        const product = this.attachSizeOptions({ id: d.id, ...d.data() });
        return { product };
      }
      // Final fuzzy fallback from already loaded product list for imperfect scans.
      const localFallback = this.allProducts.find((p: any) => {
        const sku = String(p?.sku || '').toUpperCase();
        const skuCompact = sku.replace(/[^A-Z0-9]/g, '');
        if (!skuCompact || compact.length < 5) return false;
        return compact === skuCompact || compact.endsWith(skuCompact) || skuCompact.endsWith(compact);
      });
      if (localFallback) {
        const product = this.attachSizeOptions({ ...localFallback });
        const wantsSet = compact.includes('SET');
        if (wantsSet) {
          const setOptions: SizeOption[] = Array.isArray(product?._sizeOptions)
            ? product._sizeOptions.filter((o: SizeOption) => o.type === 'set')
            : [];
          if (setOptions.length) return { product, preferredOptionId: setOptions[0].id };
        }
        return { product };
      }
    } catch (e) {
      console.error('findProductByBarcodeOrSku error', e);
    }
    return null;
  }

  openBarcodeScanner(): void {
    this.showBarcodeScanner = true;
    this.barcodeScanError = '';
    this.barcodeScannerUnsupported = false;
    this.barcodeScanHandled = false;
    this.useHtml5Scanner = false;
    setTimeout(() => void this.beginPosBarcodeScanning(), 200);
  }

  closeBarcodeScanner(): void {
    void this.stopAllBarcodeScanning();
    this.showBarcodeScanner = false;
    this.barcodeScanError = '';
    this.useHtml5Scanner = false;
    this.productSearchInput?.nativeElement?.focus();
  }

  private async beginPosBarcodeScanning(): Promise<void> {
    if (!this.showBarcodeScanner) return;
    const win = window as any;
    if (typeof win.BarcodeDetector === 'function') {
      await this.tryPosNativeBarcodeScanner();
    } else {
      this.useHtml5Scanner = true;
      this.cdr.detectChanges();
      setTimeout(() => void this.tryPosHtml5BarcodeScanner(), 0);
    }
  }

  private async getPosVideoStreamPreferRear(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera not supported in this browser');
    }
    const attempts: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'environment' } } },
      { video: { facingMode: 'environment' } },
      { video: { facingMode: { ideal: 'user' } } },
      { video: { facingMode: 'user' } },
      { video: true },
    ];
    let lastErr: any = null;
    for (const c of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(c);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Could not open camera');
  }

  private async tryPosNativeBarcodeScanner(): Promise<void> {
    const win = window as any;
    const video = this.barcodeVideo?.nativeElement;
    if (!video) {
      this.fallbackPosToHtml5();
      return;
    }
    try {
      this.barcodeDetector = new win.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar', 'qr_code'],
      });
      this.barcodeStream = await this.getPosVideoStreamPreferRear();
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = this.barcodeStream;
      await video.play();
      this.detectBarcodeLoop(video);
    } catch (e: any) {
      console.error('Barcode camera error', e);
      this.stopPosNativeBarcodeOnly();
      this.fallbackPosToHtml5();
    }
  }

  private fallbackPosToHtml5(): void {
    if (!this.showBarcodeScanner) return;
    this.useHtml5Scanner = true;
    this.cdr.detectChanges();
    setTimeout(() => void this.tryPosHtml5BarcodeScanner(), 0);
  }

  private stopPosNativeBarcodeOnly(): void {
    if (this.barcodeScanRaf != null) {
      cancelAnimationFrame(this.barcodeScanRaf);
      this.barcodeScanRaf = null;
    }
    this.barcodeDetector = null;
    if (this.barcodeStream) {
      this.barcodeStream.getTracks().forEach((t) => t.stop());
      this.barcodeStream = null;
    }
    const video = this.barcodeVideo?.nativeElement;
    if (video && video.srcObject) {
      video.srcObject = null;
    }
  }

  private async tryPosHtml5BarcodeScanner(): Promise<void> {
    if (!this.showBarcodeScanner || this.barcodeScanHandled) return;
    const mount = document.getElementById('pos-barcode-reader');
    if (!mount) {
      this.barcodeScanError = 'Scanner not ready — close and open again.';
      return;
    }
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      const formats = [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODABAR,
      ];
      await this.stopPosHtml5Only();
      this.html5QrCode = new Html5Qrcode('pos-barcode-reader', {
        verbose: false,
        formatsToSupport: formats,
        useBarCodeDetectorIfSupported: true,
      });
      const config = { fps: 10, qrbox: { width: 280, height: 200 } };
      const onOk = (text: string) => {
        void this.onBarcodeScanned(text);
      };
      const onFail = () => {};
      try {
        await this.html5QrCode.start({ facingMode: 'environment' }, config, onOk, onFail);
      } catch {
        try {
          await this.html5QrCode.start({ facingMode: 'user' }, config, onOk, onFail);
        } catch {
          const cams = await Html5Qrcode.getCameras();
          if (!cams?.length) throw new Error('No camera found');
          await this.html5QrCode.start(cams[0].id, config, onOk, onFail);
        }
      }
    } catch (e: any) {
      console.error('Html5Qrcode error', e);
      this.barcodeScanError =
        e?.message ||
        'Camera scan failed. Use HTTPS, allow camera, or type / USB-scan in the search box.';
      this.barcodeScannerUnsupported = true;
      await this.stopPosHtml5Only();
    }
  }

  private async stopPosHtml5Only(): Promise<void> {
    if (!this.html5QrCode) return;
    try {
      await this.html5QrCode.stop();
    } catch {
      /* not running */
    }
    try {
      this.html5QrCode.clear();
    } catch {
      /* ignore */
    }
    this.html5QrCode = null;
  }

  private async stopAllBarcodeScanning(): Promise<void> {
    this.stopPosNativeBarcodeOnly();
    await this.stopPosHtml5Only();
  }

  private detectBarcodeLoop(video: HTMLVideoElement): void {
    if (!this.showBarcodeScanner || !this.barcodeDetector || !video.srcObject) return;
    this.barcodeDetector.detect(video).then((codes: any[]) => {
      if (codes && codes.length > 0 && codes[0].rawValue) {
        this.onBarcodeScanned(codes[0].rawValue);
        return;
      }
      this.barcodeScanRaf = requestAnimationFrame(() => this.detectBarcodeLoop(video));
    }).catch(() => {
      this.barcodeScanRaf = requestAnimationFrame(() => this.detectBarcodeLoop(video));
    });
  }

  /** Play a short beep on scan (like physical barcode scanner). */
  private playScanBeep(): void {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 2400;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.1);
    } catch (_) {}
  }

  private async onBarcodeScanned(code: string): Promise<void> {
    const raw = String(code || '').trim();
    if (!raw || this.barcodeScanHandled) return;
    this.barcodeScanHandled = true;
    this.playScanBeep();
    await this.stopAllBarcodeScanning();
    const result = await this.findProductByBarcodeOrSku(raw);
    if (result?.product) {
      this.addProductFromSearch(result.product, result.preferredSizeLabel, result.preferredOptionId);
      this.toast.show('Product added from scan', 'success');
    } else {
      this.toast.show('Product not found for barcode: ' + raw, 'error');
      this.showBarcodeScanner = false;
      return;
    }
    this.closeBarcodeScanner();
  }

  private buildSizeOptions(product: any): SizeOption[] {
    if (product.useColorVariants && Array.isArray(product.colorVariants) && product.colorVariants.length) {
      return this.buildColorVariantSizeOptions(product);
    }
    const rows = Array.isArray(product.sizes) ? product.sizes : [];
    const basePrice = Number(product.price ?? 0);
    let active = rows.filter((s: any) => Number(s?.inventory ?? 0) > 0);
    if (!active.length) active = rows;
    const sorted = [...active].sort(
      (a: any, b: any) => this.getSizeIndex(a.label) - this.getSizeIndex(b.label)
    );

    const minSetLength = 3;
    const sets: string[][] = [];
    
    // Check for explicitly configured sets first
    if (product.setConfig?.enabled && Array.isArray(product.setConfig.setLabels) && product.setConfig.setLabels.length > 0) {
      // Use configured set labels
      const configuredLabels = product.setConfig.setLabels.filter((lbl: string) => 
        sorted.some((s: any) => s.label === lbl)
      );
      if (configuredLabels.length > 0) {
        sets.push(configuredLabels);
      }
    } else {
      // Fallback to automatic run detection
      let run: string[] = [];
      for (let i = 0; i < sorted.length; i++) {
        const label = sorted[i].label;
        if (!label) continue;
        const idx = this.getSizeIndex(label);
        const prevIdx = run.length ? this.getSizeIndex(run[run.length - 1]) : null;
        if (!run.length || (idx !== Number.MAX_SAFE_INTEGER && prevIdx !== null && idx === prevIdx + 1)) {
          run.push(label);
        } else {
          if (run.length >= minSetLength) sets.push([...run]);
          run = [label];
        }
      }
      if (run.length >= minSetLength) sets.push([...run]);
    }

    const options: SizeOption[] = [];
    const used = new Set<string>();

    const findPrice = (label: string) => {
      const match = rows.find((s: any) => s.label === label);
      return Number(match?.price ?? basePrice);
    };

    // MANUFACTURER only: Show either sets OR free sizes (mark set sizes as used so they don't show individually).
    // RETAILER and WHOLESALER (and any other type): Show both sets AND all free/individual sizes, same as retailer.
    const isManufacturer = this.storeType === 'manufacturer';
    const showSetsWithFreeSizes = !isManufacturer;

    // First, add all sets
    sets.forEach((labels, idx) => {
      let price = labels.reduce((sum, lbl) => sum + findPrice(lbl), 0);
      
      // If product has setConfig enabled and a pricePerSet is provided, use it
      if (product.setConfig?.enabled && product.setConfig?.pricePerSet > 0) {
        price = Number(product.setConfig.pricePerSet);
      }
      
      options.push({
        id: `set-${labels.join('|')}-${idx}`,
        label: labels.length > 1 ? `${labels[0]}-${labels[labels.length - 1]}` : labels[0],
        type: 'set',
        sizes: labels,
        price
      });

      // Only for manufacturer: Mark set sizes as used so they don't show as individual options
      // For retailer/wholesaler: Don't mark as used — show sets + all free sizes
      if (isManufacturer) {
        labels.forEach(lbl => used.add(lbl));
      }
    });

    // Then add free/individual sizes
    // For retailer/wholesaler: Show all sizes (even those in sets)
    // For manufacturer: Show only sizes not in any set
    sorted.forEach((size: any, idx: number) => {
      const label = size.label;
      if (!label || used.has(label)) return;
      
      options.push({
        id: `single-${label}-${idx}`,
        label,
        type: 'single',
        sizes: [label],
        price: Number(size.price ?? basePrice)
      });
    });

    // If no options found, add all sizes as single options
    if (!options.length) {
      rows.forEach((size: any, idx: number) => {
        const label = size?.label || `Size-${idx + 1}`;
        options.push({
          id: `single-${label}-${idx}`,
          label,
          type: 'single',
          sizes: [label],
          price: Number(size?.price ?? basePrice)
        });
      });
    }

    return options;
  }

 private buildColorVariantSizeOptions(product: any): SizeOption[] {
  const options: SizeOption[] = [];
  const isManufacturer = this.storeType === 'manufacturer';

  for (const v of product.colorVariants as any[]) {
    const variantCfg =
      v.setConfig?.enabled &&
      Array.isArray(v.setConfig?.setLabels) &&
      v.setConfig.setLabels.length >= 3
        ? v.setConfig
        : product.setConfig?.enabled &&
            Array.isArray(product.setConfig?.setLabels) &&
            product.setConfig.setLabels.length >= 3
          ? product.setConfig
          : null;
    const configuredSetLabels: string[] =
      variantCfg && Array.isArray(variantCfg.setLabels) ? [...variantCfg.setLabels] : [];

    const rows = Array.isArray(v?.sizes) ? v.sizes : [];
    let active = rows.filter((s: any) => Number(s?.inventory ?? 0) > 0);
    if (!active.length) active = rows;
    const sorted = [...active].sort(
      (a: any, b: any) => this.getSizeIndex(a.label) - this.getSizeIndex(b.label)
    );

    const used = new Set<string>();

    if (configuredSetLabels.length && v.id) {
      const allPresent = configuredSetLabels.every((lbl) => rows.some((s: any) => s.label === lbl));
      if (allPresent) {
        let price = configuredSetLabels.reduce(
          (sum, lbl) => sum + this.resolveSizePriceForCurrentLocation(product, lbl, String(v.id)),
          0
        );
        if (variantCfg?.pricePerSet > 0) {
          price = Number(variantCfg.pricePerSet);
        }
        const color = (v.color || '').trim() || 'Color';
        options.push({
          id: `cvset:${v.id}:${configuredSetLabels.join('|')}`,
          label: `${color} · Set ${configuredSetLabels[0]}–${configuredSetLabels[configuredSetLabels.length - 1]}`,
          type: 'set',
          sizes: [...configuredSetLabels],
          price,
          variantId: String(v.id),
          color
        });
        if (isManufacturer) {
          configuredSetLabels.forEach((lbl) => used.add(lbl));
        }
      }
    }

    sorted.forEach((size: any) => {
      const label = size.label;
      if (!label || !v.id || used.has(label)) return;
      const color = (v.color || '').trim() || 'Color';
      options.push({
        id: variantStockKey(String(v.id), String(label)),
        label: `${color} · ${label}`,
        type: 'single',
        sizes: [label],
        price: this.resolveSizePriceForCurrentLocation(product, label, String(v.id)),
        variantId: String(v.id),
        color
      });
    });
  }
  return options;
}
  private getSelectedOption(item: OrderItem): SizeOption | undefined {
    return item.sizeOptions.find(option => option.id === item.selectedOptionId);
  }

  /**
   * Actual size keys from the product line (single or set). Passed to the GST invoice so
   * the grid shows one column per real size instead of a single "S–2XL" cell from the option label.
   */
  private invoiceLineSizeTokens(option: SizeOption | undefined): string[] | undefined {
    if (!option?.sizes?.length) return undefined;
    const tokens = option.sizes.map((s) => String(s).trim()).filter(Boolean);
    return tokens.length ? tokens : undefined;
  }

  /**
   * Manufacturer tax invoice COLOR column — same rules as Orders view-order (variant vs single-color product).
   */
  private resolvePosInvoiceItemColor(item: OrderItem): string {
    const option = this.getSelectedOption(item);
    const fromOption = String(option?.color || '').trim();
    if (fromOption) return fromOption;
    const vid = String(option?.variantId || '').trim();
    const product = item.originalProduct;
    if (vid && product?.useColorVariants && Array.isArray(product.colorVariants)) {
      const v = product.colorVariants.find((x: any) => String(x?.id) === vid);
      if (v) {
        return String(v.colorName || v.name || v.label || v.color || '').trim();
      }
    }
    if (product && !product.useColorVariants && String(product.color || '').trim()) {
      return String(product.color).trim();
    }
    return '';
  }

  /** Display label for the selected size in order (no dropdown – size is fixed from barcode/card). */
  getSelectedSizeLabel(item: OrderItem): string {
    const option = this.getSelectedOption(item);
    return option?.label ?? '—';
  }

  /**
   * For set lines: total piece count = sets × sizes in set (no per-size breakdown in UI).
   */
  getSetTotalsSummary(item: OrderItem): { sets: number; piecesPerSet: number; totalPieces: number } | null {
    const option = this.getSelectedOption(item);
    if (!option || option.type !== 'set' || !Array.isArray(option.sizes) || option.sizes.length === 0) {
      return null;
    }
    const sets = Math.max(0, Number(item.qty || 0));
    const piecesPerSet = option.sizes.length;
    return {
      sets,
      piecesPerSet,
      totalPieces: sets * piecesPerSet
    };
  }

  hasSetLineItems(): boolean {
    return this.orderItems.some((item) => this.getSetTotalsSummary(item) !== null);
  }

  /** Sum of (sets × sizes in set) across every set line in the cart — one figure for all complete sets. */
  getGrandTotalPiecesForAllSetLines(): number {
    let sum = 0;
    for (const item of this.orderItems) {
      const s = this.getSetTotalsSummary(item);
      if (s) sum += s.totalPieces;
    }
    return sum;
  }

  onSizeOptionChange(item: OrderItem): void {
    const option = this.getSelectedOption(item);
    if (!option) return;
    
    // Update price
    item.price = option.price;
    
    // Update available inventory for new size
    if (item.originalProduct) {
      item.availableInventory = this.getAvailableInventory(item.originalProduct, option);
    }
    
    item.total = item.price * item.qty;
    this.calculateTotals();
  }

  addProductWithOption(event: MouseEvent, product: any, option: SizeOption): void {
    event.stopPropagation();
    this.addProductToOrder(product, option);
  }

  openSizePicker(event: Event, product: any): void {
    event.stopPropagation();
    this.sizePickerProduct = product;
  }

  closeSizePicker(): void {
    this.sizePickerProduct = null;
  }

  selectSizeAndAdd(option: SizeOption): void {
    if (!this.sizePickerProduct) return;
    this.addProductToOrder(this.sizePickerProduct, option);
    this.toast.show('Added to order', 'success');
    this.closeSizePicker();
  }

  addProductToOrder(product: any, selectedOption?: SizeOption): void {
    const enrichedProduct = this.attachSizeOptions(product);
    const sizeOptions = enrichedProduct._sizeOptions || [];
    if (!sizeOptions.length) {
      this.toast.show('Product out of stock', 'error');
      return;
    }
    const defaultOption = selectedOption
      ? sizeOptions.find((opt: SizeOption) => opt.id === selectedOption.id) || sizeOptions[0]
      : sizeOptions[0];
    const price = defaultOption.price ?? product.price ?? 0;
    
    // Calculate available inventory for selected option
    const availableInventory = this.getAvailableInventory(product, defaultOption);
    
    // Check if same product with same size already exists
    const existingItem = this.orderItems.find(
      item => item.productId === product.id && item.selectedOptionId === defaultOption.id
    );

    if (existingItem) {
      const newQty = existingItem.qty + 1;
      if (availableInventory !== undefined && newQty > availableInventory) {
        const extra = newQty - availableInventory;
        this.toast.show(`Warning: ${extra} qty will go in minus stock for this size.`, 'info');
      }
      existingItem.qty = newQty;
      existingItem.total = existingItem.price * existingItem.qty;
      existingItem.availableInventory = availableInventory;
    } else {
      let photo = product.photos?.[0] || '';
      if (defaultOption.variantId && Array.isArray(product.colorVariants)) {
        const v = product.colorVariants.find((x: any) => String(x.id) === String(defaultOption.variantId));
        if (v?.photos?.[0]) photo = v.photos[0];
      }
      this.orderItems.push({
        productId: product.id,
        name: product.name || 'Unknown',
        sku: product.sku || '',
        sizeOptions,
        selectedOptionId: defaultOption.id,
        qty: 1,
        price: price,
        total: price,
        photo,
        availableInventory: availableInventory,
        originalProduct: product
      });
    }

    this.calculateTotals();
  }

  private getAvailableInventory(product: any, option: SizeOption): number | undefined {
    const locId = this.userLocationId || this.selectedLocation?.id || 'primary';
    const isMain = locId === 'primary';
    const locStock = (!isMain && product.locationStock && typeof product.locationStock === 'object') ? (product.locationStock[locId] || {}) : {};

    const hasVariant = !!(option.variantId && product.useColorVariants && Array.isArray(product.colorVariants));
    if (!hasVariant && (!product.sizes || !Array.isArray(product.sizes))) {
      return undefined;
    }

    if (hasVariant) {
      const v = product.colorVariants.find((x: any) => String(x.id) === String(option.variantId));
      if (!v) return undefined;
      const labels =
        option.type === 'set' && Array.isArray(option.sizes) && option.sizes.length
          ? option.sizes.map((x: string) => String(x))
          : option.sizes?.[0]
            ? [String(option.sizes[0])]
            : [];
      if (!labels.length) return undefined;
      let minInventory: number | undefined;
      for (const label of labels) {
        const row = v.sizes?.find((s: any) => s.label === label);
        const mainInv = Number(row?.inventory ?? 0);
        const inv = isMain ? mainInv : Number(locStock[variantStockKey(String(option.variantId), String(label))] || 0);
        if (minInventory === undefined || inv < minInventory) minInventory = inv;
      }
      return minInventory;
    }

    if (option.type === 'set') {
      // For sets, take minimum inventory of all sizes in the set
      let minInventory: number | undefined = undefined;
      for (const sizeLabel of option.sizes) {
        const inv = isMain
          ? Number((product.sizes.find((s: any) => s.label === sizeLabel)?.inventory) || 0)
          : Number(locStock[sizeLabel] || 0);
        if (!isNaN(inv)) {
          if (minInventory === undefined || inv < minInventory) {
            minInventory = inv;
          }
        }
      }
      return minInventory;
    } else {
      // For single size
      const label = option.label || (option.sizes && option.sizes[0]) || '';
      return isMain
        ? Number((product.sizes.find((s: any) => s.label === label)?.inventory) || 0)
        : Number(locStock[label] || 0);
    }

    return undefined; // No inventory tracking for this size
  }

private resolveSizePriceForCurrentLocation(
  product: any,
  sizeLabel: string,
  variantId?: string
): number {
  const locId = this.selectedLocation?.id || null;
  const anyP = product as any;

  if (locId && locId !== 'primary' && anyP.locationPrices?.[locId]) {
    const key = variantId
      ? variantStockKey(String(variantId), String(sizeLabel))
      : sizeLabel;
    const override = anyP.locationPrices[locId][key];
    if (override !== undefined && Number(override) > 0) return Number(override);
  }

  if (variantId && Array.isArray(anyP.colorVariants)) {
    const v = anyP.colorVariants.find((x: any) => String(x.id) === String(variantId));
    const s = (v?.sizes || []).find((x: any) => x.label === sizeLabel);
    return Number(s?.price ?? anyP.price ?? 0);
  }

  const s = (anyP.sizes || []).find((x: any) => x.label === sizeLabel);
  return Number(s?.price ?? anyP.price ?? 0);
}



  updateQuantity(item: OrderItem, change: number): void {
    const newQty = Math.max(1, item.qty + change);
    if (item.availableInventory !== undefined && newQty > item.availableInventory) {
      const extra = newQty - item.availableInventory;
      this.toast.show(`Warning: ${extra} qty will go in minus stock for this size.`, 'info');
    }
    
    item.qty = newQty;
    item.total = item.price * item.qty;
    this.calculateTotals();
  }

  onQuantityChange(item: OrderItem, newQtyStr: string): void {
    const newQty = parseInt(newQtyStr, 10);
    
    // Handle invalid input
    if (isNaN(newQty) || newQty < 1) {
      // Reset to 1 if invalid - will be corrected on blur
      item.qty = newQtyStr === '' || isNaN(newQty) ? 1 : Math.max(1, newQty);
      item.total = item.price * item.qty;
      this.calculateTotals();
      return;
    }

    // Allow typing even if it exceeds inventory - validation happens on blur
    // This allows user to see what they're typing
    item.qty = newQty;
    item.total = item.price * item.qty;
    this.calculateTotals();
  }

  onQuantityBlur(item: OrderItem, event?: Event): void {
    // Ensure minimum quantity is 1
    if (item.qty < 1) {
      item.qty = 1;
      item.total = item.price * item.qty;
      this.calculateTotals();
    }

    // In manufacturer POS we allow backorders (minus stock). Warn, don't block.
    if (item.availableInventory !== undefined && item.qty > item.availableInventory) {
      const extra = item.qty - item.availableInventory;
      this.toast.show(`Warning: ${extra} qty will go in minus stock for this size.`, 'info');
    }
  }

  /**
   * Check if any item in the order has quantity exceeding available inventory
   */
  hasOutOfStockItems(): boolean {
    return this.orderItems.some(item => {
      if (item.availableInventory === undefined) return false; // No inventory tracking
      return item.qty > item.availableInventory;
    });
  }

  /**
   * Get list of items that are out of stock
   */
  getOutOfStockItems(): OrderItem[] {
    return this.orderItems.filter(item => {
      if (item.availableInventory === undefined) return false;
      return item.qty > item.availableInventory;
    });
  }

  removeItem(item: OrderItem): void {
    this.orderItems = this.orderItems.filter(i => i !== item);
    this.calculateTotals();
  }

  // ==================== Categories & Collections ====================
  async loadCategories(): Promise<void> {
    try {
      const catRef = collection(this.firestore, `stores/${this.storeId}/category`);
      const snap = await getDocs(catRef);
      this.categories = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
    } catch (error) {
      console.error('Error loading categories:', error);
    }
  }

  async loadCollections(): Promise<void> {
    try {
      const colRef = collection(this.firestore, `stores/${this.storeId}/collections`);
      const snap = await getDocs(colRef);
      this.collections = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
    } catch (error) {
      console.error('Error loading collections:', error);
    }
  }

  filterByCategories(): void {
    this.selectedFilter = 'categories';
    this.selectedCategoryId = null;
    this.selectedCollectionId = null;
    // Show categories list - no products yet
    this.filteredProducts = [];
  }

  filterByCollections(): void {
    this.selectedFilter = 'collections';
    this.selectedCategoryId = null;
    this.selectedCollectionId = null;
    // Show collections list - no products yet
    this.filteredProducts = [];
  }

  showAllProducts(): void {
    this.selectedFilter = 'all';
    this.selectedCategoryId = null;
    this.selectedCollectionId = null;
    this.filteredProducts = this.allProducts;
  }

  selectCategory(categoryId: string): void {
    this.selectedFilter = 'category';
    this.selectedCategoryId = categoryId;
    this.selectedCollectionId = null;
    // Find category name
    const category = this.categories.find(c => c.id === categoryId);
    const categoryName = category?.name || '';
    
    // Filter products by category name (products store category as name string)
    this.filteredProducts = this.allProducts.filter(p => {
      if (!p.category) return false;
      const productCategory = String(p.category || '').trim().toLowerCase();
      const searchCategory = categoryName.trim().toLowerCase();
      return productCategory === searchCategory;
    });
  }

  selectCollection(collectionId: string): void {
    this.selectedFilter = 'collection';
    this.selectedCollectionId = collectionId;
    this.selectedCategoryId = null;
    // Find the collection
    const collection = this.collections.find(c => c.id === collectionId);
    if (!collection || !collection.conditions || !Array.isArray(collection.conditions)) {
      this.filteredProducts = [];
      return;
    }
    
    // Filter products based on collection conditions
    this.filteredProducts = this.allProducts.filter(p => this.matchesCollection(p, collection));
  }

  private matchesCollection(product: any, collection: any): boolean {
    if (!collection.conditions || !Array.isArray(collection.conditions) || collection.conditions.length === 0) {
      return false;
    }

    const simpleStringFields = ['color', 'fabric', 'category', 'fit', 'neckline', 'sleeveType', 'pattern'];

    const checks = collection.conditions.map((cond: any) => {
      const field = cond.field;
      const op = cond.operator;
      const val = cond.value;
      const productValue = product[field];

      // Tags (Array includes)
      if (field === 'tags') {
        const tags: string[] = Array.isArray(product.tags) ? product.tags.map((t: string) => t.toLowerCase()) : [];
        const condValueLower = String(val || '').trim().toLowerCase();
        if (op === 'includes') return !!condValueLower && tags.includes(condValueLower);
        if (op === 'not-includes') return !!condValueLower && !tags.includes(condValueLower);
        return false;
      }

      // Price (Numeric comparison)
      if (field === 'price') {
        const num = Number(val);
        if (Number.isNaN(num)) return false;
        const price = Number(product.price ?? 0);
        if (op === '>') return price > num;
        if (op === '<') return price < num;
        if (op === '=') return price === num;
        return false;
      }

      // Simple String Match
      if (simpleStringFields.includes(field)) {
        const prodVal = String(productValue || '').trim().toLowerCase();
        const checkVal = String(val || '').trim().toLowerCase();
        return op === 'equals' ? prodVal === checkVal : prodVal !== checkVal;
      }

      return false;
    });

    return (collection.matchType === 'all') ? checks.every(Boolean) : checks.some(Boolean);
  }

  getCategoryImage(category: any): string {
    if (category.photos && Array.isArray(category.photos) && category.photos.length > 0) {
      return category.photos[0];
    }
    if (category.image_url) {
      return category.image_url;
    }
    if (category.image) {
      return category.image;
    }
    return '/assets/placeholder.png';
  }

  getCollectionImage(collection: any): string {
    if (collection.photos && Array.isArray(collection.photos) && collection.photos.length > 0) {
      return collection.photos[0];
    }
    if (collection.image_url) {
      return collection.image_url;
    }
    if (collection.image) {
      return collection.image;
    }
    return '/assets/placeholder.png';
  }

  /** Display name for collection: backend uses `title`, fallback to `name` then `id`. */
  getCollectionDisplayName(collection: any): string {
    if (!collection) return '';
    return (collection.title || collection.name || collection.id || '').toString().trim() || 'Untitled';
  }

  /** Display name for category: prefer name/title, fallback to id. */
  getCategoryDisplayName(category: any): string {
    if (!category) return '';
    return (category.name || category.title || category.id || '').toString().trim() || 'Untitled';
  }

  // ==================== Totals Calculation ====================
  calculateTotals(): void {
    let subtotal = 0;
    let totalTax = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let grossTotal = 0;

    const isGstInvoice = this.invoiceFormat === 'format1';
    
    // Get store state and customer state for GST split calculation
    const storeState = this.storeProfile?.state || this.storeInfo?.state || '';
    const customerState = this.selectedCustomer?.state || '';

    for (const item of this.orderItems) {
      const option = this.getSelectedOption(item);
      const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
      
      // Pass states to calculateGstComponents for proper CGST/SGST/IGST split
      const itemGst = isGstInvoice 
        ? calculateGstComponents(item.total, item.price, this.pricingMode, pieceCount, storeState, customerState)
        : { baseAmount: item.total, gstAmount: 0, totalWithGst: item.total, rate: 0, cgst: 0, sgst: 0, igst: 0 };
      
      if (this.pricingMode === 'inclusive') {
        subtotal += itemGst.baseAmount;
        totalTax += itemGst.gstAmount || 0;
        totalCgst += itemGst.cgst || 0;
        totalSgst += itemGst.sgst || 0;
        totalIgst += itemGst.igst || 0;
        grossTotal += item.total;
      } else {
        subtotal += item.total; // total is base in exclusive
        totalTax += itemGst.gstAmount || 0;
        totalCgst += itemGst.cgst || 0;
        totalSgst += itemGst.sgst || 0;
        totalIgst += itemGst.igst || 0;
        grossTotal += (itemGst.totalWithGst || item.total);
      }
    }

    this.totals.subtotal = Math.round(subtotal * 100) / 100;
    this.totals.tax = Math.round(totalTax * 100) / 100;
    this.totals.cgst = Math.round(totalCgst * 100) / 100;
    this.totals.sgst = Math.round(totalSgst * 100) / 100;
    this.totals.igst = Math.round(totalIgst * 100) / 100;

    // Shipping: store tiers (auto) or cashier-entered manual amount
    let autoShipping = 0;
    if (this.shippingSettings?.enabled) {
      const tiers = this.shippingSettings.tiers || [];

      const subtotalForShipping = this.pricingMode === 'inclusive' ? grossTotal : this.totals.subtotal;

      for (const tier of tiers) {
        if (subtotalForShipping >= tier.min && (!tier.max || subtotalForShipping <= tier.max)) {
          autoShipping = tier.rate || 0;
          break;
        }
      }

      if (autoShipping === 0 && this.shippingSettings.applyDefaultIfNoTier) {
        autoShipping = this.shippingSettings.defaultRate || 0;
      }
    }

    if (this.shippingManualOverride) {
      const m = Number(this.manualShippingCharge);
      this.totals.shipping = Math.max(0, Math.round((Number.isFinite(m) ? m : 0) * 100) / 100);
    } else {
      this.totals.shipping = autoShipping;
      this.syncingShippingFromTotals = true;
      this.manualShippingCharge = this.totals.shipping;
      Promise.resolve().then(() => {
        this.syncingShippingFromTotals = false;
      });
    }

    // Total before discount
    const totalBeforeDiscount = Math.round((subtotal + totalTax + this.totals.shipping) * 100) / 100;

    // Discount (percentage of total before discount, or fixed amount)
    let discountAmount = 0;
    if (this.discountType && this.discountValue != null && this.discountValue > 0) {
      if (this.discountType === 'percentage') {
        discountAmount = Math.round((totalBeforeDiscount * Math.min(100, this.discountValue) / 100) * 100) / 100;
      } else {
        discountAmount = Math.round(Math.min(totalBeforeDiscount, this.discountValue) * 100) / 100;
      }
    }
    this.totals.discount = discountAmount;
    this.totals.total = Math.round((totalBeforeDiscount - discountAmount) * 100) / 100;

    this.recalculateCreditNoteAdjustment();
    if (this.showPaymentModal) {
      this.calculateChange();
    }
  }

  /** User edited shipping in POS — lock to manual until "Auto" is used */
  onManualShippingChange(): void {
    if (this.syncingShippingFromTotals) return;
    this.shippingManualOverride = true;
    const m = Number(this.manualShippingCharge);
    this.manualShippingCharge = Math.max(0, Math.round((Number.isFinite(m) ? m : 0) * 100) / 100);
    this.calculateTotals();
  }

  /** Restore tier-based shipping from store settings (when enabled) */
  resetShippingToAuto(): void {
    this.shippingManualOverride = false;
    this.calculateTotals();
  }

  private resetPosShippingFields(): void {
    this.shippingManualOverride = false;
    this.manualShippingCharge = 0;
  }

  calculateCGST(): number {
    // Use calculated CGST from totals (already calculated in calculateTotals)
    return this.totals.cgst || 0;
  }

  calculateSGST(): number {
    // Use calculated SGST from totals (already calculated in calculateTotals)
    return this.totals.sgst || 0;
  }

  calculateIGST(): number {
    // Use calculated IGST from totals (already calculated in calculateTotals)
    return this.totals.igst || 0;
  }

  getPayableTotal(): number {
    return Math.max(0, this.totals.total - this.creditNoteDeduction);
  }

  private recalculateCreditNoteAdjustment(): void {
    if (this.appliedCreditNotes.length === 0) {
      this.creditNoteDeduction = 0;
      return;
    }
    
    let remainingTotal = this.totals.total;
    let totalDeduction = 0;
    
    // Calculate deduction for each credit note, respecting order
    for (const note of this.appliedCreditNotes) {
      const availableAmount = Number(note.amount || 0);
      const noteDeduction = Math.min(availableAmount, remainingTotal);
      note.deductionAmount = noteDeduction;
      totalDeduction += noteDeduction;
      remainingTotal = Math.max(0, remainingTotal - noteDeduction);
    }
    
    this.creditNoteDeduction = totalDeduction;
    
    // Remove notes with zero deduction
    this.appliedCreditNotes = this.appliedCreditNotes.filter(note => note.deductionAmount > 0);
  }

  async applyCreditNote(): Promise<void> {
    if (!this.selectedCustomer) {
      this.toast.show('Select a customer first', 'error');
      return;
    }
    const noteId = this.creditNoteInput.trim().toUpperCase();
    if (!noteId) {
      this.creditNoteError = 'Enter credit note number';
      return;
    }

    // Check if credit note is already applied
    if (this.appliedCreditNotes.some(note => note.id === noteId)) {
      this.creditNoteError = 'Credit note already applied';
      return;
    }

    try {
      this.creditNoteLookupLoading = true;
      this.creditNoteError = '';
      const noteResult = await this.fetchCreditNoteDetails(noteId);
      if (!noteResult) {
        this.creditNoteError = 'Credit note not found';
        return;
      }
      const { noteData, noteRef } = noteResult;

      const newNote = {
        id: noteId,
        refPath: noteRef.path,
        deductionAmount: 0,
        ...noteData
      };
      
      this.appliedCreditNotes.push(newNote);
      this.creditNoteInput = '';
      this.recalculateCreditNoteAdjustment();
      this.calculateChange();
      this.toast.show(`Credit note ${noteId} applied`, 'success');
    } catch (error) {
      console.error('Credit note lookup failed:', error);
      this.creditNoteError = 'Unable to apply credit note';
    } finally {
      this.creditNoteLookupLoading = false;
    }
  }

  removeCreditNote(index?: number): void {
    if (index !== undefined && index >= 0 && index < this.appliedCreditNotes.length) {
      this.appliedCreditNotes.splice(index, 1);
    } else {
      // Remove all if no index provided (backward compatibility)
      this.appliedCreditNotes = [];
    }
    this.creditNoteInput = '';
    this.recalculateCreditNoteAdjustment();
    this.creditNoteError = '';
    this.calculateChange();
  }

  private resetCreditNote(force = false): void {
    if (force) {
      this.removeCreditNote();
      return;
    }
    if (this.appliedCreditNotes.length > 0) {
      this.recalculateCreditNoteAdjustment();
    }
  }

  private async fetchCreditNoteDetails(noteId: string): Promise<{ noteRef: any; noteData: any } | null> {
    const noteRef = doc(this.firestore, `stores/${this.storeId}/creditNotes/${noteId}`);
    let noteSnap = await getDoc(noteRef);

    if (!noteSnap.exists()) {
      const legacyNote = await this.findLegacyCreditNote(noteId);
      if (!legacyNote) {
        return null;
      }
      await setDoc(noteRef, {
        ...legacyNote,
        status: 'issued',
        redeemedAmount: 0,
        redeemedAt: null,
        redeemedOrderId: null,
        redeemedOrderNumber: null,
        redeemedBy: null
      }, { merge: true });
      noteSnap = await getDoc(noteRef);
    }

    const noteData = noteSnap.data() as any;
    if (noteData.status && noteData.status !== 'issued') {
      this.creditNoteError = 'Credit note already used or invalid';
      return null;
    }
    const customerId = noteData.customerId || noteData.customer?.id || null;
    if (customerId && this.selectedCustomer && customerId !== this.selectedCustomer.id) {
      this.creditNoteError = 'Credit note belongs to another customer';
      return null;
    }

    return { noteRef, noteData };
  }

  private async findLegacyCreditNote(noteId: string): Promise<any | null> {
    if (!this.selectedCustomer) return null;

    const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const q = query(
      ordersRef,
      where('customerId', '==', this.selectedCustomer.id),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as any;
      const creditNotes = data.creditNotes || [];
      const match = creditNotes.find((note: any) => note.id === noteId);
      if (match) {
        return {
          ...match,
          orderId: docSnap.id,
          orderNumber: data.orderNumber || docSnap.id,
          storeId: this.storeId,
          customerId: data.customerId || this.selectedCustomer.id,
          amount: match.amount || match.returnTotal || 0,
          subtotal: match.subtotal || match.returnSubtotal || 0,
          tax: match.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 },
          items: match.items || [],
          notes: match.notes || '',
          issuedBy: match.issuedBy || 'system',
          createdAt: match.createdAt || Timestamp.now()
        };
      }
    }
    return null;
  }

  // ==================== Payment ====================
  openPaymentModal(): void {
    if (this.orderItems.length === 0) {
      this.toast.show('Please add products to order', 'error');
      return;
    }
    this.paymentProofFile = null;
    this.showPaymentModal = true;
    this.cashAmount = this.getPayableTotal();
    this.calculateChange();
  }

  onPaymentProofSelected(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    this.paymentProofFile = file && file.size > 0 ? file : null;
  }

  private async uploadDraftPaymentProof(draftId: string, pendingId: string, file: File): Promise<string> {
    const safe = (file.name || 'proof').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `stores/${this.storeId}/draftOrders/${draftId}/paymentProofs/${pendingId}_${safe}`;
    const storageRef = ref(this.storage, path);
    await uploadBytes(storageRef, file);
    return await getDownloadURL(storageRef);
  }

  /** Split of this submission for accounts approval (credit notes redeemed only after approve). */
  private buildManufacturerPendingBreakdown(
    totalPaid: number,
    creditDed: number
  ): { creditNotes: Array<{ id: string; amount: number; refPath?: string }>; moneyLines: Array<{ amount: number; mode: string }> } {
    const creditNotes = this.appliedCreditNotes.map((note) => ({
      id: note.id,
      amount: Math.round((note.deductionAmount || 0) * 100) / 100,
      refPath: note.refPath,
    }));
    const moneyLines: Array<{ amount: number; mode: string }> = [];
    if (this.paymentMethod === 'multiple') {
      for (const payment of this.multiplePayments) {
        if (payment.enabled && payment.amount > 0) {
          moneyLines.push({
            amount: Math.round(payment.amount * 100) / 100,
            mode: payment.method,
          });
        }
      }
    } else if (this.paymentMethod === 'cash' && totalPaid > creditDed) {
      moneyLines.push({
        amount: Math.round((totalPaid - creditDed) * 100) / 100,
        mode: 'cash',
      });
    } else if (this.paymentMethod && totalPaid > creditDed) {
      moneyLines.push({
        amount: Math.round((totalPaid - creditDed) * 100) / 100,
        mode: String(this.paymentMethod),
      });
    }
    return { creditNotes, moneyLines };
  }

  calculateChange(): void {
    const payable = this.getPayableTotal();
    if (this.paymentMethod === 'cash' && this.cashAmount >= payable) {
      this.change = Math.round((this.cashAmount - payable) * 100) / 100;
    } else {
      this.change = 0;
    }
    // Round cash amount to 2 decimal places
    if (this.cashAmount) {
      this.cashAmount = Math.round(this.cashAmount * 100) / 100;
    }
  }

  toggleMultiplePayment(method: string): void {
    const payment = this.multiplePayments.find(p => p.method === method);
    if (payment) {
      payment.enabled = !payment.enabled;
      if (!payment.enabled) {
        payment.amount = 0;
      } else {
        // Keep manual control: do not auto-fill to full/remaining.
        payment.amount = 0;
      }
    }
  }

  calculateMultiplePaymentTotal(): number {
    return this.multiplePayments
      .filter(p => p.enabled)
      .reduce((sum, p) => sum + (p.amount || 0), 0);
  }

  getMaxAmountForPayment(method: string): number {
    const payment = this.multiplePayments.find(p => p.method === method);
    if (!payment || !payment.enabled) return 0;

    // Calculate total of other enabled payments
    const otherPaymentsTotal = this.multiplePayments
      .filter(p => p.enabled && p.method !== method)
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    // Max amount = order total - other payments
    return Math.max(0, this.getPayableTotal() - otherPaymentsTotal);
  }

  roundPaymentAmount(payment: any): void {
    if (payment.amount !== null && payment.amount !== undefined) {
      payment.amount = Math.round(payment.amount * 100) / 100;
    } else {
      payment.amount = 0;
    }
  }

  onMultiplePaymentAmountChange(changedMethod: string): void {
    const changedPayment = this.multiplePayments.find(p => p.method === changedMethod);
    if (!changedPayment || !changedPayment.enabled) return;

    // Round the entered amount to 2 decimal places
    if (changedPayment.amount !== null && changedPayment.amount !== undefined) {
      changedPayment.amount = Math.round(changedPayment.amount * 100) / 100;
      if (changedPayment.amount < 0) {
        changedPayment.amount = 0;
      }
    } else {
      changedPayment.amount = 0;
    }
  }

  getRemainingMultiplePayment(): number {
    const paid = this.calculateMultiplePaymentTotal();
    const totalPaid = paid + this.creditNoteDeduction;
    return Math.max(0, this.getPayableTotal() - totalPaid);
  }

  getMultiplePaymentChange(): number {
    const paid = this.calculateMultiplePaymentTotal();
    const totalPaid = paid + this.creditNoteDeduction;
    return Math.max(0, totalPaid - this.getPayableTotal());
  }
  
  getTotalPaidWithCreditNotes(): number {
    if (this.paymentMethod === 'multiple') {
      return this.calculateMultiplePaymentTotal() + this.creditNoteDeduction;
    } else if (this.paymentMethod === 'cash') {
      return (this.cashAmount || 0) + this.creditNoteDeduction;
    } else {
      // card, upi, wallet - assume full payment
      return this.getPayableTotal();
    }
  }
  
  getRemainingBalance(): number {
    const totalPaid = this.getTotalPaidWithCreditNotes();
    return Math.max(0, this.getPayableTotal() - totalPaid);
  }

  getCustomerAvailableCredit(): number {
    const acc = this.customerCreditAccount;
    if (!acc) return 0;
    return Math.max(0, Number(acc.limitInr || 0) - Number(acc.outstandingAmount || 0));
  }

  getRequiredImmediatePaymentForCreditLimit(): number {
    return Math.max(0, this.getPayableTotal() - this.getCustomerAvailableCredit());
  }

  isCreditLimitInvalidForPartial(remainingBalance: number = this.getRemainingBalance()): boolean {
    return false;
  }

  isMultiplePaymentValid(): boolean {
    const totalPaid = this.calculateMultiplePaymentTotal();
    const atLeastOneEnabled = this.multiplePayments.some(p => p.enabled && p.amount > 0);
    // Allow partial payments - just need at least one payment method with amount > 0
    return atLeastOneEnabled;
  }

  getMultiplePaymentMethodString(): string {
    const enabledPayments = this.multiplePayments
      .filter(p => p.enabled && p.amount > 0)
      .map(p => `${p.method.charAt(0).toUpperCase() + p.method.slice(1)}: ₹${p.amount.toFixed(2)}`)
      .join(', ');
    return `Multiple (${enabledPayments})`;
  }

  /**
   * Manufacturer POS: payment intent + proof screenshot go to `pendingPayments`; `paidAmount` updates only after accounts approve.
   * Credit notes are redeemed when the request is approved (not here).
   */
  private async processManufacturerPaymentToDraft(): Promise<void> {
    let totalPaid = 0;

    if (this.paymentMethod === 'multiple') {
      totalPaid = this.calculateMultiplePaymentTotal();
      const hasValidPayment = this.multiplePayments.some((p) => p.enabled && p.amount > 0);
      if (!hasValidPayment) {
        this.toast.show('Please enter at least one payment amount', 'error');
        return;
      }
    } else if (this.paymentMethod === 'cash') {
      totalPaid = this.cashAmount || 0;
      if (totalPaid <= 0) {
        this.toast.show('Please enter cash amount', 'error');
        return;
      }
    } else {
      totalPaid = this.getPayableTotal();
    }

    totalPaid += this.creditNoteDeduction;

    const payableTotal = this.getPayableTotal();
    const remainingAfterThis = Math.max(0, payableTotal - totalPaid);

    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer', 'error');
      return;
    }

    const pendingStock = this.hasOutOfStockItems();
    if (pendingStock) {
      const items = this.getOutOfStockItems()
        .map((it) => {
          const avail = it.availableInventory ?? 0;
          const deficit = Math.max(0, it.qty - avail);
          const size = this.getSelectedSizeLabel(it);
          return `${it.name} (${size}) needs ${deficit} more`;
        })
        .slice(0, 6);
      const more = this.getOutOfStockItems().length > 6 ? `\n…and ${this.getOutOfStockItems().length - 6} more` : '';
      const ok = confirm(
        `This PO will record minus stock (backorder).\n\n${items.join('\n')}${more}\n\nProceed?`
      );
      if (!ok) return;
    }

    // Mandate payment proof screenshot
if (!this.paymentProofFile) {
  this.toast.show('Please upload a payment proof screenshot before proceeding.', 'error');
  return;
}
    this.loading = true;
    const appliedCreditNotes = this.appliedCreditNotes;
    const creditNoteDeduction = this.creditNoteDeduction;

    try {
      this.calculateTotals();
      await this.saveCustomerPreferredAgentIfNeeded();
      const userId = await this.authService.getCurrentUserId();
      if (!userId) throw new Error('User not authenticated');

      const requestedByRole = String((await this.authService.getCurrentUserRole()) || '').trim();

      const orderTotal = Math.round(this.totals.total * 100) / 100;
      const salesOrderSeq = await this.resolveOrAllocateSalesOrderNumberForDraft();

      const breakdown = this.buildManufacturerPendingBreakdown(totalPaid, creditNoteDeduction);

      const paymentLabel =
        this.paymentMethod === 'multiple'
          ? this.getMultiplePaymentMethodString()
          : this.paymentMethod === 'cash'
            ? 'Cash'
            : String(this.paymentMethod || '');

      const draftRef = this.loadedDraftId
        ? doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.loadedDraftId}`)
        : doc(collection(this.firestore, `stores/${this.storeId}/draftOrders`));
      const targetDraftId = draftRef.id;
      const pendingId = `pp_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

      const screenshotUrl = this.paymentProofFile
        ? await this.uploadDraftPaymentProof(targetDraftId, pendingId, this.paymentProofFile)
        : '';

      const roundMoney = (n: number) => Math.round(n * 100) / 100;

      const newPending: Record<string, unknown> = {
        id: pendingId,
        amount: roundMoney(totalPaid),
        mode: paymentLabel,
        status: 'pending',
        createdAt: Timestamp.now(),
        screenshotUrl,
        requestedByUserId: userId,
        requestedByRole: requestedByRole || '',
        breakdown,
        creditNoteIds: appliedCreditNotes.map((n) => n.id),
      };

      const baseDraft: any = {
        channel: 'POS',
        status: 'draft',
        posKind: 'po_sales_order',
        salesOrderNumber: salesOrderSeq,
        pricingMode: this.pricingMode,
        location: this.selectedLocation || null,
        updatedAt: Timestamp.now(),
        firstName: this.selectedCustomer?.firstName ?? '',
        lastName: this.selectedCustomer?.lastName ?? '',
        email: this.selectedCustomer?.email ?? '',
        phone: this.selectedCustomer?.phone ?? '',
        address: this.selectedCustomer?.address ?? '',
        city: this.selectedCustomer?.city ?? '',
        state: this.selectedCustomer?.state ?? '',
        pin: this.selectedCustomer?.pin ?? '',
        customerId: this.selectedCustomer?.id ?? null,
        items: this.orderItems.map((item) => {
          const option = this.getSelectedOption(item);
          const pieceCount = option?.type === 'set' && option?.sizes?.length ? option.sizes.length : 1;
          const photoUrl = item.photo || '';
          return {
            id: item.productId,
            productId: item.productId,
            name: item.name,
            sku: String(item.sku || item.originalProduct?.sku || '').trim(),
            quantity: item.qty,
            unitPrice: item.price,
            total: item.total,
            selectedOptionId: option?.id || '',
            selectedSize: option?.label || '',
            selectedSizes: option?.sizes || [],
            isSet: option?.type === 'set',
            pieceCount: pieceCount,
            color: String(option?.color || '').trim(),
            variantId: String(option?.variantId || '').trim(),
            photo: photoUrl,
            photos: photoUrl ? [photoUrl] : [],
          };
        }),
        subtotal: this.totals.subtotal,
        discount: this.totals.discount || 0,
        discountType: this.discountType ?? null,
        discountValue: this.discountValue ?? null,
        shipping: this.totals.shipping,
        tax: {
          cgst: this.totals.cgst || 0,
          sgst: this.totals.sgst || 0,
          igst: this.totals.igst || 0,
          total: this.totals.tax,
        },
        total: orderTotal,
        originalTotal: orderTotal,
        invoiceFormat: this.invoiceFormat,
        salesPersonId: this.selectedSalesPerson?.id || null,
        salesPersonName: this.selectedSalesPerson?.name || '',
        salesPersonCommissionAmount: this.selectedSalesPerson ? this.selectedSalesPersonCommission : null,
        agentId: this.selectedAgent?.id || null,
        agentName: this.selectedAgent?.name || '',
        agentCommissionAmount: this.selectedAgent ? this.selectedAgentCommission : null,
        orderNumber: this.loadedDraftOrderNumber || this.generateOrderNumber(),
      };

      if (!this.loadedDraftId) {
        baseDraft.createdAt = Timestamp.now();
      }

      if (this.hasBillingAddressSaved) {
        baseDraft.billingAddress = { ...this.billingAddress };
      }

      const creditNoteRefs = appliedCreditNotes.map((note) =>
        doc(this.firestore, note.refPath || `stores/${this.storeId}/creditNotes/${note.id}`)
      );

      const savedDraftId = targetDraftId;
      let postedPaidAmount = 0;
      let postedBalance = orderTotal;
      const nextCreditOutstandingPosted = roundMoney(remainingAfterThis);

      await runTransaction(this.firestore, async (t) => {
        for (let i = 0; i < creditNoteRefs.length; i++) {
          const creditNoteRef = creditNoteRefs[i];
          const creditNoteSnap = await t.get(creditNoteRef);
          if (!creditNoteSnap.exists()) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} not found`);
          }
          const creditNoteData = creditNoteSnap.data() as Record<string, unknown>;
          if (creditNoteData['status'] && creditNoteData['status'] !== 'issued') {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} already used or void`);
          }
          const noteCustomerId = (creditNoteData['customerId'] || (creditNoteData['customer'] as any)?.id) as string | null;
          if (noteCustomerId && noteCustomerId !== this.selectedCustomer!.id) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} belongs to another customer`);
          }
        }

        const draftSnap = await t.get(draftRef);
        const existed = draftSnap.exists() ? (draftSnap.data() as Record<string, unknown>) : null;
        const prevPayments = Array.isArray(existed?.['payments']) ? [...(existed['payments'] as unknown[])] : [];
        const prevPending = Array.isArray(existed?.['pendingPayments'])
          ? [...(existed['pendingPayments'] as unknown[])]
          : [];

        const merged: Record<string, unknown> = { ...baseDraft };
        merged['payments'] = prevPayments;
        merged['pendingPayments'] = [...prevPending, newPending];
        merged['creditOutstandingPosted'] = nextCreditOutstandingPosted;

        postedPaidAmount = roundMoney(
          (prevPayments as { amount?: number }[]).reduce((s, p) => s + Number(p?.amount || 0), 0)
        );
        merged['paidAmount'] = postedPaidAmount;
        postedBalance = roundMoney(orderTotal - postedPaidAmount);
        merged['balance'] = postedBalance;
        merged['paymentStatus'] = postedBalance <= 0.009 ? 'complete' : 'partial';

        if (existed?.['createdAt']) {
          merged['createdAt'] = existed['createdAt'];
        }

        if (existed?.['creditNoteAdjustment']) {
          merged['creditNoteAdjustment'] = existed['creditNoteAdjustment'];
        }

        t.set(draftRef, merged, { merge: true });
      });

      const customerData = this.getInvoiceCustomerData();
      const sel = this.selectedCustomer;
      (customerData as any).transporterName = sel?.transporterName || '';
      (customerData as any).transporterGstin = this.resolveTransporterGstinForInvoice(sel);
      this.applyInvoiceAgentMeta(customerData, sel);

      const invoiceData: InvoiceData = {
        orderId: savedDraftId,
        orderNumber: baseDraft.orderNumber,
        salesOrderNumber: baseDraft.salesOrderNumber,
        invoiceTitle: 'SALES ORDER',
        date: new Date(),
        customer: customerData,
        items: this.orderItems.map((item) => {
          const option = this.getSelectedOption(item);
          const pieceCount = option?.type === 'set' && option?.sizes?.length ? option.sizes.length : 1;
          const taxRate = getGstRate(item.price, pieceCount) * 100;
          const lineSizes = this.invoiceLineSizeTokens(option);
          return {
            name: item.name,
            sku: String(item.sku || item.originalProduct?.sku || '').trim(),
            color: this.resolvePosInvoiceItemColor(item),
            size: option?.label || '',
            sizes: lineSizes,
            selectedSetSizes: lineSizes,
            hsn: '621142',
            quantity: item.qty,
            unitPrice: item.price,
            total: item.total,
            taxRate: taxRate,
            pieceCount: pieceCount,
            isSet: option?.type === 'set',
          };
        }),
        subtotal: this.totals.subtotal,
        shipping: this.totals.shipping,
        tax: this.totals.tax,
        discount: this.totals.discount || this.discountValue || 0,
        total: orderTotal,
        paymentMethod: `Accounts approval pending · Requested ₹${roundMoney(totalPaid).toFixed(2)} (${paymentLabel}). Posted paid ₹${postedPaidAmount.toFixed(2)} · Balance ₹${postedBalance.toFixed(2)}${remainingAfterThis > 0.01 ? ' (cart covers this request; books update on approval)' : ''}`,
        storeName: this.selectedLocation?.name || this.storeInfo?.name || this.storeProfile?.brandName || 'Store',
        storeAddress: this.selectedLocation?.address || this.storeInfo?.address || this.storeProfile?.address || '',
        storePhone: this.selectedLocation?.phone || this.storeInfo?.phone || this.storeInfo?.contactNo || this.storeProfile?.contactNo || '',
        storeEmail: this.selectedLocation?.email || this.storeInfo?.email || this.storeProfile?.email || '',
        storeLogo: this.storeCustomisation?.logo || '',
        storeGstin: this.selectedLocation?.gstin || this.storeProfile?.gstNo || '',
        storeState: this.selectedLocation?.state || this.storeProfile?.state || this.storeInfo?.state || '',
        storeStateCode: this.storeProfile?.stateCode || '',
        bankName: this.storeProfile?.bankName || '',
        bankAccount: this.storeProfile?.bankAccount || '',
        bankIfsc: this.storeProfile?.bankIfsc || '',
        bankBranch: this.storeProfile?.bankBranch || '',
        cgst: this.calculateCGST(),
        sgst: this.calculateSGST(),
        igst: this.calculateIGST(),
        pricingMode: this.pricingMode,
      };

      invoiceData.customer.gstin = customerData.gstin || '';

      await this.invoiceService.downloadInvoice(invoiceData, this.invoiceFormat, this.storeId, this.storeType);

      this.toast.show(
        'Payment submitted for accounts approval with screenshot. Paid on the draft updates only after approval.',
        'success'
      );

      this.paymentProofFile = null;
      this.orderItems = [];
      this.selectedCustomer = null;
      this.selectedAgent = null;
      this.customerSearch = '';
      this.billingAddress = {
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        address: '',
        city: '',
        state: '',
        pin: '',
        gstin: '',
      };
      this.billingAddressSaved = false;
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.customerAutoDiscountPct = null;
      this.billOnCredit = false;
      this.removeCreditNote();
      this.discountType = null;
      this.discountValue = 0;
      this.resetPosShippingFields();
      this.calculateTotals();
      this.showPaymentModal = false;
      this.loadedDraftId = null;
      this.loadedDraftOrderNumber = null;
      this.loadedDraftSalesOrderNumber = null;
      this.loadedDraftPaidAmount = 0;
    } catch (error: any) {
      console.error('Payment error:', error);
      let errorMessage = 'Failed to save draft payment';
      if (error.message) errorMessage = error.message;
      else if (error.code) errorMessage = `Error: ${error.code}`;
      this.toast.show(errorMessage, 'error');
    } finally {
      this.loading = false;
    }
  }

  /**
   * Manufacturer POS module: single payment path — draftOrders + PO PDF only (see `processManufacturerPaymentToDraft`).
   * No duplicate “sales order” flow; retailer/wholesaler use `store/pos` and `store/pos-wholesaler`.
   */
  async processPayment(): Promise<void> {
    await this.processManufacturerPaymentToDraft();
  }

  /** Save current cart as draft only: no payment window, no inventory deduction, no main orders/reports. Customer is mandatory. */
  async saveAndPrint(): Promise<void> {
    if (this.orderItems.length === 0) {
      this.toast.show('Please add products to order', 'error');
      return;
    }
    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer.', 'error');
      return;
    }
    await this.saveAsDraft();
  }

  /** Saves the current POS cart as a draft order. No payment, no inventory update, no reports. Customer is mandatory. */
  async saveAsDraft(): Promise<void> {
    if (!this.storeId || this.orderItems.length === 0) return;
    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer.', 'error');
      return;
    }
    this.loading = true;
    try {
      const wasEditingDraft = !!this.loadedDraftId;
      this.calculateTotals(); // Ensure CGST/SGST/IGST use current store + customer state before saving
      await this.saveCustomerPreferredAgentIfNeeded();
      const orderTotal = Math.round(this.totals.total * 100) / 100;
      let mfgSalesOrderNumber: number | undefined;
      if (this.isManufacturerStore) {
        mfgSalesOrderNumber = await this.resolveOrAllocateSalesOrderNumberForDraft();
      }
      const draftData: any = {
        channel: 'POS',
        status: 'draft',
        paymentStatus: 'draft',
        ...(this.isManufacturerStore ? { posKind: 'po_sales_order' as const } : {}),
        ...(mfgSalesOrderNumber != null ? { salesOrderNumber: mfgSalesOrderNumber } : {}),
        pricingMode: this.pricingMode,
        location: this.selectedLocation || null,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        firstName: this.selectedCustomer?.firstName ?? '',
        lastName: this.selectedCustomer?.lastName ?? '',
        email: this.selectedCustomer?.email ?? '',
        phone: this.selectedCustomer?.phone ?? '',
        address: this.selectedCustomer?.address ?? '',
        city: this.selectedCustomer?.city ?? '',
        state: this.selectedCustomer?.state ?? '',
        pin: this.selectedCustomer?.pin ?? '',
        customerId: this.selectedCustomer?.id ?? null,
        items: this.orderItems.map(item => {
          const option = this.getSelectedOption(item);
          const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
          const photoUrl = item.photo || '';
          return {
            id: item.productId,
            productId: item.productId,
            name: item.name,
            sku: String(item.sku || item.originalProduct?.sku || '').trim(),
            quantity: item.qty,
            unitPrice: item.price,
            total: item.total,
            selectedOptionId: option?.id || '',
            selectedSize: option?.label || '',
            selectedSizes: option?.sizes || [],
            isSet: option?.type === 'set',
            pieceCount: pieceCount,
            color: String(option?.color || '').trim(),
            variantId: String(option?.variantId || '').trim(),
            photo: photoUrl,
            photos: photoUrl ? [photoUrl] : []
          };
        }),
        subtotal: this.totals.subtotal,
        discount: this.totals.discount || 0,
        // Store null when discount is "None" so Firestore accepts the value
        discountType: this.discountType ?? null,
        discountValue: this.discountValue ?? null,
        shipping: this.totals.shipping,
        tax: {
          cgst: this.totals.cgst || 0,
          sgst: this.totals.sgst || 0,
          igst: this.totals.igst || 0,
          total: this.totals.tax
        },
        total: orderTotal,
        originalTotal: orderTotal,
        paidAmount: 0,
        balance: orderTotal,
        invoiceFormat: this.invoiceFormat,
        payments: [],
        pendingPayments: [],
        salesPersonId: this.selectedSalesPerson?.id || null,
        salesPersonName: this.selectedSalesPerson?.name || '',
        salesPersonCommissionAmount: this.selectedSalesPerson ? this.selectedSalesPersonCommission : null,
        agentId: this.isManufacturerStore ? (this.selectedAgent?.id || null) : null,
        agentName: this.isManufacturerStore ? (this.selectedAgent?.name || '') : '',
        agentCommissionAmount: this.isManufacturerStore && this.selectedAgent ? this.selectedAgentCommission : null,
        orderNumber: this.loadedDraftOrderNumber || this.generateOrderNumber()
      };
      if (this.isManufacturerStore && this.hasBillingAddressSaved) {
        draftData.billingAddress = { ...this.billingAddress };
      }
      let savedDraftId = '';
      if (this.loadedDraftId) {
        const existingRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.loadedDraftId}`);
        const existingSnap = await getDoc(existingRef);
        const existingData: any = existingSnap.exists() ? existingSnap.data() : {};
        const preservedPayments = Array.isArray(existingData?.payments) ? existingData.payments : [];
        const preservedPending = Array.isArray(existingData?.pendingPayments) ? existingData.pendingPayments : [];
        const paidFromEntries = preservedPayments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0);
        const preservedPaidAmount = Math.max(
          0,
          Math.max(Number(existingData?.paidAmount || 0), Number(paidFromEntries || 0))
        );
        const preservedBalance = Math.max(0, Math.round((orderTotal - preservedPaidAmount) * 100) / 100);

        draftData.payments = preservedPayments;
        draftData.pendingPayments = preservedPending;
        draftData.paidAmount = preservedPaidAmount;
        draftData.balance = preservedBalance;
        draftData.paymentStatus = preservedBalance <= 0.009 ? 'complete' : (preservedPaidAmount > 0 ? 'partial' : 'draft');

        const updatePayload = { ...draftData };
        delete updatePayload.createdAt;
        await setDoc(existingRef, updatePayload, { merge: true });
        savedDraftId = this.loadedDraftId;
        this.loadedDraftPaidAmount = preservedPaidAmount;
      } else {
        const draftRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
        const docRef = await addDoc(draftRef, draftData);
        savedDraftId = docRef.id;
        this.loadedDraftId = savedDraftId;
        this.loadedDraftOrderNumber = String(draftData.orderNumber || '').trim() || null;
        this.loadedDraftPaidAmount = 0;
      }

      // Download invoice immediately (same as after payment)
      try {
        const customerData = this.getInvoiceCustomerData();
        const sel = this.selectedCustomer;
        (customerData as any).transporterName = sel?.transporterName || '';
        (customerData as any).transporterGstin = this.resolveTransporterGstinForInvoice(sel);
        this.applyInvoiceAgentMeta(customerData, sel);

        const invoiceData: InvoiceData = {
          orderId: savedDraftId,
          orderNumber: draftData.orderNumber,
          ...(draftData.salesOrderNumber != null
            ? { salesOrderNumber: Number(draftData.salesOrderNumber) }
            : {}),
          invoiceTitle: this.isManufacturerStore ? 'SALES ORDER' : 'POS SALES INVOICE',
          date: new Date(),
          customer: customerData,
          items: this.orderItems.map(item => {
            const option = this.getSelectedOption(item);
            const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
            const taxRate = getGstRate(item.price, pieceCount) * 100;
            const lineSizes = this.invoiceLineSizeTokens(option);
            return {
              name: item.name,
              sku: String(item.sku || item.originalProduct?.sku || '').trim(),
              color: this.resolvePosInvoiceItemColor(item),
              size: option?.label || '',
              sizes: lineSizes,
              selectedSetSizes: lineSizes,
              hsn: '621142',
              quantity: item.qty,
              unitPrice: item.price,
              total: item.total,
              taxRate,
              pieceCount,
              isSet: option?.type === 'set'
            };
          }),
          subtotal: this.totals.subtotal,
          shipping: this.totals.shipping,
          tax: this.totals.tax,
          discount: this.totals.discount || this.discountValue || 0,
          total: orderTotal,
          paymentMethod: 'Draft (Unpaid)',
          storeName: this.selectedLocation?.name || this.storeInfo?.name || this.storeProfile?.brandName || 'Store',
          storeAddress: this.selectedLocation?.address || this.storeInfo?.address || this.storeProfile?.address || '',
          storePhone: this.selectedLocation?.phone || this.storeInfo?.phone || this.storeInfo?.contactNo || this.storeProfile?.contactNo || '',
          storeEmail: this.selectedLocation?.email || this.storeInfo?.email || this.storeProfile?.email || '',
          storeLogo: this.storeCustomisation?.logo || '',
          storeGstin: this.selectedLocation?.gstin || this.storeProfile?.gstNo || '',
          storeState: this.selectedLocation?.state || this.storeProfile?.state || this.storeInfo?.state || '',
          storeStateCode: this.storeProfile?.stateCode || '',
          bankName: this.storeProfile?.bankName || '',
          bankAccount: this.storeProfile?.bankAccount || '',
          bankIfsc: this.storeProfile?.bankIfsc || '',
          bankBranch: this.storeProfile?.bankBranch || '',
          cgst: this.calculateCGST(),
          sgst: this.calculateSGST(),
          igst: this.calculateIGST(),
          pricingMode: this.pricingMode
        };

        await this.invoiceService.downloadInvoice(invoiceData, this.invoiceFormat, this.storeId, this.storeType);
      } catch (invoiceError) {
        console.error('Draft invoice download error:', invoiceError);
      }

      this.toast.show(
        wasEditingDraft
          ? this.isManufacturerStore
            ? 'Draft updated. Sales Order downloaded.'
            : 'Draft updated successfully. Invoice downloaded.'
          : this.isManufacturerStore
            ? 'Saved to Draft Orders. Sales Order downloaded.'
            : 'Order saved as draft. Invoice downloaded.',
        'success'
      );
      this.orderItems = [];
      this.selectedCustomer = null;
      this.selectedAgent = null;
      this.customerSearch = '';
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.billOnCredit = false;
      this.removeCreditNote();
      this.discountType = null;
      this.discountValue = 0;
      this.resetPosShippingFields();
      this.calculateTotals();
      this.loadedDraftPaidAmount = 0;
    } catch (e: any) {
      console.error('Draft save error:', e);
      this.toast.show(e?.message || 'Failed to save draft', 'error');
    } finally {
      this.loading = false;
    }
  }

  multiplePay(): void {
    if (!this.isManufacturerStore && this.isPublishRestrictedForCurrentUser) {
      this.toast.show('You can only create Draft Invoice. Publish is allowed for Admin / Account Manager / Account Executive.', 'error');
      return;
    }
    this.paymentMethod = 'multiple';
    // Reset multiple payments
    this.multiplePayments.forEach(p => {
      p.enabled = false;
      p.amount = 0;
    });
    this.openPaymentModal();
  }

  cashPay(): void {
    if (!this.isManufacturerStore && this.isPublishRestrictedForCurrentUser) {
      this.toast.show('You can only create Draft Invoice. Publish is allowed for Admin / Account Manager / Account Executive.', 'error');
      return;
    }
    this.paymentMethod = 'cash';
    this.openPaymentModal();
  }

  getTruncatedTitle(title: string): string {
    if (!title) return '';
    const words = title.trim().split(/\s+/);
    if (words.length <= 2) return title;
    return words.slice(0, 2).join(' ') + '...';
  }

  /** Group _sizeOptions by color (for color-variant products). Returns null for plain products. */
getGroupedSizeOptions(product: any): { color: string; options: SizeOption[] }[] | null {
  const opts: SizeOption[] = product._sizeOptions || [];
  if (!product.useColorVariants || !opts.length) return null;
  const map = new Map<string, SizeOption[]>();
  for (const opt of opts) {
    const color = opt.color || 'Default';
    if (!map.has(color)) map.set(color, []);
    map.get(color)!.push(opt);
  }
  return Array.from(map.entries()).map(([color, options]) => ({ color, options }));
}

/** True if any option has a color (i.e. product uses color variants) */
hasColorVariants(product: any): boolean {
  return !!(product.useColorVariants && (product._sizeOptions || []).some((o: SizeOption) => o.color));
}

getSetsFromOptions(product: any): SizeOption[] {
  return (product._sizeOptions || []).filter((o: SizeOption) => o.type === 'set');
}
getSinglesFromOptions(product: any): SizeOption[] {
  return (product._sizeOptions || []).filter((o: SizeOption) => o.type === 'single');
}




// Product detail sidebar
sidebarProduct: any = null;
sidebarSelectedColor: string | null = null;

openProductSidebar(product: any): void {
  this.sidebarProduct = product;
  // Auto-select first color if color variants exist
  const groups = this.getGroupedSizeOptions(product);
  this.sidebarSelectedColor = groups?.length ? groups[0].color : null;
}

closeSidebar(): void {
  this.sidebarProduct = null;
  this.sidebarSelectedColor = null;
}

getSidebarOptions(): SizeOption[] {
  if (!this.sidebarProduct) return [];
  const groups = this.getGroupedSizeOptions(this.sidebarProduct);
  if (groups) {
    const group = groups.find(g => g.color === this.sidebarSelectedColor) || groups[0];
    return group?.options || [];
  }
  return this.sidebarProduct._sizeOptions || [];
}

getSidebarColors(): string[] {
  if (!this.sidebarProduct) return [];
  const groups = this.getGroupedSizeOptions(this.sidebarProduct);
  return groups ? groups.map(g => g.color) : [];
}

addFromSidebar(option: SizeOption): void {
  if (!this.sidebarProduct) return;
  this.addProductToOrder(this.sidebarProduct, option);
  // Keep sidebar open so user can add more qty or another size
}

getSidebarSets(): SizeOption[] {
  return this.getSidebarOptions().filter(o => o.type === 'set');
}

getSidebarSingles(): SizeOption[] {
  return this.getSidebarOptions().filter(o => o.type === 'single');
}

getCartQtyForOption(productId: string, optionId: string): number {
  const item = this.orderItems.find(i => i.productId === productId && i.selectedOptionId === optionId);
  return item?.qty || 0;
}

getVariantPhotoForColor(product: any, color: string): string {
  if (!product?.useColorVariants || !Array.isArray(product.colorVariants)) return product?.photos?.[0] || '';
  const v = product.colorVariants.find((x: any) =>
    (x.color || '').trim().toLowerCase() === color.trim().toLowerCase()
  );
  return v?.photos?.[0] || product?.photos?.[0] || '';
}


}

