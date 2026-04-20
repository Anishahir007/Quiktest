import { Component, OnInit, ViewChild, ElementRef, HostListener, ViewEncapsulation } from '@angular/core';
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
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { InvoiceService, InvoiceData } from './services/invoice.service';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { getGstRate, calculateGstComponents, normalizeState, determineGstSplit } from '../../utils/gst-slab.util';
import { CreditManagementService } from '../credit-management/credit-management.service';
import type { CreditAccount } from '../credit-management/credit-management.service';
import {
  aggregateSizesFromColorVariants,
  totalInventoryFromColorVariants,
  variantStockKey
} from '../products/product-color-variant.util';
import {
  CrmTransportMasterRow,
  fetchTransportMastersForStore
} from '../crm/crm-transport-masters.util';
import { RouterModule } from '@angular/router';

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
  salesPersons: Array<{ id: string; name: string }>;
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

interface PosDraftPreview {
  id: string;
  customerName: string;
  customerPhone: string;
  salesPerson: string;
  totalItemQty: number;
  totalAmount: number;
  orderNumber: string;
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
}

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './pos.component.html',
  styleUrls: ['./pos.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class PosComponent implements OnInit {
  @ViewChild('productSearchInput') productSearchInput!: ElementRef<HTMLInputElement>;
  @ViewChild('barcodeVideo') barcodeVideo!: ElementRef<HTMLVideoElement>;

  storeId = '';
  loading = false;
  currentUserId: string | null = null;
  currentUserRoleResolved = '';

  // Barcode Scanner
  showBarcodeScanner = false;
  barcodeScanError = '';
  barcodeScannerUnsupported = false;
  private barcodeStream: MediaStream | null = null;
  private barcodeDetector: any = null;
  private barcodeScanRaf: number | null = null;

  // Mobile size picker (product for which size selection is open)
  sizePickerProduct: any = null;

  // Product Search
  productSearch = '';
  searchResults: any[] = [];
  showSearchResults = false;
  rightPanelTab: 'products' | 'drafts' = 'products';
  openDrafts: PosDraftPreview[] = [];
  activeDraftId: string | null = null;
  draftsPanelCollapsed = false;
  draftsLoading = false;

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
  /** Wholesaler only: credit account for selected customer */
  customerCreditAccount: CreditAccount | null = null;
  customerCreditAccountLoading = false;
  /** Wholesaler only: when true, order is billed on credit and limit is enforced */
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
  couponCodeInput = '';
  applyingCoupon = false;
  couponError = '';
  appliedCoupon: {
    id: string;
    code: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    minValue: number;
    maxValue?: number | null;
    discountAmount: number;
  } | null = null;

  // Store Locations
  locations: any[] = [];
  selectedLocation: any = null;
  userLocationId: string | null = null;

  // Sales Person (for POS order assignment)
  salesPersonsList: SalesPersonEntry[] = [];
  selectedSalesPerson: SalesPersonEntry | null = null;
  activeItemSalesPersonMenuKey: string | null = null;
  itemSalesPersonMenuStyles: Record<string, { top: string; left: string; width: string }> = {};
  itemSalesPersonSearchText: Record<string, string> = {};
  agentsList: AgentEntry[] = [];
  selectedAgent: AgentEntry | null = null;
  transportMastersList: CrmTransportMasterRow[] = [];

  // Store Type
  storeType: string = 'retailer'; // Default to 'retailer', 'manufacturer', 'wholesaler'
  leftPanelWidthPct = 60;
  private isResizingPanels = false;
  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }
  get isRetailerResizableLayout(): boolean {
    return this.storeType === 'retailer' && typeof window !== 'undefined' && window.innerWidth > 1200;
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
  paymentMethod = '';
  cashAmount = 0;
  change = 0;
  paymentModes: Array<{method: 'cash' | 'card' | 'upi' | 'bankTransfer'; amount: number; enabled: boolean}> = [
    { method: 'cash', amount: 0, enabled: false },
    { method: 'card', amount: 0, enabled: false },
    { method: 'upi', amount: 0, enabled: false },
    { method: 'bankTransfer', amount: 0, enabled: false }
  ];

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
    private toast: ToastService,
    private authService: AuthService,
    private router: Router,
    private invoiceService: InvoiceService,
    private functions: Functions,
    private creditService: CreditManagementService
  ) {}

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
      this.loadAgents(),
      this.loadOpenDrafts()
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

  get currentInvoiceTitleLabel(): string {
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
          originalProduct: product,
          salesPersons: this.normalizeItemSalesPersons(row.salesPersons)
        });
      }
      this.orderItems = orderItems;
      if (data.customerId) {
        const customer = this.customers.find((c: any) => c.id === data.customerId);
        if (customer) {
          this.selectedCustomer = customer;
          this.customerSearch = customer.fullName || '';
          this.applyCustomerDiscount(customer);
          this.loadCustomerLastOrder();
          if (this.storeType === 'wholesaler') this.loadCustomerCreditAccount();
        }
      } else {
        this.selectedCustomer = null;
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
      this.activeDraftId = draftId;
      this.toast.show('Draft loaded. Complete payment or save as draft again.', 'success');
    } catch (e) {
      console.error('Load draft error', e);
      this.toast.show('Failed to load draft', 'error');
    }
  }

  switchRightPanelTab(tab: 'products' | 'drafts'): void {
    this.rightPanelTab = tab;
    if (tab === 'drafts' && this.openDrafts.length === 0 && !this.draftsLoading) {
      this.loadOpenDrafts();
    }
  }

  private getDraftCustomerName(data: any): string {
    const fullName = String(data?.customerName || '').trim();
    if (fullName) return fullName;
    const firstName = String(data?.firstName || '').trim();
    const lastName = String(data?.lastName || '').trim();
    const joined = `${firstName} ${lastName}`.trim();
    return joined || 'Walk-in Customer';
  }

  private getDraftSalesPersonLabel(data: any): string {
    const primary = String(data?.salesPersonName || '').trim();
    if (primary) return primary;
    const items = Array.isArray(data?.items) ? data.items : [];
    const names = new Set<string>();
    items.forEach((row: any) => {
      const rowSales = Array.isArray(row?.salesPersons) ? row.salesPersons : [];
      rowSales.forEach((sp: any) => {
        const n = String(sp?.name || '').trim();
        if (n) names.add(n);
      });
    });
    return Array.from(names).join(', ') || 'Not assigned';
  }

  private getDraftTotalQty(data: any): number {
    const items = Array.isArray(data?.items) ? data.items : [];
    return items.reduce((sum: number, row: any) => sum + (Number(row?.quantity) || 0), 0);
  }

  async loadOpenDrafts(): Promise<void> {
    if (!this.storeId) return;
    this.draftsLoading = true;
    try {
      const draftsRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      // Keep in sync with Draft Orders page: fetch all draftOrders by createdAt.
      // Some legacy drafts may not have status/paymentStatus persisted uniformly.
      const q = query(draftsRef, orderBy('createdAt', 'desc'), limit(80));
      const snap = await getDocs(q);
      this.openDrafts = snap.docs.map((d) => {
        const data: any = d.data() || {};
        return {
          id: d.id,
          customerName: this.getDraftCustomerName(data),
          customerPhone: String(data?.phone || data?.customerPhone || '').trim(),
          salesPerson: this.getDraftSalesPersonLabel(data),
          totalItemQty: this.getDraftTotalQty(data),
          totalAmount: Number(data?.total) || 0,
          orderNumber: String(data?.orderNumber || '').trim()
        };
      });
    } catch (error) {
      console.error('Error loading open drafts:', error);
      this.openDrafts = [];
    } finally {
      this.draftsLoading = false;
    }
  }

  async openDraftFromPanel(draft: PosDraftPreview): Promise<void> {
    this.activeDraftId = draft.id;
    await this.loadDraftIntoCart(draft.id);
  }

  toggleDraftsPanel(): void {
    this.draftsPanelCollapsed = !this.draftsPanelCollapsed;
  }

  @HostListener('document:click', ['$event'])
  handleClickOutside(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.customer-dropdown') && !target.closest('.search-results')) {
      this.showCustomerDropdown = false;
      this.showSearchResults = false;
    }
    if (!target.closest('.line-sales-persons')) {
      this.activeItemSalesPersonMenuKey = null;
    }
  }

  @HostListener('document:mousemove', ['$event'])
  onPanelResizeMouseMove(event: MouseEvent): void {
    if (!this.isResizingPanels || !this.isRetailerResizableLayout) return;
    const viewportWidth = window.innerWidth;
    if (!viewportWidth) return;
    const nextPct = (event.clientX / viewportWidth) * 100;
    this.leftPanelWidthPct = Math.min(75, Math.max(35, nextPct));
  }

  @HostListener('document:mouseup')
  stopPanelResize(): void {
    this.isResizingPanels = false;
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (!this.isRetailerResizableLayout) {
      this.isResizingPanels = false;
      this.leftPanelWidthPct = 60;
    }
  }

  startPanelResize(event: MouseEvent): void {
    if (!this.isRetailerResizableLayout) return;
    event.preventDefault();
    this.isResizingPanels = true;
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

  async loadSalesPersons(): Promise<void> {
    try {
      const usersRef = collection(this.firestore, `stores/${this.storeId}/users`);
      const snap = await getDocs(usersRef);
      const list: SalesPersonEntry[] = [];
      const fallbackUsers: SalesPersonEntry[] = [];
      const seen = new Set<string>();
      snap.docs.forEach(d => {
        const data = d.data();
        const role = String(data['role'] || '').toLowerCase().trim();
        const roleProfileName = String(data['roleProfileName'] || '').toLowerCase().trim();
        const combinedRole = `${role} ${roleProfileName}`;
        const isSalesRole =
          combinedRole.includes('sales') ||
          combinedRole.includes('associate') ||
          combinedRole.includes('store-admin') ||
          combinedRole.includes('store admin');
        const name = (data['name'] || data['fullName'] || '').toString().trim() || d.id;
        const entry: SalesPersonEntry = {
          id: d.id,
          name,
          commissionType: data['commissionType'] === 'fixed' ? 'fixed' : 'percentage',
          commissionRate: Number(data['commissionRate']) || 0,
          fixedCommissionAmount: Number(data['fixedCommissionAmount']) || 0,
        };
        if (!seen.has(d.id)) {
          fallbackUsers.push(entry);
          seen.add(d.id);
        }
        if (isSalesRole) {
          list.push(entry);
        }
      });

      // If store roles are custom and not tagged with "sales", keep POS usable.
      const finalList = list.length > 0 ? list : fallbackUsers;
      this.salesPersonsList = finalList;
      if (!this.selectedSalesPerson && finalList.length > 0) {
        const currentUid = await this.authService.getCurrentUserId();
        const current = finalList.find(s => s.id === currentUid);
        this.selectedSalesPerson = current || finalList[0];
      }
      this.repairOrderItemSalesPersons();
    } catch (error) {
      console.error('Error loading sales persons:', error);
      this.salesPersonsList = [];
    }
  }

  onPrimarySalesPersonChange(): void {
    this.repairOrderItemSalesPersons();
  }

  private getDefaultItemSalesPersons(): Array<{ id: string; name: string }> {
    const fallback = this.selectedSalesPerson || this.salesPersonsList[0] || null;
    if (!fallback) return [];
    return [{ id: fallback.id, name: fallback.name }];
  }

  private normalizeItemSalesPersons(raw: any): Array<{ id: string; name: string }> {
    if (!Array.isArray(raw) || !raw.length) return this.getDefaultItemSalesPersons();
    const unique = new Set<string>();
    const normalized: Array<{ id: string; name: string }> = [];
    for (const row of raw) {
      const id = String(row?.id || row?.salesPersonId || '').trim();
      if (!id || unique.has(id)) continue;
      const match = this.salesPersonsList.find((sp) => sp.id === id);
      normalized.push({ id, name: match?.name || String(row?.name || row?.salesPersonName || id) });
      unique.add(id);
    }
    return normalized.length ? normalized : this.getDefaultItemSalesPersons();
  }

  private repairOrderItemSalesPersons(): void {
    this.orderItems = this.orderItems.map((item) => ({
      ...item,
      salesPersons: this.normalizeItemSalesPersons(item.salesPersons)
    }));
  }

  onItemSalesPersonsChange(item: OrderItem, event: Event): void {
    const target = event.target as HTMLSelectElement;
    const selected = Array.from(target.selectedOptions).map((opt) => {
      const sp = this.salesPersonsList.find((s) => s.id === opt.value);
      return sp ? { id: sp.id, name: sp.name } : { id: opt.value, name: opt.label || opt.value };
    });
    item.salesPersons = selected;
  }

  getItemSalesPersonIds(item: OrderItem): string[] {
    return Array.isArray(item?.salesPersons)
      ? item.salesPersons.map((sel) => sel.id)
      : [];
  }

  getItemSalesPersonNames(item: OrderItem): string {
    return (item.salesPersons || []).map((sp) => sp.name).join(', ');
  }

  getOrderItemKey(item: OrderItem): string {
    return `${item.productId}__${item.selectedOptionId}`;
  }

  isItemSalesPersonMenuOpen(item: OrderItem): boolean {
    return this.activeItemSalesPersonMenuKey === this.getOrderItemKey(item);
  }

  toggleItemSalesPersonMenu(item: OrderItem, event: MouseEvent): void {
    event.stopPropagation();
    const trigger = event.currentTarget as HTMLElement | null;
    const key = this.getOrderItemKey(item);
    if (this.activeItemSalesPersonMenuKey === key) {
      this.activeItemSalesPersonMenuKey = null;
      return;
    }
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      this.itemSalesPersonMenuStyles[key] = {
        top: `${Math.max(10, rect.top - 8)}px`,
        left: `${Math.max(10, rect.left)}px`,
        width: `${Math.max(230, rect.width)}px`
      };
    }
    this.itemSalesPersonSearchText[key] = '';
    this.activeItemSalesPersonMenuKey = key;
  }

  toggleSalesPersonForItem(item: OrderItem, sp: SalesPersonEntry, checked: boolean): void {
    const current = [...(item.salesPersons || [])];
    const exists = current.some((x) => x.id === sp.id);
    if (checked && !exists) {
      // Per product line item, keep only one salesperson selected.
      item.salesPersons = [{ id: sp.id, name: sp.name }];
      return;
    }
    if (!checked && exists) {
      if (current.length <= 1) {
        this.toast.show('At least one salesperson is required per product.', 'error');
        return;
      }
      item.salesPersons = current.filter((x) => x.id !== sp.id);
    }
  }

  getItemSalesPersonMenuStyle(item: OrderItem): { [key: string]: string } {
    const key = this.getOrderItemKey(item);
    return this.itemSalesPersonMenuStyles[key] || {};
  }

  getItemSalesPersonSearchText(item: OrderItem): string {
    return this.itemSalesPersonSearchText[this.getOrderItemKey(item)] || '';
  }

  setItemSalesPersonSearchText(item: OrderItem, value: string): void {
    this.itemSalesPersonSearchText[this.getOrderItemKey(item)] = value || '';
  }

  getFilteredSalesPersonsForItem(item: OrderItem): SalesPersonEntry[] {
    const term = this.getItemSalesPersonSearchText(item).toLowerCase().trim();
    if (!term) return this.salesPersonsList;
    return this.salesPersonsList.filter((sp) => sp.name.toLowerCase().includes(term));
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
    if (ag.commissionType === 'fixed') {
      return Math.round((Number(ag.fixedAmount || 0)) * 100) / 100;
    }
    if (ag.commissionType === 'percentage') {
      const rate = Number(ag.commissionRate || 0);
      return Math.round((this.totals.total * rate / 100) * 100) / 100;
    }
    return 0;
  }

  /** Commission label for selected agent (e.g. "5%" or "₹50/order"). */
  get selectedAgentCommissionLabel(): string {
    const ag = this.selectedAgent;
    if (!ag) return '';
    if (ag.commissionType === 'fixed') {
      const amt = Number(ag.fixedAmount || 0);
      return amt > 0 ? `₹${amt}/order` : '';
    }
    if (ag.commissionType === 'percentage') {
      const rate = Number(ag.commissionRate || 0);
      return rate > 0 ? `${rate}%` : '';
    }
    return '';
  }

  generateOrderNumber(): string {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 1000);
    return `ORD-${timestamp}-${random}`;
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
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.customerAutoDiscountPct = null;
      this.billingAddressSaved = false;
      this.billingAddress = { firstName: '', lastName: '', phone: '', email: '', address: '', city: '', state: '', pin: '', gstin: '' };
      this.billOnCredit = false;
      this.discountType = null;
      this.discountValue = 0;
      this.clearAppliedCoupon();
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
    // Shipping address remains CRM customer address.
    // Billing is optional and only considered when user explicitly saves billing popup.
    this.billingAddressSaved = false;
    this.billingAddress = { firstName: '', lastName: '', phone: '', email: '', address: '', city: '', state: '', pin: '', gstin: '' };
    this.clearAppliedCoupon();
    this.resetCreditNote(true);
    this.calculateTotals(); // Recompute CGST/SGST/IGST with customer state
    this.loadCustomerLastOrder();
    if (this.storeType === 'wholesaler') this.loadCustomerCreditAccount();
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

  /** Wholesaler only: load credit account for selected customer */
  async loadCustomerCreditAccount(): Promise<void> {
    if (!this.storeId || !this.selectedCustomer?.id) {
      this.customerCreditAccount = null;
      return;
    }
    this.customerCreditAccountLoading = true;
    this.customerCreditAccount = null;
    try {
      this.customerCreditAccount = await this.creditService.getAccountByCustomerId(this.storeId, this.selectedCustomer.id);
    } catch (err) {
      console.error('Error loading customer credit:', err);
    } finally {
      this.customerCreditAccountLoading = false;
    }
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
          discount: Number(data['discount'] ?? 0),
          discountType: data['discountType'] ?? null,
          discountValue: data['discountValue'] ?? null,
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
          fixedAmount: Number(data?.fixedAmount || data?.fixedCommissionAmount || 0)
        } as AgentEntry;
      }).filter(a => !!a.name);
      this.agentsList = list;
      if (!this.selectedAgent && list.length > 0) {
        this.selectedAgent = list[0];
      }
    } catch {
      this.agentsList = [];
      this.selectedAgent = null;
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
    if (!this.newCustomer.firstName || !this.newCustomer.phone || !this.newCustomer.email) {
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
        email: this.newCustomer.email,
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

  addProductFromSearch(product: any, preferredSizeLabel?: string): void {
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
      this.addProductFromSearch(result.product, result.preferredSizeLabel);
      this.toast.show('Product added from scan', 'success');
    } else {
      this.searchProducts();
    }
  }

  /** Find product by barcode/SKU. Returns product + preferredSizeLabel when barcode is "baseSKU-Size" (e.g. TESKUR-0014-3XL). */
  async findProductByBarcodeOrSku(code: string): Promise<{ product: any; preferredSizeLabel?: string } | null> {
    const raw = (code || '').replace(/[\r\n\t]+/g, '').trim();
    if (!this.storeId || !raw) return null;
    const normalized = raw.toUpperCase();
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
    } catch (e) {
      console.error('findProductByBarcodeOrSku error', e);
    }
    return null;
  }

  openBarcodeScanner(): void {
    this.showBarcodeScanner = true;
    this.barcodeScanError = '';
    this.barcodeScannerUnsupported = false;
    setTimeout(() => this.startBarcodeCamera(), 300);
  }

  closeBarcodeScanner(): void {
    this.stopBarcodeCamera();
    this.showBarcodeScanner = false;
    this.barcodeScanError = '';
    this.productSearchInput?.nativeElement?.focus();
  }

  private async startBarcodeCamera(): Promise<void> {
    const video = this.barcodeVideo?.nativeElement;
    if (!video) return;
    const win = window as any;
    if (!win.BarcodeDetector) {
      this.barcodeScannerUnsupported = true;
      return;
    }
    try {
      this.barcodeDetector = new win.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar'] });
      this.barcodeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = this.barcodeStream;
      await video.play();
      this.detectBarcodeLoop(video);
    } catch (e: any) {
      console.error('Barcode camera error', e);
      this.barcodeScanError = e?.message || 'Camera access failed. Use the search box with a connected scanner.';
      this.barcodeScannerUnsupported = true;
    }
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
    if (!code?.trim()) return;
    this.playScanBeep();
    this.stopBarcodeCamera();
    const result = await this.findProductByBarcodeOrSku(code);
    if (result?.product) {
      this.addProductFromSearch(result.product, result.preferredSizeLabel);
      this.toast.show('Product added from scan', 'success');
    } else {
      this.toast.show('Product not found for barcode: ' + code, 'error');
      this.showBarcodeScanner = false;
      return;
    }
    this.closeBarcodeScanner();
  }

  private stopBarcodeCamera(): void {
    if (this.barcodeScanRaf != null) {
      cancelAnimationFrame(this.barcodeScanRaf);
      this.barcodeScanRaf = null;
    }
    if (this.barcodeStream) {
      this.barcodeStream.getTracks().forEach(t => t.stop());
      this.barcodeStream = null;
    }
    const video = this.barcodeVideo?.nativeElement;
    if (video && video.srcObject) {
      video.srcObject = null;
    }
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

  /** One POS line per color · size; optional color · set from variant.setConfig (or legacy product.setConfig). */
  private buildColorVariantSizeOptions(product: any): SizeOption[] {
    const basePrice = Number(product.price ?? 0);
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
          let price = configuredSetLabels.reduce((sum, lbl) => {
            const match = rows.find((s: any) => s.label === lbl);
            return sum + Number(match?.price ?? basePrice);
          }, 0);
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
        const price = Number(size.price ?? basePrice);
        const color = (v.color || '').trim() || 'Color';
        options.push({
          id: variantStockKey(String(v.id), String(label)),
          label: `${color} · ${label}`,
          type: 'single',
          sizes: [label],
          price,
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

  /** Display label for the selected size in order (no dropdown – size is fixed from barcode/card). */
  getSelectedSizeLabel(item: OrderItem): string {
    const option = this.getSelectedOption(item);
    return option?.label ?? '—';
  }

  onSizeOptionChange(item: OrderItem): void {
    const option = this.getSelectedOption(item);
    if (!option) return;
    
    // Update price
    item.price = option.price;
    
    // Update available inventory for new size
    if (item.originalProduct) {
      item.availableInventory = this.getAvailableInventory(item.originalProduct, option);
      
      // Check if current quantity exceeds new size inventory
      if (item.availableInventory !== undefined && item.qty > item.availableInventory) {
        this.toast.show(`Only ${item.availableInventory} quantity available for this size. Quantity adjusted.`, 'error');
        item.qty = item.availableInventory;
      }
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
        this.toast.show(`Only ${availableInventory} quantity available for this size`, 'error');
        return;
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
        originalProduct: product,
        salesPersons: this.getDefaultItemSalesPersons()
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

  updateQuantity(item: OrderItem, change: number): void {
    const newQty = Math.max(1, item.qty + change);
    
    // Check inventory if available
    if (item.availableInventory !== undefined && newQty > item.availableInventory) {
      this.toast.show(`Only ${item.availableInventory} quantity available for this size`, 'error');
      return;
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

    // Check inventory if available and adjust if needed
    if (item.availableInventory !== undefined && item.qty > item.availableInventory) {
      this.toast.show(`Only ${item.availableInventory} quantity available for this size. Quantity adjusted to ${item.availableInventory}`, 'error');
      item.qty = item.availableInventory;
      item.total = item.price * item.qty;
      this.calculateTotals();
      
      // Update input field value if event is provided
      if (event) {
        const inputElement = event.target as HTMLInputElement;
        if (inputElement) {
          inputElement.value = item.availableInventory.toString();
        }
      }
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

    // Discount (profile/manual + coupon)
    let profileDiscountAmount = 0;
    if (this.discountType && this.discountValue != null && this.discountValue > 0) {
      if (this.discountType === 'percentage') {
        profileDiscountAmount = Math.round((totalBeforeDiscount * Math.min(100, this.discountValue) / 100) * 100) / 100;
      } else {
        profileDiscountAmount = Math.round(Math.min(totalBeforeDiscount, this.discountValue) * 100) / 100;
      }
    }
    let couponDiscountAmount = 0;
    if (this.appliedCoupon) {
      const baseAfterProfile = Math.max(0, totalBeforeDiscount - profileDiscountAmount);
      couponDiscountAmount = this.calculateCouponDiscountAmount(this.appliedCoupon, baseAfterProfile);
      this.appliedCoupon.discountAmount = couponDiscountAmount;
    }
    const totalDiscount = Math.min(totalBeforeDiscount, profileDiscountAmount + couponDiscountAmount);
    this.totals.discount = Math.round(totalDiscount * 100) / 100;
    this.totals.total = Math.round((totalBeforeDiscount - this.totals.discount) * 100) / 100;

    this.recalculateCreditNoteAdjustment();
    if (this.showPaymentModal) {
      this.calculateChange();
    }
  }

  private getCurrentTotalBeforeDiscount(): number {
    return Math.round((Number(this.totals.subtotal || 0) + Number(this.totals.tax || 0) + Number(this.totals.shipping || 0)) * 100) / 100;
  }

  private calculateCouponDiscountAmount(
    coupon: { discountType: 'percentage' | 'fixed'; discountValue: number; maxValue?: number | null },
    baseAmount: number
  ): number {
    let amount = 0;
    if (coupon.discountType === 'percentage') {
      amount = Math.round((baseAmount * Math.min(100, Number(coupon.discountValue || 0)) / 100) * 100) / 100;
    } else {
      amount = Math.round(Math.min(baseAmount, Number(coupon.discountValue || 0)) * 100) / 100;
    }
    if (coupon.maxValue && Number(coupon.maxValue) > 0) {
      amount = Math.min(amount, Number(coupon.maxValue));
    }
    return Math.max(0, Math.round(amount * 100) / 100);
  }

  async applyCouponCode(): Promise<void> {
    const code = String(this.couponCodeInput || '').trim().toUpperCase();
    this.couponError = '';
    if (!code) {
      this.couponError = 'Enter coupon code';
      return;
    }
    if (!this.storeId) {
      this.couponError = 'Store not found';
      return;
    }
    if (this.orderItems.length === 0) {
      this.couponError = 'Add items before applying coupon';
      return;
    }

    this.applyingCoupon = true;
    try {
      const couponsRef = collection(this.firestore, `stores/${this.storeId}/coupons`);
      const q = query(couponsRef, where('code', '==', code), limit(1));
      const snap = await getDocs(q);
      if (snap.empty) {
        this.couponError = 'Invalid coupon code';
        return;
      }

      const couponDoc = snap.docs[0];
      const coupon: any = couponDoc.data();
      const now = new Date();
      const validFrom = coupon?.validFrom?.toDate?.() || (coupon?.validFrom ? new Date(coupon.validFrom) : null);
      const validTo = coupon?.validTo?.toDate?.() || (coupon?.validTo ? new Date(coupon.validTo) : null);

      if (!coupon?.active) {
        this.couponError = 'Coupon is inactive';
        return;
      }
      if (validFrom && now < validFrom) {
        this.couponError = 'Coupon is not active yet';
        return;
      }
      if (validTo && now > validTo) {
        this.couponError = 'Coupon has expired';
        return;
      }
      if (coupon?.usageLimit && Number(coupon.usedCount || 0) >= Number(coupon.usageLimit)) {
        this.couponError = 'Coupon usage limit reached';
        return;
      }
      if (Array.isArray(coupon?.assignedUsers) && coupon.assignedUsers.length > 0) {
        if (!this.selectedCustomer?.id || !coupon.assignedUsers.includes(this.selectedCustomer.id)) {
          this.couponError = 'Coupon not applicable for selected customer';
          return;
        }
      }

      const totalBeforeDiscount = this.getCurrentTotalBeforeDiscount();
      const minValue = Number(coupon.minValue || 0);
      if (totalBeforeDiscount < minValue) {
        this.couponError = `Coupon requires minimum order ₹${minValue.toFixed(2)}`;
        return;
      }

      this.appliedCoupon = {
        id: couponDoc.id,
        code: String(coupon.code || code),
        discountType: coupon.discountType === 'fixed' ? 'fixed' : 'percentage',
        discountValue: Number(coupon.discountValue || 0),
        minValue,
        maxValue: coupon.maxValue ?? null,
        discountAmount: 0
      };
      this.calculateTotals();
      this.toast.show(`Coupon ${this.appliedCoupon.code} applied`, 'success');
    } catch (error) {
      console.error('Coupon apply failed', error);
      this.couponError = 'Failed to apply coupon';
    } finally {
      this.applyingCoupon = false;
    }
  }

  clearAppliedCoupon(): void {
    this.appliedCoupon = null;
    this.couponCodeInput = '';
    this.couponError = '';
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

  private roundMoney(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }

  private parseMoney(value: any): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  private getCreditNoteRemainingAmount(note: any): number {
    const total = this.parseMoney(note?.amount);
    const redeemed = this.parseMoney(note?.redeemedAmount);
    return this.roundMoney(Math.max(0, total - redeemed));
  }

  onCreditNoteUseAmountChange(note: any): void {
    if (!note) return;
    const maxUsable = this.roundMoney(
      Math.max(
        0,
        this.parseMoney(note.maxUsableAmount ?? this.getCreditNoteRemainingAmount(note))
      )
    );
    const requested = Math.max(0, this.parseMoney(note.manualUseAmount));
    note.manualUseAmount = this.roundMoney(Math.min(requested, maxUsable));
    this.recalculateCreditNoteAdjustment();
    this.calculateChange();
  }

  private recalculateCreditNoteAdjustment(): void {
    if (this.appliedCreditNotes.length === 0) {
      this.creditNoteDeduction = 0;
      return;
    }
    
    let remainingTotal = this.totals.total;
    let totalDeduction = 0;
    
    // Calculate deduction for each credit note, respecting order and manual usage amount.
    for (const note of this.appliedCreditNotes) {
      const maxUsable = this.roundMoney(
        Math.max(
          0,
          this.parseMoney(note.maxUsableAmount ?? this.getCreditNoteRemainingAmount(note))
        )
      );
      const manualRequested = note.manualUseAmount == null
        ? maxUsable
        : Math.max(0, this.parseMoney(note.manualUseAmount));
      const usableForThisOrder = Math.min(maxUsable, manualRequested);
      note.manualUseAmount = this.roundMoney(usableForThisOrder);
      const noteDeduction = this.roundMoney(Math.min(usableForThisOrder, remainingTotal));
      note.deductionAmount = noteDeduction;
      totalDeduction += noteDeduction;
      remainingTotal = Math.max(0, remainingTotal - noteDeduction);
    }
    
    this.creditNoteDeduction = this.roundMoney(totalDeduction);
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
      const availableAmount = this.getCreditNoteRemainingAmount(noteData);
      if (availableAmount <= 0) {
        this.creditNoteError = 'Credit note has no available balance';
        return;
      }

      const newNote = {
        id: noteId,
        refPath: noteRef.path,
        deductionAmount: 0,
        ...noteData,
        maxUsableAmount: availableAmount,
        manualUseAmount: availableAmount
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
    const status = String(noteData.status || '').toLowerCase();
    if (status && !['issued', 'pending', 'partially_complete'].includes(status)) {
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
    this.showPaymentModal = true;
    this.paymentModes.forEach((p) => {
      p.enabled = false;
      p.amount = 0;
    });
    const cashMode = this.paymentModes.find((p) => p.method === 'cash');
    if (cashMode) {
      cashMode.enabled = true;
      cashMode.amount = this.getPayableTotal();
    }
    this.calculateChange();
  }

  calculateChange(): void {
    const payable = this.getPayableTotal();
    const paid = this.calculateSelectedPaymentTotal() + this.creditNoteDeduction;
    this.change = Math.max(0, Math.round((paid - payable) * 100) / 100);
  }

  togglePaymentMode(method: string): void {
    const payment = this.paymentModes.find(p => p.method === method);
    if (payment) {
      if (!payment.enabled && this.isPaymentAllocationComplete()) {
        return;
      }
      payment.enabled = !payment.enabled;
      if (!payment.enabled) {
        payment.amount = 0;
      } else {
        const remaining = Math.max(0, this.getPayableAfterCreditNotes() - this.calculateSelectedPaymentTotal());
        payment.amount = Math.round(remaining * 100) / 100;
      }
    }
    this.calculateChange();
  }

  calculateSelectedPaymentTotal(): number {
    return this.paymentModes
      .filter(p => p.enabled)
      .reduce((sum, p) => sum + (p.amount || 0), 0);
  }

  roundPaymentAmount(payment: any): void {
    if (payment.amount !== null && payment.amount !== undefined) {
      payment.amount = Math.round(payment.amount * 100) / 100;
    } else {
      payment.amount = 0;
    }
    const maxAllowed = this.getMaxAllowedForMode(payment?.method);
    if (payment.amount > maxAllowed) {
      payment.amount = maxAllowed;
    }
    this.calculateChange();
  }

  onPaymentAmountChange(payment: any, nextValue?: number | string): void {
    if (!payment?.enabled) return;
    const parsed = Number(nextValue ?? payment.amount ?? 0);
    payment.amount = Math.max(0, Number.isFinite(parsed) ? parsed : 0);
    const maxAllowed = this.getMaxAllowedForMode(payment?.method);
    if (payment.amount > maxAllowed) {
      payment.amount = maxAllowed;
    }
    payment.amount = Math.round(payment.amount * 100) / 100;
    this.calculateChange();
  }

  private getPayableAfterCreditNotes(): number {
    // `getPayableTotal()` already accounts for credit note deduction.
    return this.getPayableTotal();
  }

  isPaymentAllocationComplete(): boolean {
    const payableAfterCredits = this.getPayableAfterCreditNotes();
    if (payableAfterCredits <= 0.01) return false;
    return this.calculateSelectedPaymentTotal() >= (payableAfterCredits - 0.01);
  }

  shouldShowPaymentMode(payment: { enabled: boolean }): boolean {
    if (payment?.enabled) return true;
    return !this.isPaymentAllocationComplete();
  }

  isPaymentModeLocked(payment: { enabled: boolean }): boolean {
    return !payment?.enabled && this.isPaymentAllocationComplete();
  }

  getMaxAllowedForMode(method: string): number {
    const othersTotal = this.paymentModes
      .filter((p) => p.enabled && p.method !== method)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return Math.max(0, Math.round((this.getPayableAfterCreditNotes() - othersTotal) * 100) / 100);
  }

  getRemainingPaymentAmount(): number {
    const paid = this.calculateSelectedPaymentTotal();
    const totalPaid = paid + this.creditNoteDeduction;
    return Math.max(0, this.getPayableTotal() - totalPaid);
  }

  getPaymentChange(): number {
    const paid = this.calculateSelectedPaymentTotal();
    const totalPaid = paid + this.creditNoteDeduction;
    return Math.max(0, totalPaid - this.getPayableTotal());
  }
  
  getTotalPaidWithCreditNotes(): number {
    return this.calculateSelectedPaymentTotal() + this.creditNoteDeduction;
  }
  
  getRemainingBalance(): number {
    const totalPaid = this.getTotalPaidWithCreditNotes();
    return Math.max(0, this.getPayableTotal() - totalPaid);
  }

  isPaymentSelectionValid(): boolean {
    const atLeastOneEnabled = this.paymentModes.some(p => p.enabled && p.amount > 0);
    return atLeastOneEnabled;
  }

  getSelectedPaymentMethodString(): string {
    const enabledPayments = this.paymentModes
      .filter(p => p.enabled && p.amount > 0)
      .map(p => `${this.getPaymentLabel(p.method)}: ₹${p.amount.toFixed(2)}`)
      .join(', ');
    return enabledPayments || 'Unpaid';
  }

  getPaymentLabel(method: string): string {
    const labels: Record<string, string> = {
      cash: 'Cash',
      card: 'Card',
      upi: 'UPI',
      bankTransfer: 'Bank Transfer'
    };
    return labels[method] || method;
  }

  async processPayment(): Promise<void> {
    if (this.isPublishRestrictedForCurrentUser) {
      this.toast.show('You can only create Draft Invoice. Publish is allowed for Admin / Account Manager / Account Executive.', 'error');
      return;
    }
    // Allow partial payments - no strict validation needed
    // Calculate total paid amount
    let totalPaid = 0;
    
    totalPaid = this.calculateSelectedPaymentTotal();
    if ((totalPaid + this.creditNoteDeduction) <= 0) {
      this.toast.show('Please select at least one payment mode and amount', 'error');
      return;
    }
    
    // Add credit note deductions to total paid
    totalPaid += this.creditNoteDeduction;
    
    const payableTotal = this.getPayableTotal();
    const remainingBalance = Math.max(0, payableTotal - totalPaid);
    const isFullPayment = remainingBalance <= 0.01; // Allow small rounding differences

    if (!this.selectedCustomer) {
      this.toast.show('Please select a customer', 'error');
      return;
    }

    // Wholesaler only: block order if "Bill on credit" is checked and limit exceeded or account on hold/blocked
    if (this.storeType === 'wholesaler' && this.billOnCredit && this.customerCreditAccount) {
      const acc = this.customerCreditAccount;
      if (acc.status === 'on_hold' || acc.status === 'blocked') {
        this.toast.show('Credit account is on hold or blocked. Order cannot be placed.', 'error');
        return;
      }
      const newOutstanding = (acc.outstandingAmount || 0) + payableTotal;
      if (newOutstanding > (acc.limitInr || 0)) {
        this.toast.show(
          `Order total (₹${payableTotal.toFixed(2)}) exceeds available credit. Limit: ₹${(acc.limitInr || 0).toFixed(2)}, Outstanding: ₹${(acc.outstandingAmount || 0).toFixed(2)}.`,
          'error'
        );
        return;
      }
    }

    this.loading = true;
    const appliedCreditNotes = this.appliedCreditNotes.filter(note => Number(note.deductionAmount || 0) > 0);
    const creditNoteDeduction = this.roundMoney(
      appliedCreditNotes.reduce((sum, note) => sum + Number(note.deductionAmount || 0), 0)
    );

    try {
      this.calculateTotals(); // Ensure CGST/SGST/IGST use current store + customer state before order and invoice
      const userId = await this.authService.getCurrentUserId();
      if (!userId) throw new Error('User not authenticated');

    const orderTotal = Math.round(this.totals.total * 100) / 100;
      
      // For POS orders: Order status is always "delivered"
      // Payment status: "complete" for full payment, "partial" for partial payment
      const paymentStatus = isFullPayment ? 'complete' : 'partial';
      
      const orderData: any = {
        channel: 'POS',
        paymentMethod: this.getSelectedPaymentMethodString(),
        pricingMode: this.pricingMode,
        location: this.selectedLocation, // 🎯 Store location info
        status: 'Delivered', // POS orders always have "Delivered" status (capitalized to match status dropdown)
        paymentStatus: paymentStatus, // Payment status: "complete" or "partial"
        createdAt: Timestamp.now(),
        firstName: this.selectedCustomer.firstName || '',
        lastName: this.selectedCustomer.lastName || '',
        email: this.selectedCustomer.email || '',
        phone: this.selectedCustomer.phone || '',
        address: this.selectedCustomer.address || '',
        apartment: this.selectedCustomer.apartment || '',
        landmark: this.selectedCustomer.landmark || '',
        city: this.selectedCustomer.city || '',
        state: this.selectedCustomer.state || '',
        pin: this.selectedCustomer.pin || '',
        customerId: this.selectedCustomer.id,
        items: this.orderItems.map(item => {
          const option = this.getSelectedOption(item);
          const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
          return {
          id: item.productId,
          productId: item.productId,
          name: item.name,
          quantity: item.qty,
          unitPrice: item.price,
          total: item.total,
            selectedOptionId: option?.id || '',
            selectedSize: option?.label || '',
            selectedSizes: option?.sizes || [],
            isSet: option?.type === 'set',
            pieceCount: pieceCount, // 🎯 Added for correct GST slab logic (rate based on price per piece)
            photos: [item.photo].filter(Boolean),
            salesPersons: (item.salesPersons || []).map((sp) => ({ id: sp.id, name: sp.name }))
          };
        }),
        subtotal: this.totals.subtotal,
        discount: this.totals.discount || 0,
        // Store null when no discountType/value instead of undefined (Firestore does not allow undefined)
        discountType: this.discountType ?? null,
        discountValue: this.discountValue ?? null,
        couponCode: this.appliedCoupon?.code || null,
        couponId: this.appliedCoupon?.id || null,
        couponDiscount: this.appliedCoupon?.discountAmount || 0,
        shipping: this.totals.shipping,
        tax: {
          cgst: this.totals.cgst || 0,
          sgst: this.totals.sgst || 0,
          igst: this.totals.igst || 0,
          total: this.totals.tax
        },
        total: orderTotal,
        originalTotal: orderTotal,
        paidAmount: Math.round(totalPaid * 100) / 100, // Total amount paid (including credit notes)
        balance: Math.round(remainingBalance * 100) / 100, // Remaining balance
        invoiceFormat: this.invoiceFormat,
        payments: [],
        salesPersonId: this.selectedSalesPerson?.id || null,
        salesPersonName: this.selectedSalesPerson?.name || '',
        agentId: this.isManufacturerStore ? (this.selectedAgent?.id || null) : null,
        agentName: this.isManufacturerStore ? (this.selectedAgent?.name || '') : '',
        salesPersonCommissionAmount: this.selectedSalesPerson ? this.selectedSalesPersonCommission : null
      };
      if (this.isManufacturerStore && this.hasBillingAddressSaved) {
        orderData.billingAddress = { ...this.billingAddress };
      }

      // Add credit note payments
      if (appliedCreditNotes.length > 0) {
        orderData.creditNoteAdjustment = {
          creditNoteIds: appliedCreditNotes.map(note => note.id),
          creditNoteAmount: creditNoteDeduction,
          originalTotal: orderTotal,
          appliedAt: Timestamp.now()
        };

        // Add payment entry for each credit note
        for (const note of appliedCreditNotes) {
          if (note.deductionAmount > 0) {
            orderData.payments.push({
              amount: Math.round(note.deductionAmount * 100) / 100,
              mode: 'credit-note',
              creditNoteId: note.id,
              createdAt: Timestamp.now()
            });
          }
        }
      }
      
      // Add selected payment mode payments
      for (const payment of this.paymentModes) {
        if (payment.enabled && payment.amount > 0) {
          const paymentAmount = Math.round(payment.amount * 100) / 100;
          orderData.payments.push({
            amount: paymentAmount,
            mode: payment.method,
            createdAt: Timestamp.now()
          });
        }
      }

      if (!orderData.payments.some((p: any) => p.mode !== 'credit-note') && totalPaid > this.creditNoteDeduction) {
        const fallbackAmount = totalPaid - this.creditNoteDeduction;
        orderData.payments.push({
          amount: Math.round(fallbackAmount * 100) / 100,
          mode: 'cash',
          createdAt: Timestamp.now()
        });
      }

      // Generate order number
      const orderNumber = this.generateOrderNumber();
      orderData.orderNumber = orderNumber;

      let savedOrderId = '';

      // Create order in transaction
      // IMPORTANT: Firestore transactions require ALL reads before ALL writes
      const creditNoteRefs = appliedCreditNotes.map(note => 
        doc(this.firestore, note.refPath || `stores/${this.storeId}/creditNotes/${note.id}`)
      );
      const creditNoteSnaps: any[] = [];
      const originalCreditOrderRefs: any[] = [];
      const originalCreditOrderSnaps: any[] = [];

      await runTransaction(this.firestore, async (t) => {
        // STEP 1: Read all products first (ALL READS FIRST)
        const productRefs: any[] = [];
        const productSnaps: any[] = [];
        
        for (const item of this.orderItems) {
          const productRef = doc(this.firestore, `stores/${this.storeId}/products/${item.productId}`);
          productRefs.push(productRef);
          const productSnap = await t.get(productRef);
          productSnaps.push({ ref: productRef, snap: productSnap, item: item });
        }

        // Read all credit notes
        for (let i = 0; i < creditNoteRefs.length; i++) {
          const creditNoteRef = creditNoteRefs[i];
          const creditNoteSnap = await t.get(creditNoteRef);
          if (!creditNoteSnap.exists()) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} not found`);
          }
          const creditNoteData = creditNoteSnap.data() as any;
          const noteStatus = String(creditNoteData['status'] || '').toLowerCase();
          if (noteStatus && !['issued', 'pending', 'partially_complete'].includes(noteStatus)) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} already used or void`);
          }
          const remainingAmount = this.roundMoney(
            Math.max(0, Number(creditNoteData['amount'] || 0) - Number(creditNoteData['redeemedAmount'] || 0))
          );
          if (remainingAmount <= 0) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} has no available balance`);
          }
          const noteCustomerId = creditNoteData['customerId'] || creditNoteData['customer']?.id || null;
          if (noteCustomerId && noteCustomerId !== this.selectedCustomer.id) {
            throw new Error(`Credit note ${appliedCreditNotes[i].id} belongs to another customer`);
          }
          creditNoteSnaps.push(creditNoteSnap);
          
          if (creditNoteData['orderId']) {
            const originalCreditOrderRef = doc(this.firestore, `stores/${this.storeId}/orders/${creditNoteData['orderId']}`);
            originalCreditOrderRefs.push(originalCreditOrderRef);
            const originalCreditOrderSnap = await t.get(originalCreditOrderRef);
            originalCreditOrderSnaps.push(originalCreditOrderSnap);
          } else {
            originalCreditOrderRefs.push(null);
            originalCreditOrderSnaps.push(null);
          }
        }

        // STEP 2: Now do all writes (ALL WRITES AFTER READS)
        // Create order
        const orderRef = doc(collection(this.firestore, `stores/${this.storeId}/orders`));
        savedOrderId = orderRef.id;
        t.set(orderRef, orderData);

        // Update inventory for all products
        for (const { ref: productRef, snap: productSnap, item } of productSnaps) {
          if (productSnap.exists()) {
            const product = productSnap.data();
            const option = this.getSelectedOption(item);
            if (!option) continue;
            const locId = this.userLocationId || this.selectedLocation?.id || 'primary';
            const isMain = locId === 'primary';
            if (product?.['useColorVariants'] && Array.isArray(product['colorVariants'])) {
              if (isMain) {
                const colorVariants = (product['colorVariants'] as any[]).map((v: any) => ({
                  ...v,
                  sizes: (v.sizes || []).map((s: any) => ({ ...s }))
                }));
                if (option.variantId) {
                  const v = colorVariants.find((x: any) => String(x.id) === String(option.variantId));
                  const labels: string[] =
                    option.type === 'set' && Array.isArray(option.sizes) && option.sizes.length
                      ? option.sizes.map((x: string) => String(x))
                      : option.sizes?.[0]
                        ? [String(option.sizes[0])]
                        : [];
                  if (v && labels.length) {
                    for (const label of labels) {
                      const srow = v.sizes.find((s: any) => s.label === label);
                      if (srow) {
                        srow.inventory = Math.max(0, (Number(srow.inventory) || 0) - item.qty);
                      }
                    }
                  }
                }
                const newSizes = aggregateSizesFromColorVariants(colorVariants as any);
                const totalInventory = totalInventoryFromColorVariants(colorVariants as any);
                t.update(productRef, { colorVariants, sizes: newSizes, totalInventory });
              } else {
                const locationStock: Record<string, Record<string, number>> =
                  (product?.['locationStock'] && typeof product?.['locationStock'] === 'object')
                    ? { ...product['locationStock'] }
                    : {};
                const branch = { ...(locationStock[locId] || {}) };
                for (const sizeLabel of option.sizes || []) {
                  const key = option.variantId
                    ? variantStockKey(String(option.variantId), String(sizeLabel))
                    : String(sizeLabel);
                  const current = Math.max(0, Number(branch[key] || 0) || 0);
                  branch[key] = Math.max(0, current - item.qty);
                }
                locationStock[locId] = branch;
                t.update(productRef, { locationStock });
              }
            } else {
              const sizes = product?.['sizes'] || [];
              if (isMain) {
                const updatedSizes = sizes.map((s: any) => {
                  if (option.sizes?.includes(s.label)) {
                    return { ...s, inventory: Math.max(0, (s.inventory || 0) - item.qty) };
                  }
                  return s;
                });
                t.update(productRef, { sizes: updatedSizes });
              } else {
                const locationStock: Record<string, Record<string, number>> =
                  (product?.['locationStock'] && typeof product?.['locationStock'] === 'object') ? { ...product['locationStock'] } : {};
                const branch = { ...(locationStock[locId] || {}) };
                for (const sizeLabel of option.sizes || []) {
                  const current = Math.max(0, Number(branch[sizeLabel] || 0) || 0);
                  branch[sizeLabel] = Math.max(0, current - item.qty);
                }
                locationStock[locId] = branch;
                t.update(productRef, { locationStock });
              }
            }
          }
        }

        // Update all credit notes
        const redemptionTimestamp = Timestamp.now();
        for (let i = 0; i < creditNoteRefs.length; i++) {
          const creditNoteRef = creditNoteRefs[i];
          const note = appliedCreditNotes[i];
          const noteDeduction = note.deductionAmount || 0;
          const currentNoteData = creditNoteSnaps[i].data() as any;
          const currentRedeemedAmount = this.roundMoney(Number(currentNoteData['redeemedAmount'] || 0));
          const noteTotalAmount = this.roundMoney(Number(currentNoteData['amount'] || 0));
          const nextRedeemedAmount = this.roundMoney(currentRedeemedAmount + noteDeduction);
          const remainingAmount = this.roundMoney(Math.max(0, noteTotalAmount - nextRedeemedAmount));
          const nextStatus =
            nextRedeemedAmount <= 0
              ? 'pending'
              : remainingAmount <= 0
                ? 'complete'
                : 'partially_complete';
          
          t.update(creditNoteRef, {
            status: nextStatus,
            redeemedAt: redemptionTimestamp,
            redeemedOrderId: savedOrderId,
            redeemedOrderNumber: orderNumber,
            redeemedAmount: nextRedeemedAmount,
            remainingAmount,
            redeemedBy: userId
          });

          if (originalCreditOrderRefs[i] && originalCreditOrderSnaps[i]?.exists()) {
            const originalData = originalCreditOrderSnaps[i].data();
            const updatedCreditNotes = (originalData.creditNotes || []).map((cn: any) => {
              if (cn.id === note.id) {
                return {
                  ...cn,
                  status: nextStatus,
                  redeemedAt: redemptionTimestamp,
                  redeemedOrderId: savedOrderId,
                  redeemedOrderNumber: orderNumber,
                  redeemedAmount: nextRedeemedAmount,
                  remainingAmount,
                  redeemedBy: userId
                };
              }
              return cn;
            });
            t.update(originalCreditOrderRefs[i], { creditNotes: updatedCreditNotes });
          }
        }
      });

      // Wholesaler + Bill on credit: record credit sale so limit/utilization updates
      if (this.storeType === 'wholesaler' && this.billOnCredit && this.customerCreditAccount && this.selectedCustomer) {
        try {
          await this.creditService.addTransaction(this.storeId, {
            creditAccountId: this.customerCreditAccount.id,
            customerId: this.selectedCustomer.id,
            type: 'credit_sale',
            reference: orderNumber,
            amount: payableTotal,
            orderId: savedOrderId,
            status: 'pending',
          });
        } catch (creditErr) {
          console.error('Credit transaction record failed', creditErr);
          this.toast.show('Order saved but credit balance could not be updated.', 'error');
        }
      }

      this.toast.show('Order saved successfully!', 'success');
      
      // Download invoice immediately after order is saved
      try {
        const customerData = this.getInvoiceCustomerData();
        const sel = this.selectedCustomer;
        (customerData as any).transporterName = sel?.transporterName || '';
        (customerData as any).transporterGstin = this.resolveTransporterGstinForInvoice(sel);
        this.applyInvoiceAgentMeta(customerData, sel);

        const invoiceData: InvoiceData = {
          orderId: savedOrderId,
          orderNumber: orderNumber,
          invoiceTitle: this.status === 'draft' ? 'POS SALES INVOICE' : 'TAX INVOICE',
          date: new Date(),
          customer: customerData,
          items: this.orderItems.map(item => {
            const option = this.getSelectedOption(item);
            const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
            // Calculate tax rate based on price slabs (effective price per piece)
            const taxRate = getGstRate(item.price, pieceCount) * 100;
            const lineSizes = this.invoiceLineSizeTokens(option);
            return {
            name: item.name,
            sku: item.sku,
              size: option?.label || '',
              sizes: lineSizes,
              selectedSetSizes: lineSizes,
            hsn: '621142', // Default HSN for garments
            quantity: item.qty,
            unitPrice: item.price,
            total: item.total,
            taxRate: taxRate,
            pieceCount: pieceCount,
            isSet: option?.type === 'set'
            };
          }),
          subtotal: this.totals.subtotal,
          shipping: this.totals.shipping,
          tax: this.totals.tax,
          discount: this.totals.discount || this.discountValue || 0,
          total: orderTotal,
          paymentMethod: this.getSelectedPaymentMethodString(),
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
          igst: this.calculateIGST()
        };
        
        // Update customer with GSTIN
        invoiceData.customer.gstin = customerData.gstin || '';

        // Download invoice with selected format immediately
        await this.invoiceService.downloadInvoice(invoiceData, this.invoiceFormat, this.storeId, this.storeType);
        
        // Automatically send invoice email to customer
        await this.sendOrderInvoiceEmail(invoiceData, savedOrderId, orderNumber);
      } catch (invoiceError) {
        console.error('Invoice download error:', invoiceError);
        // Don't fail the transaction if invoice download fails
        this.toast.show('Order saved but invoice download failed', 'error');
      }

      // Reset
      this.orderItems = [];
      this.selectedCustomer = null;
      this.customerSearch = '';
      this.billingAddress = { firstName: '', lastName: '', phone: '', email: '', address: '', city: '', state: '', pin: '', gstin: '' };
      this.billingAddressSaved = false;
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.customerAutoDiscountPct = null;
      this.billOnCredit = false;
      this.removeCreditNote();
      this.discountType = null;
      this.discountValue = 0;
      this.clearAppliedCoupon();
      this.resetPosShippingFields();
      this.calculateTotals();
      this.showPaymentModal = false;
    } catch (error: any) {
      console.error('Payment error:', error);
      let errorMessage = 'Failed to process payment';
      if (error.message) {
        errorMessage = error.message;
      } else if (error.code) {
        errorMessage = `Error: ${error.code}`;
      }
      this.toast.show(errorMessage, 'error');
    } finally {
      this.loading = false;
    }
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
      this.calculateTotals(); // Ensure CGST/SGST/IGST use current store + customer state before saving
      const orderTotal = Math.round(this.totals.total * 100) / 100;
      const draftData: any = {
        channel: 'POS',
        status: 'draft',
        paymentStatus: 'draft',
        pricingMode: this.pricingMode,
        location: this.selectedLocation || null,
        createdAt: Timestamp.now(),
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
            sku: item.sku || '',
            quantity: item.qty,
            unitPrice: item.price,
            total: item.total,
            selectedOptionId: option?.id || '',
            selectedSize: option?.label || '',
            selectedSizes: option?.sizes || [],
            isSet: option?.type === 'set',
            pieceCount: pieceCount,
            photo: photoUrl,
            photos: photoUrl ? [photoUrl] : [],
            salesPersons: (item.salesPersons || []).map((sp) => ({ id: sp.id, name: sp.name }))
          };
        }),
        subtotal: this.totals.subtotal,
        discount: this.totals.discount || 0,
        // Store null when discount is "None" so Firestore accepts the value
        discountType: this.discountType ?? null,
        discountValue: this.discountValue ?? null,
        couponCode: this.appliedCoupon?.code || null,
        couponId: this.appliedCoupon?.id || null,
        couponDiscount: this.appliedCoupon?.discountAmount || 0,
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
        salesPersonId: this.selectedSalesPerson?.id || null,
        salesPersonName: this.selectedSalesPerson?.name || '',
        agentId: this.isManufacturerStore ? (this.selectedAgent?.id || null) : null,
        agentName: this.isManufacturerStore ? (this.selectedAgent?.name || '') : '',
        orderNumber: this.generateOrderNumber()
      };
      if (this.isManufacturerStore && this.hasBillingAddressSaved) {
        draftData.billingAddress = { ...this.billingAddress };
      }
      const draftRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      const docRef = await addDoc(draftRef, draftData);
      const savedDraftId = docRef.id;
      this.activeDraftId = savedDraftId;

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
          invoiceTitle: 'POS SALES INVOICE',
          date: new Date(),
          customer: customerData,
          items: this.orderItems.map(item => {
            const option = this.getSelectedOption(item);
            const pieceCount = (option?.type === 'set' && option?.sizes?.length) ? option.sizes.length : 1;
            const taxRate = getGstRate(item.price, pieceCount) * 100;
            const lineSizes = this.invoiceLineSizeTokens(option);
            return {
              name: item.name,
              sku: item.sku,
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
          igst: this.calculateIGST()
        };

        await this.invoiceService.downloadInvoice(invoiceData, this.invoiceFormat, this.storeId, this.storeType);
      } catch (invoiceError) {
        console.error('Draft invoice download error:', invoiceError);
      }

      this.toast.show('Order saved as draft. Invoice downloaded.', 'success');
      this.orderItems = [];
      this.selectedCustomer = null;
      this.customerSearch = '';
      this.customerLastOrder = null;
      this.customerCreditAccount = null;
      this.billOnCredit = false;
      this.removeCreditNote();
      this.discountType = null;
      this.discountValue = 0;
      this.clearAppliedCoupon();
      this.resetPosShippingFields();
      this.calculateTotals();
      await this.loadOpenDrafts();
    } catch (e: any) {
      console.error('Draft save error:', e);
      this.toast.show(e?.message || 'Failed to save draft', 'error');
    } finally {
      this.loading = false;
    }
  }

  payNow(): void {
    if (this.isPublishRestrictedForCurrentUser) {
      this.toast.show('You can only create Draft Invoice. Publish is allowed for Admin / Account Manager / Account Executive.', 'error');
      return;
    }
    this.openPaymentModal();
  }

  getTruncatedTitle(title: string): string {
    if (!title) return '';
    const words = title.trim().split(/\s+/);
    if (words.length <= 2) return title;
    return words.slice(0, 2).join(' ') + '...';
  }

  // ================= Automatic Email Send After Order =================
  private async sendOrderInvoiceEmail(invoiceData: InvoiceData, orderId: string, orderNumber: string) {
    const customerEmail = invoiceData.customer.email || '';
    if (!customerEmail) {
      // No email configured, skip silently
      return;
    }

    try {
      // Generate invoice PDF as blob
      const pdfBlob = await this.invoiceService.generateInvoiceBlob(invoiceData, this.invoiceFormat, this.storeId, this.storeType);

      // Convert PDF blob to base64
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      // Prepare email subject and body
      const customerName = invoiceData.customer.name || 'Customer';
      const invoiceType = invoiceData.invoiceTitle || (this.invoiceFormat === 'format1' ? 'Tax Invoice' : 'Invoice');
      const storeName = invoiceData.storeName || 'Store';
      
      const emailSubject = `Invoice - Order #${orderNumber} - ${storeName}`;
      const emailBody = `Hello ${customerName},\n\nPlease find attached your ${invoiceType} for Order #${orderNumber}.\n\nOrder Details:\n- Order Number: ${orderNumber}\n- Total Amount: ₹${invoiceData.total.toFixed(2)}\n- Payment Method: ${invoiceData.paymentMethod || 'Cash'}\n\nThank you for your business!\n\nBest regards,\n${storeName}`;

      // Call Firebase Function to send email
      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      const result = await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: customerEmail,
        subject: emailSubject,
        body: emailBody,
        pdfBase64: pdfBase64,
        fileName: `Invoice-${orderNumber}.pdf`
      });

      if (result.data && (result.data as any).success) {
        this.toast.show(`✅ Invoice sent to ${customerEmail}!`, 'success');
      }
    } catch (error: any) {
      // Don't show error to user - email sending failure shouldn't block order save
      console.error('Error sending order invoice email:', error);
      // Silently fail - order is already saved
    }
  }
}

