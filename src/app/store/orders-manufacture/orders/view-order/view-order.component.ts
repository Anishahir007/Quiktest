import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, updateDoc, setDoc, Timestamp, collection, query, where, getDocs, orderBy, limit } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { CommonModule, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ReturnInvoiceService, CreditNoteData, DebitNoteData } from '../../services/return-invoice.service';
import { getGstRate, calculateGstComponents } from '../../../../utils/gst-slab.util';
import { InvoiceService, InvoiceData } from '../../../pos-manufacture/services/invoice.service';
import { AuthService } from '../../../../services/auth.service';
import { variantStockKey } from '../../../products-manufacture/product-color-variant.util';
import { OrderTcsRecordService } from '../../../orders/services/order-tcs-record.service';

// --- Types copied from CheckoutComponent ---
type Totals = {
  pricingMode: 'inclusive' | 'exclusive';
  subtotal: number;
  discount: number;
  shipping: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  grandTotal: number;
  lines?: Array<any>;
};

type OrderItem = {
  id: string;
  name: string;
  photos: string[];
  quantity: number;
  unitPrice: number;
  total: number;
  isSet: boolean;
  selectedSize: string | null;
  selectedSetSizes: string[];
};
type BiltyDispatchEntry = {
  transporterName?: string;
  transporterGstNo?: string;
  lrNo?: string;
  biltyUrl?: string;
  biltyName?: string;
  biltyTrackingNumber?: string;
  biltyTrackingLink?: string;
  biltyInvoiceNumber?: string;
  biltyStatus?: string;
  biltyDispatchMode?: string;
  biltyDispatchStatus?: string;
  biltyReceivedStatus?: string;
  createdAt?: any;
  updatedAt?: any;
  sentAt?: any;
};
// --- End Types ---

@Component({
  selector: 'app-view-order',
  standalone: true,
  templateUrl: './view-order.component.html',
  styleUrls: ['./view-order.component.css'],
    encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, RouterModule, CurrencyPipe, DecimalPipe],
 
})
export class ViewOrderComponent implements OnInit {
  storeId = '';
  orderId = '';
  order: any = null;
  loading = true;
  isEditingItems = false;
  selectedInvoiceFormat: 'format1' | 'format3' = 'format1';
  fallbackImage = 'https://via.placeholder.com/60x60?text=No+Image';
  newPayment = { amount: 0, mode: '', transactionId: '' };
  tcsForm = { buyerTcsDeducted: true, ratePercent: 0, amount: 0, note: '' };
  currentUserRole = '';
  currentUserId = '';

  statuses = [
    'Pending',
    'Accepted',
    'Fulfilled',
    'Processed',
    'Partially Dispatched',
    'Dispatched',
    'Delivered',
    'Partially Returned',
    'Fully Returned'
  ];

  showPartialDispatchModal = false;
  savingPartialDispatch = false;
  partialDispatchQty: number[] = [];
  partialDispatchTracking = { trackingNumber: '', trackingLink: '' };
  lineMaxShippable: number[] = [];
  /** Pending POS orders (`stockPending`), oldest first — shared-stock partial dispatch (FIFO). */
  private pendingPosOrdersFifo: Array<{ id: string; createdAt: any; items: any[] }> = [];
  /** `productId|variantId|size` → sums across all pending POS lines for that SKU row. */
  private skuPendingAgg: Map<string, { sumQ0: number; sumRem: number }> = new Map();
  selectedDispatchWaveIndex = 0;

  // Tracking modal state
  showTrackingModal = false;
  /**
   * `simple` = mark Dispatched with courier tracking only (number/link).
   * `bilty-only` = after Delivered — transport + bilty document + bilty tracking (does NOT change status).
   */
  dispatchModalMode: 'simple' | 'bilty-only' = 'simple';
  trackingData = {
    trackingNumber: '',
    trackingLink: '',
    transporterName: '',
    transporterGstNo: '',
    lrNo: '',
    biltyUrl: '',
    biltyName: '',
    /** Shown only in bilty-only modal — separate from dispatch tracking */
    biltyTrackingNumber: '',
    biltyTrackingLink: '',
    biltyInvoiceNumber: '',
    biltyStatus: '',
    biltyDispatchMode: '',
    biltyDispatchStatus: '',
    biltyReceivedStatus: ''
  };
  savingTracking = false;
  uploadingBiltyFile = false;
  biltyUploadError = '';
  selectedBiltyDispatchIdx = -1;

  // Order attachments (image/PDF upload)
  uploadingAttachment = false;
  attachmentError = '';

  // Store branding (from profile + customisation + main store doc)
  storeProfile: any = {};
  storeCustomisation: any = {};
  storeDoc: any = {};
  returnRequests: any[] = [];
  loadingReturnRequests = false;
  requiredAdvancePercent = 30;
  /** CRM customer resolved from stores/{storeId}/customers for invoice transport/agent fields. */
  private crmCustomer: any | null = null;
  
  // 💡 SYNCHRONIZED SHIPPING CONSTANTS from CheckoutComponent (fallback defaults)
  private readonly SHIPPING_THRESHOLD = 1499; // Free shipping above 1499
  private readonly SHIPPING_COST = 99;      // 99 fixed shipping charge
  
  // 🎯 NEW: Store base price data fetched from Firestore (for tax check)
  private productMetadata: Record<
    string,
    { price: number; sku?: string; color?: string; useColorVariants?: boolean; colorVariants?: any[] }
  > = {}; 

  // Local calculation storage, updated on item edit or load
  private tot: Totals = {
    pricingMode: 'inclusive',
    subtotal: 0, discount: 0, shipping: 0,
    tax: { cgst: 0, sgst: 0, igst: 0, total: 0 },
    grandTotal: 0, lines: []
  };

  // 💡 Getter properties for calculated totals (based on saved data)
  get subtotal(): number { return this.tot.subtotal; }
  get tax(): number { return this.tot.tax.total; }
  get shipping(): number { return this.tot.shipping; }
  get grandTotal(): number { return this.tot.grandTotal; }

  // 💡 NEW GETTERS for detailed tax display
  get taxCGST(): number { return this.tot.tax.cgst; }
  get taxSGST(): number { return this.tot.tax.sgst; }
  get taxIGST(): number { return this.tot.tax.igst; }
  get discount(): number { return this.money(this.tot.discount || 0); } // Use this.tot

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private storage: Storage,
    private returnInvoiceService: ReturnInvoiceService,
    private router: Router,
    private invoiceService: InvoiceService,
    private functions: Functions,
    private authSvc: AuthService,
    private orderTcsRecordService: OrderTcsRecordService
  ) {}

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.orderId = this.route.snapshot.paramMap.get('id') || '';

    if (!this.storeId || !this.orderId) return;
    await this.resolveCurrentUserContext();

    await this.loadStoreProfile();
    await this.loadStoreCustomisation();
    await this.loadStoreDoc();
    await this.loadOrder();

    // 🎯 CRITICAL: Fetch base prices for accurate tax calculation
    await this.fetchProductMetadata();
    // Recalculate totals immediately after fetching metadata in case of old order structure
    this.refreshTotals();
    await this.loadReturnRequests();

    // Pre-compute shippable quantities on load so showPartialDispatchUi can decide
    // whether to show partial dispatch or allow normal full dispatch.
    // Run non-blocking (don't await — page already rendered, this just updates lineMaxShippable).
    if (this.isManufacturerPosOrder && this.order?.stockPending) {
      this.refreshLineMaxShippable().catch(() => {});
    }
  }
  
  /**
   * Utility function to round to 2 decimal places
   */
  private money(value: any): number {
    return Math.round(Number(value || 0) * 100) / 100;
  }
  
  async loadStoreProfile() {
    const ref = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
    const snap = await getDoc(ref);
    if (snap.exists()) this.storeProfile = snap.data();
  }

  async loadStoreCustomisation() {
    const ref = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
    const snap = await getDoc(ref);
    if (snap.exists()) this.storeCustomisation = snap.data();
  }

  async loadStoreDoc() {
    const ref = doc(this.firestore, `stores/${this.storeId}`);
    const snap = await getDoc(ref);
    if (snap.exists()) this.storeDoc = snap.data() || {};
  }

  async loadOrder() {
    const ref = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data: any = snap.data();

      // ... (Normalization logic remains the same)

      if (Array.isArray(data.items)) {
        data.items = data.items.map((i: any) => ({
          ...i,
          selectedSetSizes: i.selectedSetSizes || i.sizes || [],
          quantity: i.quantity || 1,
          quantityDispatched: Number(i.quantityDispatched ?? 0),
          unitPrice: Number(i.unitPrice) || Number(i.price) || 0
        }));
      }
      const rawDispatches = Array.isArray(data.dispatches)
        ? data.dispatches
        : Array.isArray(data.partialDispatches)
          ? data.partialDispatches
          : [];
      data.dispatches = rawDispatches;
      delete data.partialDispatches;

      this.order = data;
      this.selectedInvoiceFormat = this.order.invoiceFormat || 'format1';
      
      // Normalize status (handle case variations)
      if (this.order.status) {
        // Normalize status to match statuses array format (Title Case for each word)
        // Handle multi-word statuses like "Partially Returned", "Fully Returned"
        const normalizeStatus = (status: string): string => {
          return status
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
        };
        
        const normalizedStatus = normalizeStatus(this.order.status);
        // Check if normalized status exists in statuses array (case-insensitive)
        const matchingStatus = this.statuses.find(s => 
          s.toLowerCase() === normalizedStatus.toLowerCase()
        );
        
        if (matchingStatus) {
          this.order.status = matchingStatus; // Use exact case from statuses array
        } else {
          // If not found, try to preserve the original but normalize it
          this.order.status = normalizedStatus;
        }
      }
      
      // POS legacy: some flows defaulted every open order to "Delivered".
      // Do NOT overwrite real workflow statuses (e.g. Dispatched) — that caused refresh to wipe Dispatched.
      if (this.order.channel === 'POS' && !this.isManufacturerStore) {
        const isReturnStatus = this.order.status === 'Partially Returned' || 
                              this.order.status === 'Fully Returned' ||
                              this.order.status?.toLowerCase() === 'partially returned' ||
                              this.order.status?.toLowerCase() === 'fully returned';
        const hasKnownWorkflowStatus =
          !!this.order.status && this.statuses.includes(this.order.status);

        if (!isReturnStatus && !hasKnownWorkflowStatus && this.order.status !== 'Delivered') {
          this.order.status = 'Delivered';
          const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
          updateDoc(orderRef, { status: 'Delivered' }).catch(err => {
            console.warn('Failed to update POS order status:', err);
          });
        }
      } else {
        this.order.status ??= 'Pending';
      }
      
      this.order.payments ??= [];
      this.order.pendingPayments ??= [];
      this.order.timeline ??= [];
      this.order.notes ??= ''; 
      this.order.discount ??= 0; 
      this.order.shipping ??= 0; 
      this.order.total ??= 0; 
      this.order.pricingMode ??= 'inclusive'; // Assume default pricing mode
      this.order.returnHistory ??= [];
      this.order.returnStatus ??= 'none';
      this.order.returnTotal ??= 0;
      this.order.creditNotes ??= [];
      this.order.debitNotes ??= [];
      this.order.attachments ??= [];
      this.order.tcsRecord ??= {
        buyerTcsDeducted: false,
        amount: 0,
        ratePercent: 0,
        baseAmountExcludingGst: 0,
        note: '',
        source: ''
      };
      this.prepareTcsFormFromOrder();
      
      // CRITICAL: Set totals based on loaded data immediately (will be recalculated with metadata later)
      this.refreshTotals(); 
      await this.loadRequiredAdvancePercent();
      this.syncDispatchInvoiceSelection();
      await this.syncConvertedOrderPaymentsFromDraftIfMissing();
      this.loading = false;
    }
  }

  private async syncConvertedOrderPaymentsFromDraftIfMissing(): Promise<void> {
    if (!this.storeId || !this.orderId || !this.order) return;
    const sourceDraftId = String(this.order?.sourceDraftId || '').trim();
    if (!sourceDraftId) return;

    const hasLocalPayments = Array.isArray(this.order?.payments) && this.order.payments.length > 0;
    const hasLocalPending = Array.isArray(this.order?.pendingPayments) && this.order.pendingPayments.length > 0;
    if (hasLocalPayments || hasLocalPending) return;

    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${sourceDraftId}`);
      const draftSnap = await getDoc(draftRef);
      if (!draftSnap.exists()) return;
      const draftData: any = draftSnap.data() || {};
      const payments = Array.isArray(draftData?.payments) ? draftData.payments : [];
      const pendingPayments = Array.isArray(draftData?.pendingPayments) ? draftData.pendingPayments : [];
      if (!payments.length && !pendingPayments.length) return;

      const paidFromPayments = payments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0);
      const paidAmount = this.money(Math.max(Number(draftData?.paidAmount || 0), paidFromPayments));
      const total = this.money(Number(this.order?.total || draftData?.total || 0));
      const balance = this.money(Math.max(0, total - paidAmount));
      const paymentStatus = balance <= 0.01 ? 'complete' : (paidAmount > 0 ? 'partial' : 'pending');
      const oldSnapshot =
        this.order?.invoiceTotalsSnapshot && typeof this.order.invoiceTotalsSnapshot === 'object'
          ? this.order.invoiceTotalsSnapshot
          : {};
      const invoiceTotalsSnapshot = {
        ...oldSnapshot,
        subtotal: Number(oldSnapshot?.subtotal ?? this.order?.subtotal ?? draftData?.subtotal ?? 0) || 0,
        shipping: Number(oldSnapshot?.shipping ?? this.order?.shipping ?? draftData?.shipping ?? 0) || 0,
        discount: Number(oldSnapshot?.discount ?? this.order?.discount ?? draftData?.discount ?? 0) || 0,
        tax: oldSnapshot?.tax ?? this.order?.tax ?? draftData?.tax ?? { cgst: 0, sgst: 0, igst: 0, total: 0 },
        total: Number(oldSnapshot?.total ?? this.order?.total ?? draftData?.total ?? 0) || 0,
        payments,
      };

      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, {
        payments,
        pendingPayments,
        paidAmount,
        balance,
        paymentStatus,
        invoiceTotalsSnapshot,
        timeline: [
          ...(Array.isArray(this.order?.timeline) ? this.order.timeline : []),
          {
            type: 'payment-sync',
            message: `Payment history synced from draft ${sourceDraftId}`,
            createdAt: Timestamp.now(),
          },
        ],
        updatedAt: Timestamp.now(),
      } as any);

      this.order.payments = payments;
      this.order.pendingPayments = pendingPayments;
      this.order.paidAmount = paidAmount;
      this.order.balance = balance;
      this.order.paymentStatus = paymentStatus;
      this.order.invoiceTotalsSnapshot = invoiceTotalsSnapshot;
      this.order.timeline = [
        ...(Array.isArray(this.order?.timeline) ? this.order.timeline : []),
        {
          type: 'payment-sync',
          message: `Payment history synced from draft ${sourceDraftId}`,
          createdAt: Timestamp.now(),
        },
      ];
    } catch (e) {
      console.warn('syncConvertedOrderPaymentsFromDraftIfMissing failed', e);
    }
  }

  private normalizeRole(role: string | null | undefined): string {
    return String(role || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  get canApprovePaymentRequests(): boolean {
    if (!this.isManufacturerStore) return false;
    const role = this.normalizeRole(this.currentUserRole);
    return (
      role === 'admin' ||
      role === 'store admin' ||
      role === 'store owner' ||
      role === 'accounts manager' ||
      role === 'account manager' ||
      role === 'accounts' ||
      role === 'accounts executive'
    );
  }

  get isManufacturerStore(): boolean {
    const rawCombined = [
      this.storeDoc?.storeType,
      this.storeDoc?.businessType,
      this.storeDoc?.type,
      this.storeDoc?.industry,
      this.storeDoc?.businessCategory,
      this.storeProfile?.storeType,
      this.storeProfile?.businessType,
      this.storeProfile?.type,
      this.storeProfile?.industry,
      this.storeProfile?.businessCategory,
      this.order?.storeType,
      this.order?.businessType,
      this.order?.industry
    ]
      .filter(Boolean)
      .join(' ');

    const t = this.normalizeRole(String(rawCombined));
    return (
      t.includes('manufacturer') ||
      t.includes('manufacture') ||
      t.includes('manufacturing')
    );
  }

  private async resolveCurrentUserContext(): Promise<void> {
    try {
      const uid = await this.authSvc.getCurrentUserId();
      this.currentUserId = String(uid || '');
      const rootRole = await this.authSvc.getCurrentUserRole();
      let resolvedRole = String(rootRole || '');
      if (this.currentUserId) {
        const userRef = doc(this.firestore, `stores/${this.storeId}/users/${this.currentUserId}`);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const userData: any = userSnap.data();
          resolvedRole = String(userData?.roleProfileName || userData?.role || resolvedRole || '');
        }
      }
      this.currentUserRole = this.normalizeRole(resolvedRole);
    } catch {
      this.currentUserRole = '';
      this.currentUserId = '';
    }
  }

  private async loadRequiredAdvancePercent(): Promise<void> {
    // Default rule requested: 30%
    this.requiredAdvancePercent = 30;
    this.crmCustomer = null;
    const customerId = this.order?.customerId || this.order?.customer?.id;
    try {
      let customer: any = null;
      if (customerId) {
        const customerRef = doc(this.firestore, `stores/${this.storeId}/customers/${customerId}`);
        const customerSnap = await getDoc(customerRef);
        if (customerSnap.exists()) customer = customerSnap.data();
      }

      // Fallback for legacy orders where customerId is absent/wrong
      if (!customer) {
        const customersRef = collection(this.firestore, `stores/${this.storeId}/customers`);
        const email = String(this.order?.email || '').trim();
        const phone = String(this.order?.phone || '').trim();

        if (email) {
          const emailSnap = await getDocs(query(customersRef, where('email', '==', email), limit(1)));
          if (!emailSnap.empty) customer = emailSnap.docs[0].data();
        }
        if (!customer && phone) {
          const phoneSnap = await getDocs(query(customersRef, where('phone', '==', phone), limit(1)));
          if (!phoneSnap.empty) customer = phoneSnap.docs[0].data();
        }
      }

      if (!customer) return;
      this.crmCustomer = customer;

      const approved = Number(customer?.creditPlan?.approvedAdvancePercent);
      if (!Number.isNaN(approved) && approved >= 0 && approved <= 100) {
        this.requiredAdvancePercent = approved;
        return;
      }
      const requested = Number(customer?.creditPlan?.requestedAdvancePercent);
      if (!Number.isNaN(requested) && requested >= 0 && requested <= 100) {
        this.requiredAdvancePercent = requested;
      }
    } catch (e) {
      console.warn('Failed to resolve customer advance percent. Using default 30%.', e);
    }
  }

  private getPayableTotalForAdvanceCheck(): number {
    const orderTotal = this.money(Number(this.order?.total || 0));
    const creditNote = this.money(Number(this.order?.creditNoteAdjustment?.creditNoteAmount || 0));
    return this.money(Math.max(0, orderTotal - creditNote));
  }

  private getTotalPaidForAdvanceCheck(): number {
    const payments = this.mergeCreditNotePayment(this.order?.payments || []);
    const paidRaw = payments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    return this.money(paidRaw);
  }

  private canDispatchByAdvanceRule(showAlert = true): boolean {
    if (!this.isManufacturerStore) return true;
    const requiredPct = Math.min(100, Math.max(0, Number(this.requiredAdvancePercent || 30)));
    const payableTotal = this.getPayableTotalForAdvanceCheck();
    const paidTotal = this.getTotalPaidForAdvanceCheck();
    const requiredAmount = this.money((payableTotal * requiredPct) / 100);
    const ok = paidTotal + 0.01 >= requiredAmount; // tolerance for float rounding
    if (!ok && showAlert) {
      alert(
        `Cannot mark as Dispatched.\n` +
        `Required advance: ${requiredPct}% (₹${requiredAmount.toFixed(2)})\n` +
        `Paid so far: ₹${paidTotal.toFixed(2)}\n` +
        `Please collect at least ${requiredPct}% advance first.`
      );
    }
    return ok;
  }
  
  async loadReturnRequests() {
    if (!this.storeId || !this.orderId) return;
    this.loadingReturnRequests = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests`);
      const snap = await getDocs(query(ref, orderBy('createdAt', 'desc')));
      this.returnRequests = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    } catch (error) {
      console.error('[Orders] Failed to load return requests', error);
    } finally {
      this.loadingReturnRequests = false;
    }
  }

  async approveReturnRequest(request: any) {
    if (!request?.id) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests/${request.id}`);
      await updateDoc(ref, {
        status: 'approved',
        approvedAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
      await this.loadReturnRequests();
      this.router.navigate([`/stores/${this.storeId}/orders/return/${this.orderId}`], {
        queryParams: { requestId: request.id }
      });
    } catch (error) {
      console.error('[Orders] Approve return request failed', error);
      alert('Unable to open the return form. Please try again.');
    }
  }

  async openReturnForm(request: any) {
    if (!request?.id) return;
    this.router.navigate([`/stores/${this.storeId}/orders/return/${this.orderId}`], {
      queryParams: { requestId: request.id }
    });
  }

  async rejectReturnRequest(request: any) {
    if (!request?.id) return;
    const reason = prompt('Add a note for the customer (optional):') || '';
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests/${request.id}`);
      await updateDoc(ref, {
        status: 'rejected',
        decisionNotes: reason,
        updatedAt: Timestamp.now(),
        rejectedAt: Timestamp.now()
      });
      await this.loadReturnRequests();
      await this.syncPendingReturnFlag();
    } catch (error) {
      console.error('[Orders] Reject return request failed', error);
      alert('Unable to reject this request at the moment.');
    }
  }

  private async syncPendingReturnFlag() {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests`);
      const snap = await getDocs(query(ref, where('status', 'in', ['pending', 'approved'])));
      if (snap.empty) {
        const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
        await updateDoc(orderRef, { hasPendingReturnRequest: false });
      }
    } catch (error) {
      console.error('[Orders] Pending flag sync failed', error);
    }
  }
  
  /**
   * Fetches the base price for all unique products currently in the order items.
   */
  private async fetchProductMetadata(): Promise<void> {
    const items: OrderItem[] = this.order?.items || [];
    const productIds = Array.from(
      new Set(
        items
          .map((item: any) => String(item?.productId || item?.id || '').trim())
          .filter(Boolean)
      )
    );

    if (productIds.length === 0) {
      this.productMetadata = {};
      return;
    }
    
    try {
      const metadata: Record<
        string,
        { price: number; sku?: string; color?: string; useColorVariants?: boolean; colorVariants?: any[] }
      > = {};
      const productPromises = productIds.map(id => 
        getDoc(doc(this.firestore, `stores/${this.storeId}/products/${id}`))
      );

      const snapshots = await Promise.all(productPromises);

      snapshots.forEach(snap => {
        if (snap.exists()) {
          const data = snap.data() as any;
          metadata[snap.id] = {
            price: Number(data.price || 0),
            sku: String(data.sku || '').trim(),
            color: data.color,
            useColorVariants: !!data.useColorVariants,
            colorVariants: Array.isArray(data.colorVariants) ? data.colorVariants : []
          };
        }
      });
      
      this.productMetadata = metadata;
    } catch (e) {
      console.error('Failed to fetch product metadata for tax calculation.', e);
    }
  }

  /** Color label for order UI + manufacturer invoice COLOR column (variant or single-color product). */
  getOrderLineColorLabel(item: any): string {
    return this.resolveInvoiceColor(item);
  }

  private resolveInvoiceColor(item: any): string {
    const direct = String(item?.color || item?.colorName || item?.selectedColor || '').trim();
    if (direct) return direct;
    const selectedLabel = String(item?.selectedSize || '').trim();
    if (selectedLabel.includes('·')) {
      const first = selectedLabel.split('·')[0]?.trim();
      if (first && !/^set\b/i.test(first)) return first;
    }
    const pid = String(item?.productId || item?.id || '').trim();
    let meta = pid ? (this.productMetadata[pid] as any) : null;
    if (!meta) {
      // Fallback for older/converted lines where productId may be missing on dispatch item.
      const lineSku = String(item?.sku || item?.skuBase || item?.article || '').trim().toLowerCase();
      if (lineSku) {
        const foundKey = Object.keys(this.productMetadata).find((k) => {
          const m: any = this.productMetadata[k];
          return String(m?.sku || '').trim().toLowerCase() === lineSku;
        });
        if (foundKey) meta = this.productMetadata[foundKey] as any;
      }
    }
    if (!meta) return '';
    const vid = String(item?.variantId || item?.selectedOptionId || '').trim();
    if (vid && meta.useColorVariants && Array.isArray(meta.colorVariants)) {
      const v = meta.colorVariants.find((x: any) => String(x?.id) === vid);
      if (v) {
        return String(v.colorName || v.name || v.label || v.color || '').trim();
      }
    }
    if (!meta.useColorVariants && meta.color) {
      return String(meta.color).trim();
    }
    if (meta.colorVariants && Array.isArray(meta.colorVariants) && meta.colorVariants.length === 1) {
      const only = meta.colorVariants[0];
      const single = String(only?.colorName || only?.name || only?.label || only?.color || '').trim();
      if (single) return single;
    }
    return '';
  }

  /** Builds `InvoiceData.items` with tax fields and resolved `color` for manufacturer PDF. */
  private mapOrderItemsToInvoicePayload(rawItems: any[]): InvoiceData['items'] {
    return rawItems.map(item => {
      const setSizes: string[] = item.selectedSetSizes?.length
        ? item.selectedSetSizes
        : item.selectedSizes?.length
          ? item.selectedSizes
          : [];
      const isSetItem = !!item.isSet || setSizes.length > 1;
      let pieceCount = Number(item.pieceCount) || 1;
      if (pieceCount <= 1 && setSizes.length > 1) pieceCount = setSizes.length;
      const pid = item.id || item.productId;
      const basePrice = this.productMetadata[String(pid)]?.price || item.unitPrice || 0;
      const metaSku = String(this.productMetadata[String(pid)]?.sku || '').trim();
      const taxRate =
        this.selectedInvoiceFormat === 'format1' ? getGstRate(basePrice, pieceCount) * 100 : 0;
      const color = this.resolveInvoiceColor(item);
      return {
        name: item.name,
        sku: String(item.sku || item.skuBase || item.article || '').trim() || metaSku || '',
        color,
        size: item.selectedSize || (setSizes.length ? setSizes.join(', ') : ''),
        selectedSetSizes: setSizes,
        sizes: setSizes,
        isSet: isSetItem,
        pieceCount,
        sizeQuantities: item.sizeQuantities,
        hsn: item.hsn || '621142',
        quantity: Number(item.quantity || item.qty || 0),
        unitPrice: Number(item.unitPrice || 0),
        total: Number(item.total || 0),
        taxRate
      };
    });
  }

  // ================= Core Recalculation Logic (SYNCHRONIZED) =================
  
  /**
   * Retrieves the base price of a single piece for the tax rate threshold check.
   */
  private getBasePiecePriceForTaxCheck(item: OrderItem): number {
    const productId = item.id;
    const metadata = this.productMetadata[productId];
    
    // Use the fetched base price from Firestore metadata. Fallback to 0 if not found.
    return metadata ? Number(metadata.price) : 0;
  }


  computeShipping(amount: number): number {
    // Shipping is calculated based on the total Gross price of items *after* discount
    return amount >= this.SHIPPING_THRESHOLD ? 0 : this.SHIPPING_COST; 
  }
  
  /**
   * Calculates order totals based on CheckoutComponent's item-level tax logic.
   * @param items The array of order items (of type OrderItem).
   * @param discount The flat discount amount.
   * @param pricingMode The store's pricing mode.
   */
  calculateTotals(items: OrderItem[], discount: number, pricingMode: 'inclusive' | 'exclusive'): Totals {
    
    // --- 1. Aggregation (Pre-Discount) ---
    const appliedDiscount = this.money(discount);
    
    let totalGrossInvoicePreDiscount = 0;
    let totalSubtotalNetPreDiscount = 0;
    let totalTaxAmount = 0;
    
    const isGstInvoice = this.selectedInvoiceFormat === 'format1';

    // Calculate total tax and net/gross *per item line
    for (const item of items) {
        // Determine Rate based on Base Piece Price (Fetched from Firestore)
        const basePiecePriceForTax = this.getBasePiecePriceForTaxCheck(item); 
        
        // Calculate Line Totals
        const itemUnitPrice = Number(item.unitPrice) || 0;
        const itemQty = Number(item.quantity) || 0;
        const itemTotalGrossOrNet = this.money(itemUnitPrice * itemQty); 

        // 🎯 NEW: Determine piece count for sets to calculate correct GST slab
        // 1. Check if 'pieceCount' or 'isSet' was explicitly saved in order data
        // 2. Fallback: If selectedSize contains multiple labels (e.g. "S,M,L" or "S-L"), estimate count
        let pieceCount = Number((item as any).pieceCount) || 1;
        if (pieceCount === 1 && ((item as any).isSet || (item.selectedSize && (item.selectedSize.includes(',') || item.selectedSize.includes('-'))))) {
            // Heuristic for old orders: if it looks like a set but pieceCount is 1, 
            // we try to estimate (though most sets are 2 or 3 pieces).
            // For now, if it's "S-L" it might be 3 pieces (S, M, L).
            // This is a guess for old data; new orders will have explicit pieceCount.
            if (item.selectedSize?.includes('-')) pieceCount = 3; 
            else if (item.selectedSize?.includes(',')) pieceCount = item.selectedSize.split(',').length;
        }

        const itemGst = isGstInvoice 
            ? calculateGstComponents(itemTotalGrossOrNet, basePiecePriceForTax, pricingMode, pieceCount)
            : { baseAmount: itemTotalGrossOrNet, gstAmount: 0, totalWithGst: itemTotalGrossOrNet, rate: 0 };
        
        let lineTax = itemGst.gstAmount;
        let lineNet = itemGst.baseAmount;
        let lineGross = pricingMode === 'inclusive' ? itemTotalGrossOrNet : (itemGst.totalWithGst || itemTotalGrossOrNet);
        
        totalSubtotalNetPreDiscount = this.money(totalSubtotalNetPreDiscount + lineNet);
        totalTaxAmount = this.money(totalTaxAmount + lineTax);
        totalGrossInvoicePreDiscount = this.money(totalGrossInvoicePreDiscount + lineGross);
    }
    
    // --- 2. Apply Discount (Flat) ---
    const grossAfterDiscount = Math.max(0, totalGrossInvoicePreDiscount - appliedDiscount);
    
    // --- 3. Final Net Subtotal Calculation ---
    const ratio = totalGrossInvoicePreDiscount > 0 ? totalTaxAmount / totalGrossInvoicePreDiscount : 0;
    const taxAfterDiscount = this.money(grossAfterDiscount * ratio);
    const netSubtotalFinal = this.money(grossAfterDiscount - taxAfterDiscount);
    
    // --- 4. Shipping & Grand Total ---
    const localShipping = this.computeShipping(grossAfterDiscount); 
    const finalGrandTotal = this.money(grossAfterDiscount + localShipping);

    // --- 5. Get tax breakdown ---
    const taxBreakdown = this.calculateTaxComponents(taxAfterDiscount);

    // --- 6. Return Totals Object ---
    return { 
        pricingMode: pricingMode,
        subtotal: netSubtotalFinal,
        discount: appliedDiscount,
        shipping: localShipping,
        tax: taxBreakdown,
        grandTotal: finalGrandTotal, 
        lines: items.map(item => ({...item, total: this.money(item.unitPrice * item.quantity)}))
    };
  }


  calculateTaxComponents(totalTax: number, isInterState: boolean = false): { cgst: number, sgst: number, igst: number, total: number } {
    const tax = this.money(totalTax);
    
    // Simple logic: Assume intra-state (CGST/SGST) unless order data suggests otherwise.
    // Since the original Checkout component only calculated total tax (IGST), we follow that.
    // This method is now used ONLY for splitting the *final* calculated total tax.
    if (isInterState) { 
        return { cgst: 0, sgst: 0, igst: tax, total: tax };
    }
    
    // Intra-state (CGST + SGST)
    const cgst = this.money(tax / 2);
    const sgst = this.money(tax / 2);
    
    // Correct for any minor rounding difference
    const totalCheck = this.money(cgst + sgst);
    if (totalCheck !== tax) {
      // Apply the difference to CGST
      return { cgst: this.money(cgst + (tax - totalCheck)), sgst: sgst, igst: 0, total: tax };
    }

    return { cgst, sgst, igst: 0, total: tax };
  }

  // ================= Totals Helpers =================

  // Sets the local totals object (this.tot) from the saved order data.
  refreshTotals() {
    const data = this.order;

    const savedTax = data.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
    
    this.tot = { 
        pricingMode: data.pricingMode || 'inclusive',
        subtotal: this.money(data.subtotal), 
        discount: this.money(data.discount), 
        shipping: this.money(data.shipping),
        tax: { 
          cgst: this.money(savedTax.cgst), 
          sgst: this.money(savedTax.sgst), 
          igst: this.money(savedTax.igst), 
          total: this.money(savedTax.total) 
        },
        grandTotal: this.money(data.total), 
        lines: [] 
    };
  }
  
  // Forces a recalculation and updates the local this.tot object
  recalculateAndSetTotals() {
      // Ensure we use the current order items and discount from the editable model
      const items: OrderItem[] = this.order.items || [];
      const pricingMode = this.order.pricingMode || 'inclusive'; 
      const discount = this.order.discount || 0; 
      
      this.tot = this.calculateTotals(items, discount, pricingMode);
  }

  // Calculates the Net Subtotal (Excluding Tax) - Returns the saved net subtotal from this.tot
  getSubtotal(): number {
    return this.tot.subtotal;
  }

  // Calculates the Tax component - Returns the saved tax total from this.tot
  getTax(): number {
    return this.tot.tax.total;
  }

  // Calculates the Final Total - Returns the saved grand total from this.tot
  getTotal(): number {
    return this.tot.grandTotal;
  }
  
  getTotalPaid(): number {
    const paidRaw = this.getUniquePostedPayments(this.order?.payments || []).reduce(
        (sum: number, p: any) => sum + Number(p.amount || 0),
        0
      ) || 0;
    return this.money(paidRaw);
  }

  getRemainingBalance(): number {
    const remainingRaw = this.getTotal() - this.getTotalPaid();
    return this.money(remainingRaw);
  }

  /** Invoice-based balance due — used for Record Payment max / validation so it matches the modal summary. */
  getAmountDueForPayment(): number {
    return this.money(Math.max(0, this.getInvoiceBalance()));
  }

  get isManufacturerPosOrder(): boolean {
    return this.isManufacturerStore && String(this.order?.channel || '').toLowerCase() === 'pos';
  }

  syncDispatchInvoiceSelection(): void {
    const n = this.order?.dispatches?.length || 0;
    if (n <= 0) return;
    if (this.selectedDispatchWaveIndex < 0 || this.selectedDispatchWaveIndex >= n) {
      this.selectedDispatchWaveIndex = n - 1;
    }
  }

  remainingQtyForItemIndex(idx: number): number {
    const it = this.order?.items?.[idx];
    if (!it) return 0;
    const ordered = Number(it.quantity || 0);
    const done = Number(it.quantityDispatched ?? 0);
    return Math.max(0, ordered - done);
  }

  remainingDispatchUnits(): number {
    const items: any[] = Array.isArray(this.order?.items) ? this.order.items : [];
    let s = 0;
    for (let i = 0; i < items.length; i++) {
      s += this.remainingQtyForItemIndex(i);
    }
    return s;
  }

  get showPartialDispatchUi(): boolean {
    if (!this.isManufacturerPosOrder) return false;
    const totalRemaining = this.remainingDispatchUnits();
    if (totalRemaining <= 0) return false;

    const hasDispatches = (this.order?.dispatches?.length || 0) > 0;

    // If at least one wave already dispatched → must continue via partial dispatch modal
    // (each remaining shipment needs its own tax invoice -D02, -D03 etc.)
    if (hasDispatches) return true;

    // No dispatch yet. Check if full quantity can be dispatched at once.
    // lineMaxShippable is pre-computed on load (refreshLineMaxShippable called in ngOnInit).
    if (this.lineMaxShippable.length > 0) {
      const totalShippableNow = this.lineMaxShippable.reduce((s, v) => s + Math.max(0, v), 0);
      // If we can ship everything right now → no need for partial dispatch; use normal Dispatch flow
      if (totalShippableNow >= totalRemaining) return false;
      // Cannot ship full remaining qty now (partial stock or zero / backorder) → show Partial dispatch;
      // openPartialDispatchModal() shows guidance when nothing is shippable yet
      return true;
    }

    // lineMaxShippable not yet computed (still loading) → fall back to stockPending flag
    return !!(this.order?.stockPending || this.order?.allowsPartialDispatch);
  }

  maxShippableNow(idx: number): number {
    const cap = Number(this.lineMaxShippable[idx] ?? 0);
    const rem = this.remainingQtyForItemIndex(idx);
    return Math.max(0, Math.min(rem, cap));
  }

  private normalizeSizeLabel(s: string): string {
    return String(s || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private findSizeRow(sizes: any[] | undefined, label: string): any | undefined {
    const want = this.normalizeSizeLabel(label);
    if (!want) return undefined;
    const list = Array.isArray(sizes) ? sizes : [];
    let row = list.find((x: any) => this.normalizeSizeLabel(x?.label ?? x?.size ?? '') === want);
    if (row) return row;
    return list.find((x: any) => {
      const L = this.normalizeSizeLabel(x?.label ?? x?.size ?? '');
      return L === want || L.includes(want) || want.includes(L);
    });
  }

  private readBranchVariantStock(product: any, locId: string, variantId: string, sizeLabel: string): number {
    const branch = product?.locationStock?.[locId];
    if (!branch || typeof branch !== 'object') return 0;
    for (const k of [
      variantStockKey(variantId, sizeLabel),
      variantStockKey(variantId, String(sizeLabel).trim())
    ]) {
      const n = Number((branch as Record<string, unknown>)[k]);
      if (!Number.isNaN(n)) return Math.max(0, n);
    }
    const tail = `:${String(sizeLabel).trim()}`;
    for (const key of Object.keys(branch)) {
      if (key.includes(`:${variantId}:`) && (key.endsWith(tail) || key.includes(`${tail}:`))) {
        const n = Number((branch as Record<string, unknown>)[key]);
        if (!Number.isNaN(n)) return Math.max(0, n);
      }
    }
    return 0;
  }

  private skuAggKey(productId: string, variantId: string, sizeLabel: string): string {
    const v = String(variantId || '').trim();
    const s = this.normalizeSizeLabel(sizeLabel);
    return `${String(productId || '').trim()}|${v}|${s}`;
  }

  /** POS lines may store option id in `selectedOptionId` while product rows use `variantId`. */
  private orderItemVariantKey(it: any): string {
    return String(it?.variantId || it?.selectedOptionId || '').trim();
  }

  private async loadPendingPosStockAggregates(): Promise<void> {
    this.skuPendingAgg.clear();
    this.pendingPosOrdersFifo = [];
    try {
      const qRef = query(
        collection(this.firestore, `stores/${this.storeId}/orders`),
        where('stockPending', '==', true)
      );
      const snap = await getDocs(qRef);
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      this.pendingPosOrdersFifo = rows
        .filter((o) => String(o.channel || '').toLowerCase() === 'pos')
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0);
          const tb = b.createdAt?.toMillis?.() ?? (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0);
          return ta - tb;
        });

      for (const o of this.pendingPosOrdersFifo) {
        const items: any[] = Array.isArray(o.items) ? o.items : [];
        for (const it of items) {
          const pid = String(it.productId || it.id || '').trim();
          const vid = this.orderItemVariantKey(it);
          if (!pid) continue;
          const q0 = Number(it.quantity || 0);
          const qd = Number(it.quantityDispatched ?? 0);
          const rem = Math.max(0, q0 - qd);
          const lbls: string[] =
            Array.isArray(it.selectedSizes) && it.selectedSizes.length
              ? it.selectedSizes.map((x: any) => String(x))
              : it.selectedSize
                ? [String(it.selectedSize)]
                : [];
          for (const lbl of lbls) {
            const k = this.skuAggKey(pid, vid, lbl);
            const cur = this.skuPendingAgg.get(k) || { sumQ0: 0, sumRem: 0 };
            cur.sumQ0 += q0;
            cur.sumRem += rem;
            this.skuPendingAgg.set(k, cur);
          }
        }
      }
    } catch {
      this.skuPendingAgg.clear();
      this.pendingPosOrdersFifo = [];
    }
  }

  /**
   * Units that can still be fulfilled across all pending POS lines for this SKU row.
   *
   * Inventory model: `inv = physical_on_hand − total_pending_committed`
   *   → physical_on_hand = inv + pendingRem
   *
   * Dispatchable pool = min(physical_on_hand, total_pending_demand)
   *                   = min(inv + pendingRem, pendingRem)         [capped at demand]
   *                   = max(0, min(inv + pendingRem, pendingRem)) [clamp at 0]
   *
   * Examples:
   *   inv=-7, pendingRem=15 → min(8, 15) = 8  (partially restocked)
   *   inv=-7, pendingRem= 7 → min(0,  7) = 0  (no new stock yet)
   *   inv= 0, pendingRem= 7 → min(7,  7) = 7  ← KEY FIX: inv=0 means exactly restocked
   *   inv= 3, pendingRem= 7 → min(10, 7) = 7  (more than enough)
   *   inv= 5, pendingRem= 0 → min(5,  0) = 0  (no pending orders)
   */
  private sharedPhysicalCapAcrossPending(rawInv: number, sumRemPending: number): number {
    const inv = Number(rawInv) || 0;
    const pendingRem = Math.max(0, Number(sumRemPending) || 0);
    return Math.max(0, Math.min(Math.floor(inv + pendingRem), pendingRem));
  }

  private itemLineMatchesSku(it: any, productId: string, variantId: string, wantNorm: string): boolean {
    const pid = String(it.productId || it.id || '').trim();
    if (pid !== String(productId || '').trim()) return false;
    const wantV = String(variantId || '').trim();
    const itV = this.orderItemVariantKey(it);
    if (wantV !== itV) return false;
    const lbls: string[] =
      Array.isArray(it.selectedSizes) && it.selectedSizes.length
        ? it.selectedSizes.map((x: any) => String(x))
        : it.selectedSize
          ? [String(it.selectedSize)]
          : [];
    if (!lbls.length) return !wantNorm;
    return lbls.some((L) => this.normalizeSizeLabel(L) === wantNorm);
  }

  /**
   * Multi-order POS: global `inventory` is one pool; `rawInv + rem` only works for a single
   * open order. Use aggregate sums + FIFO across pending POS orders (oldest first).
   */
  /**
   * `poolCap` — optional (e.g. set bottleneck = min over sizes of sharedPhysicalCap).
   */
  private fifoShippableForSkuLine(
    productId: string,
    variantId: string,
    sizeLabel: string,
    rawInv: number,
    rem: number,
    q0: number,
    lineItemIndex: number,
    poolCap?: number
  ): number {
    const want = this.normalizeSizeLabel(sizeLabel);
    if (!this.pendingPosOrdersFifo.length) {
      return this.computeShippableFromInventoryPool(rawInv, rem, q0, productId, variantId, sizeLabel, true);
    }
    let sumRem = 0;
    let matchedAnyPendingLine = false;
    for (const o of this.pendingPosOrdersFifo) {
      const items: any[] = Array.isArray(o.items) ? o.items : [];
      for (let ii = 0; ii < items.length; ii++) {
        const it = items[ii];
        if (!this.itemLineMatchesSku(it, productId, variantId, want)) continue;
        matchedAnyPendingLine = true;
        const lineQ0 = Number(it.quantity || 0);
        const qd = Number(it.quantityDispatched ?? 0);
        sumRem += Math.max(0, lineQ0 - qd);
      }
    }
    /** If no line matched (id mismatch / bad data), do not use sumRem 0 — that forces min(inv,0)=0. */
    const sumRemEff = sumRem > 0 ? sumRem : rem;
    let pool = this.sharedPhysicalCapAcrossPending(Number(rawInv), sumRemEff);
    if (poolCap !== undefined && poolCap >= 0) {
      pool = Math.min(pool, Math.floor(poolCap));
    }
    if (!matchedAnyPendingLine) {
      return Math.min(
        rem,
        pool
      );
    }
    let allocForCurrent = 0;
    for (const o of this.pendingPosOrdersFifo) {
      const items: any[] = Array.isArray(o.items) ? o.items : [];
      for (let ii = 0; ii < items.length; ii++) {
        const it = items[ii];
        if (!this.itemLineMatchesSku(it, productId, variantId, want)) continue;
        const lineQ0 = Number(it.quantity || 0);
        const qd = Number(it.quantityDispatched ?? 0);
        const r = Math.max(0, lineQ0 - qd);
        const take = Math.min(r, pool);
        if (o.id === this.orderId && ii === lineItemIndex) {
          allocForCurrent = take;
        }
        pool -= take;
      }
    }
    return Math.min(rem, Math.max(0, allocForCurrent));
  }

  /** Set lines: bottleneck inventory × FIFO so total shippable sets never exceeds min-size available. */
  private fifoShippableForSetOrderLine(
    productId: string,
    vidForKey: string,
    labels: string[],
    getRow: (lbl: string) => any | undefined,
    rem: number,
    q0: number,
    lineItemIndex: number
  ): number {
    let bottleneck = Number.POSITIVE_INFINITY;
    for (const lbl of labels) {
      const row = getRow(lbl);
      const raw = row ? Number(row.inventory ?? 0) : 0;
      const k = this.skuAggKey(productId, vidForKey, lbl);
      const agg = this.skuPendingAgg.get(k);
      const sr = agg && agg.sumRem > 0 ? agg.sumRem : rem;
      bottleneck = Math.min(bottleneck, this.sharedPhysicalCapAcrossPending(raw, sr));
    }
    if (!Number.isFinite(bottleneck)) bottleneck = 0;
    const lbl0 = labels[0] || '';
    const row0 = getRow(lbl0);
    const raw0 = row0 ? Number(row0.inventory ?? 0) : 0;
    return this.fifoShippableForSkuLine(productId, vidForKey, lbl0, raw0, rem, q0, lineItemIndex, bottleneck);
  }

  /** Fallback when pending-order list is empty: cap = min(remaining line, sharedPhysicalCap). */
  private computeShippableFromInventoryPool(
    rawInv: number,
    rem: number,
    _q0: number,
    productId: string,
    variantId: string,
    sizeLabel: string,
    stockPending: boolean
  ): number {
    if (!stockPending) {
      return Math.max(0, Math.floor(rawInv));
    }
    const k = this.skuAggKey(productId, variantId, sizeLabel);
    const agg = this.skuPendingAgg.get(k);
    const sumRemAgg = agg?.sumRem ?? 0;
    const sumRemEff = sumRemAgg > 0 ? sumRemAgg : rem;
    const cap = this.sharedPhysicalCapAcrossPending(Number(rawInv), sumRemEff);
    return Math.min(rem, cap);
  }

  private async computeMaxShippableForLine(idx: number): Promise<number> {
    const rem = this.remainingQtyForItemIndex(idx);
    const it = this.order?.items?.[idx];
    if (!it) return 0;
    const productId = String(it.productId || it.id || '').trim();
    if (!productId) return rem;
    const pending = !!this.order?.stockPending;
    const q0 = Number(it.quantity || 0);

    try {
      const pSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${productId}`));
      if (!pSnap.exists()) return rem;
      const product: any = pSnap.data();

      const locIdRaw = this.order?.location?.id ?? this.order?.location?.locationId ?? 'primary';
      const locId = String(locIdRaw || 'primary').trim() || 'primary';
      const isMain = locId === 'primary' || locId === '';

      let labels: string[] =
        Array.isArray(it.selectedSizes) && it.selectedSizes.length
          ? it.selectedSizes.map((x: any) => String(x))
          : it.selectedSize
            ? [String(it.selectedSize)]
            : [];
      const isSetLine = !!(it as any).isSet && labels.length > 1;
      if (!isSetLine && labels.length > 1) {
        labels = it.selectedSize && String(it.selectedSize).trim() ? [String(it.selectedSize).trim()] : [labels[0]];
      }
      if (!labels.length) return rem;

      const variantId = this.orderItemVariantKey(it);
      let maxSets = Number.POSITIVE_INFINITY;

      const shipCap = (raw: number, lbl: string, vidForKey: string): number => {
        if (!pending) {
          return Math.max(0, Math.floor(raw));
        }
        return this.fifoShippableForSkuLine(productId, vidForKey, lbl, raw, rem, q0, idx);
      };

      const invFromRow = (row: any | undefined, lbl: string, v: any): number => {
        if (!row && !isMain && v) {
          const n = this.readBranchVariantStock(product, locId, String(v.id), lbl);
          if (n > 0) return n;
        }
        const raw = row ? Number(row.inventory ?? 0) : 0;
        if (!isMain && v && raw <= 0) {
          const sk = String(row?.label ?? row?.size ?? lbl).trim();
          const br = this.readBranchVariantStock(product, locId, String(v.id), sk);
          if (br > 0) return br;
        }
        const vidForKey = String(v?.id || variantId || '').trim();
        return shipCap(raw, lbl, vidForKey);
      };

      if (variantId && product.useColorVariants && Array.isArray(product.colorVariants)) {
        let v = (product.colorVariants as any[]).find((x: any) => String(x.id) === variantId);
        if (!v) {
          for (const cv of product.colorVariants as any[]) {
            if (labels.some((lbl) => !!this.findSizeRow(cv.sizes, lbl))) {
              v = cv;
              break;
            }
          }
        }
        if (!v) {
          if (Array.isArray(product.sizes)) {
            if (isSetLine && labels.length > 1 && pending) {
              maxSets = this.fifoShippableForSetOrderLine(
                productId,
                variantId,
                labels,
                (lbl) => this.findSizeRow(product.sizes, lbl),
                rem,
                q0,
                idx
              );
            } else {
              maxSets = Number.POSITIVE_INFINITY;
              for (const lbl of labels) {
                const row = this.findSizeRow(product.sizes, lbl);
                const raw = row ? Number(row.inventory ?? 0) : 0;
                const inv = shipCap(raw, lbl, variantId);
                maxSets = Math.min(maxSets, inv);
              }
            }
          } else {
            maxSets = shipCap(Number(product.totalInventory ?? 0), labels[0] || '', variantId);
          }
        } else {
          if (isSetLine && labels.length > 1 && pending) {
            maxSets = this.fifoShippableForSetOrderLine(
              productId,
              String(v.id),
              labels,
              (lbl) => this.findSizeRow(v.sizes, lbl),
              rem,
              q0,
              idx
            );
          } else {
            for (const lbl of labels) {
              const row = this.findSizeRow(v.sizes, lbl);
              const inv = invFromRow(row, lbl, v);
              maxSets = Math.min(maxSets, inv);
            }
          }
          if (maxSets === 0 && labels.length === 1 && Array.isArray(v.sizes) && v.sizes.length === 1) {
            const raw = Number(v.sizes[0].inventory ?? 0);
            maxSets = shipCap(raw, labels[0] || '', String(v.id));
          }
        }
      } else if (Array.isArray(product.sizes)) {
        if (isSetLine && labels.length > 1 && pending) {
          maxSets = this.fifoShippableForSetOrderLine(
            productId,
            variantId,
            labels,
            (lbl) => this.findSizeRow(product.sizes, lbl),
            rem,
            q0,
            idx
          );
        } else {
          for (const lbl of labels) {
            const row = this.findSizeRow(product.sizes, lbl);
            const raw = row ? Number(row.inventory ?? 0) : 0;
            maxSets = Math.min(maxSets, shipCap(raw, lbl, variantId));
          }
        }
      } else {
        maxSets = shipCap(Number(product.totalInventory ?? 0), labels[0] || '', variantId);
      }

      if (!Number.isFinite(maxSets)) maxSets = 0;
      return Math.min(rem, Math.floor(maxSets));
    } catch {
      return rem;
    }
  }

  async refreshLineMaxShippable(): Promise<void> {
    await this.loadPendingPosStockAggregates();
    const n = this.order?.items?.length || 0;
    this.lineMaxShippable = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      this.lineMaxShippable[i] = await this.computeMaxShippableForLine(i);
    }
  }

  async openPartialDispatchModal(): Promise<void> {
    if (!this.order || !this.showPartialDispatchUi) return;
    await this.refreshLineMaxShippable();
    const len = this.order.items.length;
    this.partialDispatchQty = [];
    let totalShippableNow = 0;
    for (let i = 0; i < len; i++) {
      const cap = this.maxShippableNow(i);
      this.partialDispatchQty.push(cap > 0 ? cap : 0);
      totalShippableNow += cap;
    }
    // If nothing is shippable (stock not yet restocked), show helpful message and do not open modal
    if (totalShippableNow <= 0) {
      const totalRemaining = this.remainingDispatchUnits();
      alert(
        `⚠️ No stock available right now.\n\n` +
        `${totalRemaining} unit(s) still pending for this order.\n` +
        `Please add stock to the product inventory first, then try dispatching.`
      );
      return;
    }
    this.partialDispatchTracking = { trackingNumber: '', trackingLink: '' };
    this.showPartialDispatchModal = true;
  }

  closePartialDispatchModal(): void {
    this.showPartialDispatchModal = false;
  }

  getSelectedDispatchRecord(): any | null {
    const list = this.order?.dispatches;
    if (!Array.isArray(list) || !list.length) return null;
    const idx = Math.min(Math.max(0, this.selectedDispatchWaveIndex), list.length - 1);
    return list[idx] || null;
  }

  /** Match POS direct invoice transport GST rule using CRM lead fields. */
  private resolveTransporterGstinForInvoice(c: any): string {
    if (!c) return '';
    const hasTransporter = !!(
      String(c.transporterName || '').trim() || String(c.transportMasterId || '').trim()
    );
    if (!hasTransporter) return '';
    return String(c.gstNumber || c.transporterGstin || '').trim();
  }

  /**
   * Receiver GSTIN for invoice (same behavior as POS):
   * prefer customerGstNumber/gstin; if transporter is not selected, allow gstNumber fallback.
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

  private buildInvoiceDataForDispatch(d: any): InvoiceData {
    const crm = this.crmCustomer || this.order?.customer || null;
    const customerGstin =
      String(this.order.gstin || this.order.customer?.gstin || '').trim() ||
      this.resolveCustomerGstinForInvoice(crm);
    const transporterName =
      String(this.order.transporterName || '').trim() ||
      String(crm?.transporterName || '').trim();
    const transporterGstin =
      String(this.order.transporterGstNo || this.order.transportGstin || '').trim() ||
      this.resolveTransporterGstinForInvoice(crm);
    const agentName =
      String(this.order.agentName || '').trim() ||
      String(crm?.agentName || crm?.agencyName || '').trim();
    const agentPhone =
      String(this.order.agentPhone || '').trim() ||
      String(crm?.agentPhone || '').trim();
    const customerData = {
      name: `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer',
      phone: this.order.phone || '',
      email: this.order.email || '',
      address: this.order.address || '',
      city: this.order.city || '',
      state: this.order.state || '',
      pin: this.order.pin || '',
      gstin: customerGstin || '',
      transporterName,
      transporterGstin,
      agencyName: agentName || String(this.order.agencyName || crm?.agencyName || '').trim(),
      agentName: agentName || String(this.order.customer?.agentName || this.order.customer?.agencyName || '').trim(),
      agentPhone
    };

    const waveItems = Array.isArray(d.items) ? d.items : [];
    const items = this.mapOrderItemsToInvoicePayload(
      waveItems.map((item: any) => ({
        ...item,
        id: item.productId || item.id,
        productId: item.productId || item.id
      }))
    );

    const storeLocation = this.order.location || null;
    const invDate = d.dispatchedAt?.toDate ? d.dispatchedAt.toDate() : new Date(d.dispatchedAt || Date.now());
    const cgst = Number(d.cgst ?? d.tax?.cgst ?? 0);
    const sgst = Number(d.sgst ?? d.tax?.sgst ?? 0);
    const igst = Number(d.igst ?? d.tax?.igst ?? 0);
    const taxTotal =
      typeof d.tax === 'number'
        ? d.tax
        : Number((d.tax && (d.tax as any).total) ?? cgst + sgst + igst);

    return {
      orderId: this.orderId,
      orderNumber: d.invoiceNumber || this.order.orderNumber || this.orderId,
      invoiceTitle: this.selectedInvoiceFormat === 'format1' ? 'TAX INVOICE' : 'Invoice',
      date: invDate,
      customer: customerData,
      items,
      subtotal: this.money(d.subtotal ?? 0),
      shipping: this.money(d.shipping ?? 0),
      tax: this.money(taxTotal),
      discount: this.money(d.discount ?? 0),
      cgst: this.money(cgst),
      sgst: this.money(sgst),
      igst: this.money(igst),
      total: this.money(d.total ?? 0),
      paymentMethod: this.order.paymentMethod || 'Cash',
      storeName:
        storeLocation?.name ||
        this.storeProfile?.brandName ||
        this.storeCustomisation?.storeName ||
        this.storeDoc?.name ||
        'Store',
      storeAddress: storeLocation?.address || this.storeProfile?.address || this.storeDoc?.address || '',
      storePhone:
        storeLocation?.phone || this.storeProfile?.contactNo || this.storeDoc?.contactNo || this.storeDoc?.phone || '',
      storeEmail: storeLocation?.email || this.storeProfile?.email || this.storeDoc?.email || '',
      storeLogo: this.storeCustomisation?.logo || '',
      storeGstin: storeLocation?.gstin || this.storeProfile?.gstNo || '',
      storeState: storeLocation?.state || this.storeProfile?.state || '',
      storeStateCode: this.storeProfile?.stateCode || '',
      bankName: this.storeProfile?.bankName || '',
      bankAccount: this.storeProfile?.bankAccount || '',
      bankIfsc: this.storeProfile?.bankIfsc || '',
      bankBranch: this.storeProfile?.bankBranch || '',
      pricingMode: (this.order?.pricingMode || 'inclusive') as 'inclusive' | 'exclusive'
    };
  }

  async submitPartialDispatch(): Promise<void> {
    if (!this.order) return;
    const items: any[] = Array.isArray(this.order.items) ? this.order.items : [];
    const ship: number[] = items.map((_, i) => Math.max(0, Math.floor(Number(this.partialDispatchQty[i] ?? 0))));
    let anyShip = false;
    for (let i = 0; i < items.length; i++) {
      const max = this.maxShippableNow(i);
      if (ship[i] > max) {
        alert(`Line ${i + 1}: ship at most ${max} (available stock).`);
        return;
      }
      if (ship[i] > 0) anyShip = true;
    }
    if (!anyShip) {
      alert('Enter quantity to ship for at least one line.');
      return;
    }

    this.savingPartialDispatch = true;
    try {
      await this.refreshLineMaxShippable();
      for (let i = 0; i < items.length; i++) {
        const max = this.maxShippableNow(i);
        if (ship[i] > max) {
          alert(`Line ${i + 1}: ship at most ${max}.`);
          return;
        }
      }

      const pricingMode = (this.order.pricingMode || 'inclusive') as 'inclusive' | 'exclusive';
      let orderGross = 0;
      for (const it of items) {
        orderGross += this.money(Number(it.unitPrice || 0) * Number(it.quantity || 0));
      }
      const waveItems: OrderItem[] = [];
      const waveSourceIdx: number[] = [];
      let waveGross = 0;
      for (let i = 0; i < items.length; i++) {
        if (ship[i] <= 0) continue;
        const raw = items[i];
        waveSourceIdx.push(i);
        const wi: OrderItem = {
          id: String(raw.productId || raw.id || ''),
          name: raw.name,
          photos: raw.photos || [],
          quantity: ship[i],
          unitPrice: Number(raw.unitPrice || 0),
          total: this.money(Number(raw.unitPrice || 0) * ship[i]),
          isSet: !!raw.isSet,
          selectedSize: raw.selectedSize || null,
          selectedSetSizes: raw.selectedSetSizes || raw.selectedSizes || []
        };
        (wi as any).pieceCount = raw.pieceCount;
        waveItems.push(wi);
        waveGross += this.money(Number(raw.unitPrice || 0) * ship[i]);
      }

      const ratio = orderGross > 0 ? waveGross / orderGross : 0;
      const waveDiscount = this.money((this.order.discount || 0) * ratio);
      const t = this.calculateTotals(waveItems, waveDiscount, pricingMode);
      const waveShipping = this.money((this.order.shipping || 0) * ratio);
      const adjustedGrand = this.money(t.grandTotal - t.shipping + waveShipping);

      const lineTaxes: Array<{ net: number; tax: number }> = [];
      let wgSum = waveGross;
      if (wgSum <= 0) wgSum = 1;
      for (const wit of waveItems) {
        const lg = this.money(wit.unitPrice * wit.quantity);
        const p = lg / wgSum;
        const lineTaxAmt = this.money(t.tax.total * p);
        const lineNet = this.money(pricingMode === 'inclusive' ? lg - lineTaxAmt : lg);
        lineTaxes.push({ net: lineNet, tax: lineTaxAmt });
      }

      const waveNum = (this.order.dispatches?.length || 0) + 1;
      const baseNo = String(this.order.orderNumber || this.orderId);
      const invoiceNumber = `${baseNo}-D${String(waveNum).padStart(2, '0')}`;
      const now = Timestamp.now();
      const dispatchId = `d-${waveNum}-${Date.now()}`;

      const pdItems = waveItems.map((wit, widx) => {
        const src = items[waveSourceIdx[widx]];
        return {
          productId: wit.id,
          name: wit.name,
          quantity: wit.quantity,
          qty: wit.quantity,
          unitPrice: wit.unitPrice,
          price: wit.unitPrice,
          total: wit.total,
          sku: (src as any)?.sku || '',
          size: (src as any)?.selectedSize || (src as any)?.selectedSizes?.join?.(', ') || '',
          hsn: (src as any)?.hsn || '621142',
          taxRate:
            this.selectedInvoiceFormat === 'format1'
              ? getGstRate(
                  this.productMetadata[wit.id]?.price || wit.unitPrice,
                  Number((wit as any).pieceCount) ||
                    (wit.selectedSetSizes?.length ? wit.selectedSetSizes.length : 1)
                ) * 100
              : 0,
          pieceCount: (src as any)?.pieceCount,
          isSet: !!(src as any)?.isSet,
          selectedSize: (src as any)?.selectedSize,
          selectedSizes: (src as any)?.selectedSizes || (src as any)?.selectedSetSizes,
          variantId: (src as any)?.variantId
        };
      });

      const dispatchEntry = {
        dispatchId,
        invoiceNumber,
        dispatchedAt: now,
        gstReportEligible: true,
        items: pdItems,
        lineTaxes,
        subtotal: t.subtotal,
        discount: waveDiscount,
        shipping: waveShipping,
        cgst: t.tax.cgst,
        sgst: t.tax.sgst,
        igst: t.tax.igst,
        tax: t.tax.total,
        total: adjustedGrand,
        trackingNumber: this.partialDispatchTracking.trackingNumber || '',
        trackingLink: this.partialDispatchTracking.trackingLink || ''
      };

      const updatedItems = items.map((it: any, i: number) => ({
        ...it,
        quantityDispatched: Number(it.quantityDispatched ?? 0) + (ship[i] || 0)
      }));

      const remainingAfter = updatedItems.reduce((sum: number, it: any) => {
        const ord = Number(it.quantity || 0);
        const done = Number(it.quantityDispatched ?? 0);
        return sum + Math.max(0, ord - done);
      }, 0);

      const newStatus = remainingAfter === 0 ? 'Dispatched' : 'Partially Dispatched';
      const stillPending = remainingAfter > 0;

      const timelineEntry = {
        type: 'partial-dispatch',
        message:
          remainingAfter === 0
            ? `Final shipment ${invoiceNumber}; order fully dispatched.`
            : `Partial shipment ${invoiceNumber} (${waveItems.reduce((s, w) => s + w.quantity, 0)} units).`,
        createdAt: now
      };

      const updates: any = {
        items: updatedItems,
        dispatches: [...(this.order.dispatches || []), dispatchEntry],
        lastDispatchAt: now,
        gstReportEligible: true,
        timeline: [...(this.order.timeline || []), timelineEntry],
        status: newStatus,
        stockPending: stillPending
      };

      if (remainingAfter === 0) {
        updates.trackingNumber = this.partialDispatchTracking.trackingNumber || this.order.trackingNumber || '';
        updates.trackingLink = this.partialDispatchTracking.trackingLink || this.order.trackingLink || '';
        updates.dispatchedAt = now;
        updates.taxInvoiceIssuedAt = now;
        updates.allowsPartialDispatch = false;
      }

      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, updates);

      this.order.items = updatedItems;
      this.order.dispatches = [...(this.order.dispatches || []), dispatchEntry];
      this.order.lastDispatchAt = now;
      this.order.gstReportEligible = true;
      this.order.timeline = [...(this.order.timeline || []), timelineEntry];
      this.order.status = newStatus;
      this.order.stockPending = stillPending;
      if (remainingAfter === 0) {
        (this.order as any).dispatchedAt = now;
        (this.order as any).taxInvoiceIssuedAt = now;
        this.order.trackingNumber = updates.trackingNumber;
        this.order.trackingLink = updates.trackingLink;
        (this.order as any).allowsPartialDispatch = false;
      }

      this.selectedDispatchWaveIndex = (this.order.dispatches?.length || 1) - 1;
      this.closePartialDispatchModal();
      this.refreshTotals();

      await this.invoiceService.downloadInvoice(
        this.buildInvoiceDataForDispatch(dispatchEntry),
        this.selectedInvoiceFormat,
        this.storeId,
        this.isManufacturerStore ? 'manufacturer' : 'retailer'
      );

      alert(
        remainingAfter === 0
          ? `✅ Final shipment saved. Tax invoice ${invoiceNumber} downloaded; order is Dispatched; stock backlog cleared for this order.`
          : `✅ Partial shipment saved. Tax invoice ${invoiceNumber} downloaded; GST will use this dispatch date. Status: Partially Dispatched.`
      );
    } catch (e) {
      console.error('Partial dispatch failed', e);
      alert('Could not save partial dispatch. Please try again.');
    } finally {
      this.savingPartialDispatch = false;
    }
  }

  /**
   * Manufacturer + POS: tax invoice is issued at dispatch (not at POS checkout). Until then, hide print/share.
   */
  get canIssueTaxInvoice(): boolean {
    if (!this.order) return false;
    if (!this.isManufacturerStore || String(this.order.channel || '').toLowerCase() !== 'pos') {
      return true;
    }
    if (Array.isArray(this.order.dispatches) && this.order.dispatches.length > 0) {
      return true;
    }
    const st = String(this.order.status || '');
    return ['Partially Dispatched', 'Dispatched', 'Delivered', 'Partially Returned', 'Fully Returned'].includes(st);
  }

  // ================= Invoice PDF =================
  async printInvoice() {
    if (!this.order) {
      alert('Order not found');
      return;
    }
    if (!this.canIssueTaxInvoice) {
      alert('Tax invoice is available after dispatch.');
      return;
    }

    try {
      if (
        this.isManufacturerPosOrder &&
        Array.isArray(this.order.dispatches) &&
        this.order.dispatches.length > 0
      ) {
        const d = this.getSelectedDispatchRecord();
        if (!d) {
          alert('Select a shipment wave to print.');
          return;
        }
        await this.invoiceService.downloadInvoice(
          this.buildInvoiceDataForDispatch(d),
          this.selectedInvoiceFormat,
          this.storeId,
          this.isManufacturerStore ? 'manufacturer' : 'retailer'
        );
        return;
      }

      // Prepare customer data
      const customerData = {
        name: `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer',
        phone: this.order.phone || '',
        email: this.order.email || '',
        address: this.order.address || '',
        city: this.order.city || '',
        state: this.order.state || '',
        pin: this.order.pin || '',
        gstin: this.order.gstin || (this.order.customer?.gstin) || '',
        transporterName: this.order.transporterName || this.order.customer?.transporterName || '',
        agencyName: this.order.agencyName || this.order.customer?.agencyName || ''
      };

      const invoiceItems = this.getInvoiceItems();
      const items = this.mapOrderItemsToInvoicePayload(invoiceItems);

      // Get invoice totals snapshot
      const invoiceTotals = this.getInvoiceTotalsSnapshot();

      // Get store location info (similar to POS component)
      const storeLocation = this.order.location || null;

      // Prepare invoice data
      const invoiceData: InvoiceData = {
        orderId: this.orderId,
        orderNumber: this.order.orderNumber || this.orderId,
        invoiceTitle: this.selectedInvoiceFormat === 'format1' ? 'TAX INVOICE' : 'Invoice',
        date: this.order.createdAt?.toDate ? this.order.createdAt.toDate() : new Date(this.order.createdAt || Date.now()),
        customer: customerData,
        items: items,
        subtotal: invoiceTotals.subtotal,
        shipping: invoiceTotals.shipping,
        tax: invoiceTotals.tax.total,
        discount: invoiceTotals.discount ?? 0,
        cgst: invoiceTotals.tax.cgst,
        sgst: invoiceTotals.tax.sgst,
        igst: invoiceTotals.tax.igst,
        total: invoiceTotals.total,
        paymentMethod: this.order.paymentMethod || 'Cash',
        storeName: storeLocation?.name || this.storeProfile?.brandName || this.storeCustomisation?.storeName || this.storeDoc?.name || 'Store',
        storeAddress: storeLocation?.address || this.storeProfile?.address || this.storeDoc?.address || '',
        storePhone: storeLocation?.phone || this.storeProfile?.contactNo || this.storeDoc?.contactNo || this.storeDoc?.phone || '',
        storeEmail: storeLocation?.email || this.storeProfile?.email || this.storeDoc?.email || '',
        storeLogo: this.storeCustomisation?.logo || '',
        storeGstin: storeLocation?.gstin || this.storeProfile?.gstNo || '',
        storeState: storeLocation?.state || this.storeProfile?.state || '',
        storeStateCode: this.storeProfile?.stateCode || '',
        bankName: this.storeProfile?.bankName || '',
        bankAccount: this.storeProfile?.bankAccount || '',
        bankIfsc: this.storeProfile?.bankIfsc || '',
        bankBranch: this.storeProfile?.bankBranch || '',
        pricingMode: (this.order?.pricingMode || 'inclusive') as 'inclusive' | 'exclusive'
      };

      // Download invoice with selected format
      await this.invoiceService.downloadInvoice(
        invoiceData,
        this.selectedInvoiceFormat,
        this.storeId,
        this.isManufacturerStore ? 'manufacturer' : 'retailer'
      );
    } catch (error) {
      console.error('Error downloading invoice:', error);
      alert('Failed to download invoice. Please try again.');
    }
  }

  // ================= WhatsApp Share Invoice =================
  async shareInvoiceViaWhatsApp() {
    if (!this.order) {
      alert('Order not found');
      return;
    }
    if (!this.canIssueTaxInvoice) {
      alert('Tax invoice is available after dispatch.');
      return;
    }

    const phoneNumber = this.order.phone || '';
    if (!phoneNumber) {
      alert('Customer phone number not found. Cannot share via WhatsApp.');
      return;
    }

    try {
      if (
        this.isManufacturerPosOrder &&
        Array.isArray(this.order.dispatches) &&
        this.order.dispatches.length > 0
      ) {
        const d = this.getSelectedDispatchRecord();
        if (!d) {
          alert('Select a shipment wave.');
          return;
        }
        const invoiceData = this.buildInvoiceDataForDispatch(d);
        const pdfBlob = await this.invoiceService.generateInvoiceBlob(
          invoiceData,
          this.selectedInvoiceFormat,
          this.storeId,
          this.isManufacturerStore ? 'manufacturer' : 'retailer'
        );
        const orderNumber = d.invoiceNumber || this.order.orderNumber || this.orderId;
        const customerName =
          `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() ||
          this.order.customerName ||
          'Customer';
        const invoiceType = this.selectedInvoiceFormat === 'format1' ? 'GST Invoice' : 'Invoice';
        const message = `Hello ${customerName},\n\nYour ${invoiceType} for ${orderNumber} is attached. Total: ₹${this.money(d.total).toFixed(2)}\n\nThank you!`;
        let formattedPhone = phoneNumber.trim().replace(/\D+/g, '');
        if (formattedPhone.length === 10) formattedPhone = '91' + formattedPhone;
        const fileName = `Invoice-${orderNumber}.pdf`;
        const url = URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => {
          URL.revokeObjectURL(url);
          window.open(`https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`, '_blank');
        }, 300);
        return;
      }

      // First, generate and download the invoice PDF
      // Reuse the same logic as printInvoice
      const customerData = {
        name: `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer',
        phone: phoneNumber,
        email: this.order.email || '',
        address: this.order.address || '',
        city: this.order.city || '',
        state: this.order.state || '',
        pin: this.order.pin || '',
        gstin: this.order.gstin || (this.order.customer?.gstin) || '',
        transporterName: this.order.transporterName || this.order.customer?.transporterName || '',
        agencyName: this.order.agencyName || this.order.customer?.agencyName || ''
      };

      const invoiceItems = this.getInvoiceItems();
      const items = this.mapOrderItemsToInvoicePayload(invoiceItems);

      const invoiceTotals = this.getInvoiceTotalsSnapshot();
      const storeLocation = this.order.location || null;

      const invoiceData: InvoiceData = {
        orderId: this.orderId,
        orderNumber: this.order.orderNumber || this.orderId,
        date: this.order.createdAt?.toDate ? this.order.createdAt.toDate() : new Date(this.order.createdAt || Date.now()),
        customer: customerData,
        items: items,
        subtotal: invoiceTotals.subtotal,
        shipping: invoiceTotals.shipping,
        tax: invoiceTotals.tax.total,
        discount: invoiceTotals.discount ?? 0,
        cgst: invoiceTotals.tax.cgst,
        sgst: invoiceTotals.tax.sgst,
        igst: invoiceTotals.tax.igst,
        total: invoiceTotals.total,
        paymentMethod: this.order.paymentMethod || 'Cash',
        storeName: storeLocation?.name || this.storeProfile?.brandName || this.storeCustomisation?.storeName || this.storeDoc?.name || 'Store',
        storeAddress: storeLocation?.address || this.storeProfile?.address || this.storeDoc?.address || '',
        storePhone: storeLocation?.phone || this.storeProfile?.contactNo || this.storeDoc?.contactNo || this.storeDoc?.phone || '',
        storeEmail: storeLocation?.email || this.storeProfile?.email || this.storeDoc?.email || '',
        storeLogo: this.storeCustomisation?.logo || '',
        storeGstin: storeLocation?.gstin || this.storeProfile?.gstNo || '',
        storeState: storeLocation?.state || this.storeProfile?.state || '',
        storeStateCode: this.storeProfile?.stateCode || '',
        bankName: this.storeProfile?.bankName || '',
        bankAccount: this.storeProfile?.bankAccount || '',
        bankIfsc: this.storeProfile?.bankIfsc || '',
        bankBranch: this.storeProfile?.bankBranch || '',
        pricingMode: (this.order?.pricingMode || 'inclusive') as 'inclusive' | 'exclusive'
      };

      // Generate invoice PDF as blob (without downloading)
      const pdfBlob = await this.invoiceService.generateInvoiceBlob(
        invoiceData,
        this.selectedInvoiceFormat,
        this.storeId,
        this.isManufacturerStore ? 'manufacturer' : 'retailer'
      );

      // Prepare message
      const customerName = customerData.name;
      const orderNumber = this.order.orderNumber || this.orderId;
      const invoiceType = this.selectedInvoiceFormat === 'format1' ? 'GST Invoice' : 'Invoice';
      const message = `Hello ${customerName},\n\nYour ${invoiceType} for Order #${orderNumber} is attached. Total Amount: ₹${invoiceTotals.total.toFixed(2)}\n\nThank you for your business!`;

      // Format phone number for WhatsApp
      // Remove all non-digit characters (including +, spaces, dashes, etc.)
      let formattedPhone = phoneNumber.trim().replace(/\D+/g, '');
      
      // If it's a 10-digit number (Indian format), add 91 prefix
      if (formattedPhone.length === 10) {
        formattedPhone = '91' + formattedPhone;
      }

      // Download PDF and open WhatsApp Web directly (no share dialog)
      // User can manually attach the downloaded file in WhatsApp Web
      const fileName = `Invoice-${orderNumber}.pdf`;
      const url = URL.createObjectURL(pdfBlob);
      
      // Create download link
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up and open WhatsApp Web directly after short delay
      setTimeout(() => {
        URL.revokeObjectURL(url);
        const whatsappUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
        window.open(whatsappUrl, '_blank');
      }, 300);
    } catch (error) {
      console.error('Error sharing invoice via WhatsApp:', error);
      alert('Failed to share invoice via WhatsApp. Please try again.');
    }
  }

  // ================= Email Share Invoice =================
  async shareInvoiceViaEmail() {
    if (!this.order) {
      alert('Order not found');
      return;
    }
    if (!this.canIssueTaxInvoice) {
      alert('Tax invoice is available after dispatch.');
      return;
    }

    const customerEmail = this.order.email || '';
    if (!customerEmail) {
      alert('Customer email not found. Cannot send invoice via Email.');
      return;
    }

    try {
      if (
        this.isManufacturerPosOrder &&
        Array.isArray(this.order.dispatches) &&
        this.order.dispatches.length > 0
      ) {
        const d = this.getSelectedDispatchRecord();
        if (!d) {
          alert('Select a shipment wave.');
          return;
        }
        const invoiceData = this.buildInvoiceDataForDispatch(d);
        const pdfBlob = await this.invoiceService.generateInvoiceBlob(
          invoiceData,
          this.selectedInvoiceFormat,
          this.storeId,
          this.isManufacturerStore ? 'manufacturer' : 'retailer'
        );
        const pdfBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(pdfBlob);
        });
        const orderNumber = d.invoiceNumber || this.order.orderNumber || this.orderId;
        const customerName =
          `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() ||
          this.order.customerName ||
          'Customer';
        const invoiceType = this.selectedInvoiceFormat === 'format1' ? 'GST Invoice' : 'Invoice';
        const storeName =
          this.order.location?.name ||
          this.storeProfile?.brandName ||
          this.storeCustomisation?.storeName ||
          'Store';
        const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
        const result = await sendEmailFunction({
          storeId: this.storeId,
          customerEmail,
          subject: `Invoice - ${orderNumber} - ${storeName}`,
          body: `Hello ${customerName},\n\nAttached: ${invoiceType} for ${orderNumber}.\nTotal: ₹${this.money(d.total).toFixed(2)}\n\nThank you,\n${storeName}`,
          pdfBase64,
          fileName: `Invoice-${orderNumber}.pdf`
        });
        if (result.data && (result.data as any).success) {
          alert(`✅ Invoice sent to ${customerEmail}`);
        } else {
          throw new Error('Email failed');
        }
        return;
      }

      // Prepare customer data
      const customerData = {
        name: `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer',
        phone: this.order.phone || '',
        email: customerEmail,
        address: this.order.address || '',
        city: this.order.city || '',
        state: this.order.state || '',
        pin: this.order.pin || '',
        gstin: this.order.gstin || (this.order.customer?.gstin) || '',
        transporterName: this.order.transporterName || this.order.customer?.transporterName || '',
        agencyName: this.order.agencyName || this.order.customer?.agencyName || ''
      };

      const invoiceItems = this.getInvoiceItems();
      const items = this.mapOrderItemsToInvoicePayload(invoiceItems);

      const invoiceTotals = this.getInvoiceTotalsSnapshot();
      const storeLocation = this.order.location || null;

      const invoiceData: InvoiceData = {
        orderId: this.orderId,
        orderNumber: this.order.orderNumber || this.orderId,
        date: this.order.createdAt?.toDate ? this.order.createdAt.toDate() : new Date(this.order.createdAt || Date.now()),
        customer: customerData,
        items: items,
        subtotal: invoiceTotals.subtotal,
        shipping: invoiceTotals.shipping,
        tax: invoiceTotals.tax.total,
        discount: invoiceTotals.discount ?? 0,
        cgst: invoiceTotals.tax.cgst,
        sgst: invoiceTotals.tax.sgst,
        igst: invoiceTotals.tax.igst,
        total: invoiceTotals.total,
        paymentMethod: this.order.paymentMethod || 'Cash',
        storeName: storeLocation?.name || this.storeProfile?.brandName || this.storeCustomisation?.storeName || this.storeDoc?.name || 'Store',
        storeAddress: storeLocation?.address || this.storeProfile?.address || this.storeDoc?.address || '',
        storePhone: storeLocation?.phone || this.storeProfile?.contactNo || this.storeDoc?.contactNo || this.storeDoc?.phone || '',
        storeEmail: storeLocation?.email || this.storeProfile?.email || this.storeDoc?.email || '',
        storeLogo: this.storeCustomisation?.logo || '',
        storeGstin: storeLocation?.gstin || this.storeProfile?.gstNo || '',
        storeState: storeLocation?.state || this.storeProfile?.state || '',
        storeStateCode: this.storeProfile?.stateCode || '',
        bankName: this.storeProfile?.bankName || '',
        bankAccount: this.storeProfile?.bankAccount || '',
        bankIfsc: this.storeProfile?.bankIfsc || '',
        bankBranch: this.storeProfile?.bankBranch || '',
        pricingMode: (this.order?.pricingMode || 'inclusive') as 'inclusive' | 'exclusive'
      };

      // Generate invoice PDF as blob
      const pdfBlob = await this.invoiceService.generateInvoiceBlob(
        invoiceData,
        this.selectedInvoiceFormat,
        this.storeId,
        this.isManufacturerStore ? 'manufacturer' : 'retailer'
      );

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
      const customerName = customerData.name;
      const orderNumber = this.order.orderNumber || this.orderId;
      const invoiceType = this.selectedInvoiceFormat === 'format1' ? 'GST Invoice' : 'Invoice';
      const storeName = storeLocation?.name || this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store';
      
      const emailSubject = `Invoice - Order #${orderNumber} - ${storeName}`;
      const emailBody = `Hello ${customerName},\n\nPlease find attached your ${invoiceType} for Order #${orderNumber}.\n\nOrder Details:\n- Order Number: ${orderNumber}\n- Total Amount: ₹${invoiceTotals.total.toFixed(2)}\n- Payment Method: ${this.order.paymentMethod || 'Cash'}\n\nThank you for your business!\n\nBest regards,\n${storeName}`;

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
        alert(`✅ Invoice sent successfully to ${customerEmail}!`);
      } else {
        throw new Error('Email sending failed');
      }
    } catch (error: any) {
      console.error('Error sharing invoice via Email:', error);
      const errorMessage = error.message || 'Failed to send invoice via Email. Please try again.';
      alert(errorMessage);
    }
  }

  // ================= Status & Payments =================
  async updateOrderStatus(newStatus: string) {
    const current = this.order.status;
    const currentIndex = this.statuses.indexOf(current);
    const newIndex = this.statuses.indexOf(newStatus);

    // Backorder guard: manufacturer pending-stock orders cannot move to Accepted+
    // until inventory is replenished (no negative stock on required product sizes).
    const canProceed = await this.canMovePendingStockOrderTo(newStatus);
    if (!canProceed) return;

    // Check if statuses are return statuses
    const isNewReturnStatus = newStatus === 'Partially Returned' || newStatus === 'Fully Returned';
    const isCurrentReturnStatus = current === 'Partially Returned' || current === 'Fully Returned';
    const isCurrentDelivered = current === 'Delivered';
    
    // Allow return status transitions:
    // - Delivered -> Partially Returned
    // - Delivered -> Fully Returned
    // - Partially Returned -> Fully Returned
    if (isNewReturnStatus) {
      if (!isCurrentDelivered && !isCurrentReturnStatus) {
        alert('Return status can only be set from "Delivered" or another return status.');
        return;
      }
      // Allow Partially Returned -> Fully Returned
      if (newStatus === 'Fully Returned' && current === 'Partially Returned') {
        // This is allowed, continue
      } else if (newStatus === 'Partially Returned' && current === 'Fully Returned') {
        // Allow going back from Fully to Partially (in case of error)
        // This is allowed, continue
      }
    } else if (isCurrentReturnStatus) {
      // If current is a return status and trying to change to non-return status
      // Only allow going back to Delivered
      if (newStatus !== 'Delivered') {
        alert('Cannot change from return status to non-return status. Only "Delivered" is allowed.');
        return;
      }
    }
    
    // For non-return statuses, enforce step-by-step progression.
    // Exception: allow jumping OVER 'Partially Dispatched' when the order is NOT a backorder
    // (i.e. full stock was available → Processed → Dispatched directly, skipping Partially Dispatched).
    const partialDispIdx = this.statuses.indexOf('Partially Dispatched');
    const isJumpingOverPartialDispatch =
      !this.order?.stockPending &&
      currentIndex < partialDispIdx &&
      newIndex === partialDispIdx + 1; // Dispatched is right after Partially Dispatched

    if (
      !isNewReturnStatus &&
      !isCurrentReturnStatus &&
      !isJumpingOverPartialDispatch &&
      !(newIndex === currentIndex + 1 || newIndex === currentIndex - 1)
    ) {
      alert('Status must change step-by-step.');
      return;
    }

    // If status is being changed to "Dispatched", open tracking modal first
    if (newStatus === 'Dispatched' && current !== 'Dispatched') {
      if (
        this.isManufacturerPosOrder &&
        this.order?.stockPending &&
        this.remainingDispatchUnits() > 0
      ) {
        alert(
          'Complete all partial shipments first (Partial dispatch button). Remaining quantity is not yet dispatched.'
        );
        return;
      }
      if (!this.canDispatchByAdvanceRule(true)) return;
      this.dispatchModalMode = 'simple';
      // Original flow: only tracking number/link (do not pre-fill bilty fields in UI)
      this.trackingData = {
        trackingNumber: this.order?.trackingNumber || '',
        trackingLink: this.order?.trackingLink || '',
        transporterName: '',
        transporterGstNo: '',
        lrNo: '',
        biltyUrl: '',
        biltyName: '',
        biltyTrackingNumber: '',
        biltyTrackingLink: '',
        biltyInvoiceNumber: '',
        biltyStatus: '',
        biltyDispatchMode: '',
        biltyDispatchStatus: '',
        biltyReceivedStatus: ''
      };
      this.showTrackingModal = true;
      // Don't update status yet - wait for tracking details
      return;
    }

    // Update status and send notifications
    await this.updateStatusAndNotify(newStatus, current);
  }

  private async canMovePendingStockOrderTo(newStatus: string): Promise<boolean> {
    if (!this.isManufacturerStore) return true;
    if (!this.order?.stockPending) return true;

    /** POS backorder: partial dispatch uses live/derived qty — do not block Accept. */
    if (this.isManufacturerPosOrder) return true;

    const targetIdx = this.statuses.indexOf(newStatus);
    const acceptedIdx = this.statuses.indexOf('Accepted');
    if (targetIdx < acceptedIdx) return true;

    const pendingItems = await this.getPendingStockShortages();
    if (!pendingItems.length) return true;

    const preview = pendingItems
      .slice(0, 6)
      .map((x) => `${x.productName} (${x.sizeLabel}) is ${x.shortBy} short`)
      .join('\n');
    const more = pendingItems.length > 6 ? `\n…and ${pendingItems.length - 6} more` : '';
    alert(
      `Inventory update first.\nThis order cannot be Accepted until stock is replenished.\n\n${preview}${more}`
    );
    return false;
  }

  private async getPendingStockShortages(): Promise<Array<{ productName: string; sizeLabel: string; shortBy: number }>> {
    const shortages: Array<{ productName: string; sizeLabel: string; shortBy: number }> = [];
    const items: any[] = Array.isArray(this.order?.items) ? this.order.items : [];
    for (const it of items) {
      const productId = String(it.productId || it.id || '').trim();
      if (!productId) continue;

      const pSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${productId}`));
      if (!pSnap.exists()) continue;
      const product: any = pSnap.data();

      const labels: string[] =
        Array.isArray(it.selectedSizes) && it.selectedSizes.length
          ? it.selectedSizes.map((x: any) => String(x))
          : it.selectedSize
            ? [String(it.selectedSize)]
            : [];
      if (!labels.length) continue;

      const variantId = String(it.variantId || '').trim();
      if (variantId && product.useColorVariants && Array.isArray(product.colorVariants)) {
        const v = (product.colorVariants as any[]).find((x: any) => String(x.id) === variantId);
        if (!v) continue;
        for (const lbl of labels) {
          const row = (v.sizes || []).find((s: any) => String(s.label) === String(lbl));
          const inv = Number(row?.inventory ?? 0);
          if (inv < 0) {
            shortages.push({
              productName: String(it.name || it.productName || 'Product'),
              sizeLabel: String(lbl),
              shortBy: Math.abs(inv)
            });
          }
        }
      } else if (Array.isArray(product.sizes)) {
        for (const lbl of labels) {
          const row = (product.sizes as any[]).find((s: any) => String(s.label) === String(lbl));
          const inv = Number(row?.inventory ?? 0);
          if (inv < 0) {
            shortages.push({
              productName: String(it.name || it.productName || 'Product'),
              sizeLabel: String(lbl),
              shortBy: Math.abs(inv)
            });
          }
        }
      } else {
        const inv = Number(product.totalInventory ?? 0);
        if (inv < 0) {
          shortages.push({
            productName: String(it.name || it.productName || 'Product'),
            sizeLabel: 'Stock',
            shortBy: Math.abs(inv)
          });
        }
      }
    }
    return shortages;
  }

  async updateStatusAndNotify(newStatus: string, oldStatus: string) {
    const now = Timestamp.now();
    const timelineEntry = {
      type: 'status-update',
      message: `Status changed to ${newStatus}`,
      createdAt: now
    };

    const updates: any = {
      status: newStatus,
      timeline: [...(this.order.timeline || []), timelineEntry]
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    await updateDoc(orderRef, updates);
    this.order.status = newStatus;
    this.order.timeline.push(timelineEntry);

    // Send notifications (WhatsApp message and Email)
    await this.sendStatusUpdateNotifications(newStatus, oldStatus);
  }

  async sendStatusUpdateNotifications(newStatus: string, oldStatus: string) {
    try {
      const customerName = `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer';
      const orderNumber = this.order.orderNumber || this.orderId;
      const storeName = this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store';

      // Prepare status message
      const statusMessages: { [key: string]: string } = {
        'Pending': 'Your order has been received and is pending confirmation.',
        'Accepted': 'Your order has been accepted and is being processed.',
        'Fulfilled': 'Your order has been fulfilled and is ready for dispatch.',
        'Processed': 'Your order has been processed and is being prepared for shipment.',
        'Partially Dispatched':
          'Part of your order has been dispatched. A tax invoice was issued for this shipment.',
        'Dispatched': 'Your order has been dispatched! Track your order using the details provided.',
        'Delivered': 'Your order has been delivered. Thank you for shopping with us!',
        'Partially Returned': 'A partial return has been processed for your order.',
        'Fully Returned': 'Your order has been fully returned and refund processed.'
      };

      const statusMessage = statusMessages[newStatus] || `Your order status has been updated to ${newStatus}.`;

      // Email notification only (WhatsApp removed)
      if (this.order.email) {
        const emailSubject = `Order #${orderNumber} Status Update - ${storeName}`;
        const emailBody = `Hello ${customerName},\n\nYour order #${orderNumber} status has been updated to: ${newStatus}\n\n${statusMessage}\n\nOrder Details:\n- Order Number: ${orderNumber}\n- Status: ${newStatus}\n\nThank you for shopping with ${storeName}!\n\nBest regards,\n${storeName}`;
        
        await this.sendStatusUpdateEmail(this.order.email, emailSubject, emailBody);
      }
    } catch (error) {
      console.error('Error sending status update notifications:', error);
      // Don't block status update if notifications fail
    }
  }

  async sendStatusUpdateEmail(customerEmail: string, subject: string, body: string) {
    try {
      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: customerEmail,
        subject: subject,
        body: body,
        // No PDF attachment for status updates
        pdfBase64: undefined,
        fileName: undefined
      });
    } catch (error: any) {
      console.error('Error sending status update email:', error);
      throw error;
    }
  }

  // Tracking modal functions
  /** Manufacturer: send bilty details only after order is Delivered (no status change). */
  private normalizeBiltyDispatchStatus(v: any): string {
    return String(v || '').trim() === 'not_dispatched' ? 'not_dispatched' : 'dispatched';
  }

  private normalizeBiltyReceivedStatus(v: any): string {
    return String(v || '').trim() === 'received' ? 'received' : 'not_received';
  }

  private normalizeBiltyStatus(v: any): string {
    const x = String(v || '').trim();
    if (x === 'received') return 'received';
    if (x === 'not_received') return 'not_received';
    if (x === 'pending') return 'pending';
    return 'pending';
  }

  private normalizeBiltyDispatchMode(v: any): string {
    return String(v || '').trim() === 'by_hand' ? 'by_hand' : 'courier';
  }

  private deriveBiltyStatusFromLegacy(dispatchStatus: any, receivedStatus: any): 'pending' | 'not_received' | 'received' {
    const d = this.normalizeBiltyDispatchStatus(dispatchStatus);
    const r = this.normalizeBiltyReceivedStatus(receivedStatus);
    if (d === 'not_dispatched') return 'pending';
    if (r === 'received') return 'received';
    return 'not_received';
  }

  private toLegacyBiltyStatuses(biltyStatus: any): { dispatchStatus: 'dispatched' | 'not_dispatched'; receivedStatus: 'received' | 'not_received' } {
    const s = this.normalizeBiltyStatus(biltyStatus);
    if (s === 'pending') return { dispatchStatus: 'not_dispatched', receivedStatus: 'not_received' };
    if (s === 'received') return { dispatchStatus: 'dispatched', receivedStatus: 'received' };
    return { dispatchStatus: 'dispatched', receivedStatus: 'not_received' };
  }

  getBiltyDispatchStatusLabel(v: any): string {
    const x = this.normalizeBiltyDispatchStatus(v);
    return x === 'dispatched' ? 'Dispatched' : 'Not dispatched';
  }

  getBiltyReceivedStatusLabel(v: any): string {
    const x = this.normalizeBiltyReceivedStatus(v);
    return x === 'received' ? 'Received' : 'Not received';
  }

  getBiltyStatusLabel(v: any): string {
    const s = this.normalizeBiltyStatus(v);
    if (s === 'received') return 'Received';
    if (s === 'not_received') return 'Dispatched';
    return 'Pending';
  }

  getBiltyDispatchModeLabel(v: any): string {
    const m = this.normalizeBiltyDispatchMode(v);
    return m === 'by_hand' ? 'By hand' : 'Courier';
  }

  private buildLegacyBiltyEntryFromOrder(): BiltyDispatchEntry | null {
    if (!this.order) return null;
    const hasAny = !!(
      this.order?.transporterName ||
      this.order?.transporterGstNo ||
      this.order?.lrNo ||
      this.order?.biltyUrl ||
      this.order?.biltyTrackingNumber ||
      this.order?.biltyTrackingLink ||
      this.order?.biltyInvoiceNumber ||
      this.order?.biltyDispatchStatus ||
      this.order?.biltyReceivedStatus
    );
    if (!hasAny) return null;
    return {
      transporterName: this.order?.transporterName || '',
      transporterGstNo: this.order?.transporterGstNo || '',
      lrNo: this.order?.lrNo || '',
      biltyUrl: this.order?.biltyUrl || '',
      biltyName: this.order?.biltyName || '',
      biltyTrackingNumber: (this.order as any)?.biltyTrackingNumber || '',
      biltyTrackingLink: (this.order as any)?.biltyTrackingLink || '',
      biltyInvoiceNumber: (this.order as any)?.biltyInvoiceNumber || '',
      biltyStatus: this.normalizeBiltyStatus(
        (this.order as any)?.biltyStatus ||
        this.deriveBiltyStatusFromLegacy((this.order as any)?.biltyDispatchStatus, (this.order as any)?.biltyReceivedStatus)
      ),
      biltyDispatchMode: this.normalizeBiltyDispatchMode((this.order as any)?.biltyDispatchMode),
      biltyDispatchStatus: this.normalizeBiltyDispatchStatus((this.order as any)?.biltyDispatchStatus),
      biltyReceivedStatus: this.normalizeBiltyReceivedStatus((this.order as any)?.biltyReceivedStatus),
      sentAt: (this.order as any)?.biltySentAt || null,
      createdAt: (this.order as any)?.biltySentAt || null,
      updatedAt: (this.order as any)?.biltySentAt || null
    };
  }

  get biltyDispatches(): BiltyDispatchEntry[] {
    const rows = Array.isArray((this.order as any)?.biltyDispatches)
      ? (this.order as any).biltyDispatches
      : [];
    const normalized = rows.map((x: any) => ({
      transporterName: String(x?.transporterName || '').trim(),
      transporterGstNo: String(x?.transporterGstNo || '').trim(),
      lrNo: String(x?.lrNo || '').trim(),
      biltyUrl: String(x?.biltyUrl || '').trim(),
      biltyName: String(x?.biltyName || '').trim(),
      biltyTrackingNumber: String(x?.biltyTrackingNumber || '').trim(),
      biltyTrackingLink: String(x?.biltyTrackingLink || '').trim(),
      biltyInvoiceNumber: String(x?.biltyInvoiceNumber || '').trim(),
      biltyStatus: this.normalizeBiltyStatus(
        x?.biltyStatus || this.deriveBiltyStatusFromLegacy(x?.biltyDispatchStatus, x?.biltyReceivedStatus)
      ),
      biltyDispatchMode: this.normalizeBiltyDispatchMode(x?.biltyDispatchMode),
      biltyDispatchStatus: this.normalizeBiltyDispatchStatus(x?.biltyDispatchStatus),
      biltyReceivedStatus: this.normalizeBiltyReceivedStatus(x?.biltyReceivedStatus),
      sentAt: x?.sentAt || x?.biltySentAt || x?.createdAt || null,
      createdAt: x?.createdAt || null,
      updatedAt: x?.updatedAt || null
    }));
    if (normalized.length) return normalized;
    const legacy = this.buildLegacyBiltyEntryFromOrder();
    return legacy ? [legacy] : [];
  }

  private applyBiltyEntryToTrackingData(entry: BiltyDispatchEntry | null): void {
    const e = entry || {};
    this.trackingData = {
      trackingNumber: '',
      trackingLink: '',
      transporterName: String(e.transporterName || '').trim(),
      transporterGstNo: String(e.transporterGstNo || '').trim(),
      lrNo: String(e.lrNo || '').trim(),
      biltyUrl: String(e.biltyUrl || '').trim(),
      biltyName: String(e.biltyName || '').trim(),
      biltyTrackingNumber: String(e.biltyTrackingNumber || '').trim(),
      biltyTrackingLink: String(e.biltyTrackingLink || '').trim(),
      biltyInvoiceNumber: String(e.biltyInvoiceNumber || '').trim(),
      biltyStatus: this.normalizeBiltyStatus(
        e.biltyStatus || this.deriveBiltyStatusFromLegacy(e.biltyDispatchStatus, e.biltyReceivedStatus)
      ),
      biltyDispatchMode: this.normalizeBiltyDispatchMode(e.biltyDispatchMode),
      biltyDispatchStatus: this.normalizeBiltyDispatchStatus(e.biltyDispatchStatus),
      biltyReceivedStatus: this.normalizeBiltyReceivedStatus(e.biltyReceivedStatus)
    };
  }

  get canManageBiltyForCurrentStatus(): boolean {
    if (!this.isManufacturerStore || !this.order) return false;
    const st = String(this.order.status || '').trim();
    return st === 'Delivered' || st === 'Partially Dispatched';
  }

  openBiltyOnlyModal(editIndex: number = -1): void {
    if (!this.isManufacturerStore) return;
    if (!this.canManageBiltyForCurrentStatus) {
      alert('Bilty can be sent only when order is Partially Dispatched or Delivered.');
      return;
    }
    this.dispatchModalMode = 'bilty-only';
    const entries = this.biltyDispatches;
    this.selectedBiltyDispatchIdx =
      editIndex >= 0 && editIndex < entries.length
        ? editIndex
        : -1;
    this.applyBiltyEntryToTrackingData(
      this.selectedBiltyDispatchIdx >= 0 ? entries[this.selectedBiltyDispatchIdx] : null
    );
    this.biltyUploadError = '';
    this.showTrackingModal = true;
  }

  onBiltyEntrySelectionChange(v: any): void {
    const idx = Number(v);
    if (!Number.isFinite(idx) || idx < 0) {
      this.selectedBiltyDispatchIdx = -1;
      this.applyBiltyEntryToTrackingData(null);
      return;
    }
    const entries = this.biltyDispatches;
    if (idx >= entries.length) {
      this.selectedBiltyDispatchIdx = -1;
      this.applyBiltyEntryToTrackingData(null);
      return;
    }
    this.selectedBiltyDispatchIdx = idx;
    this.applyBiltyEntryToTrackingData(entries[idx]);
  }

  closeTrackingModal() {
    this.showTrackingModal = false;
    this.dispatchModalMode = 'simple';
    this.trackingData = {
      trackingNumber: '',
      trackingLink: '',
      transporterName: '',
      transporterGstNo: '',
      lrNo: '',
      biltyUrl: '',
      biltyName: '',
      biltyTrackingNumber: '',
      biltyTrackingLink: '',
      biltyInvoiceNumber: '',
      biltyStatus: '',
      biltyDispatchMode: '',
      biltyDispatchStatus: '',
      biltyReceivedStatus: ''
    };
    this.selectedBiltyDispatchIdx = -1;
    this.biltyUploadError = '';
  }

  get biltyInvoiceOptions(): Array<{ value: string; label: string }> {
    const opts: Array<{ value: string; label: string }> = [];
    if (Array.isArray(this.order?.dispatches) && this.order.dispatches.length > 0) {
      for (const d of this.order.dispatches) {
        const inv = String(d?.invoiceNumber || '').trim();
        if (!inv) continue;
        opts.push({
          value: inv,
          label: inv
        });
      }
    }
    const dedup = new Set<string>();
    return opts.filter((x) => {
      if (!x.value || dedup.has(x.value)) return false;
      dedup.add(x.value);
      return true;
    });
  }

  get biltyAttachments(): Array<{ name: string; url: string; type: string }> {
    const items = Array.isArray(this.order?.attachments) ? this.order.attachments : [];
    return items
      .filter((a: any) => String(a?.type || '').toLowerCase() === 'pdf' || /bilty|lr|eway/i.test(String(a?.name || '')))
      .map((a: any) => ({
        name: String(a?.name || 'Document'),
        url: String(a?.url || ''),
        type: String(a?.type || '').toLowerCase()
      }))
      .filter((a: { name: string; url: string; type: string }) => !!a.url);
  }

  onBiltySelection(url: string) {
    const found = this.biltyAttachments.find((a: { name: string; url: string; type: string }) => a.url === url);
    this.trackingData.biltyUrl = url || '';
    this.trackingData.biltyName = found?.name || '';
  }

  triggerBiltyFileUpload(): void {
    this.biltyUploadError = '';
    const el = document.getElementById('biltyFileInput') as HTMLInputElement | null;
    if (!el) return;
    el.value = '';
    el.click();
  }

  async onBiltyFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file || !this.storeId || !this.orderId) return;

    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf';
    if (!isImage && !isPdf) {
      this.biltyUploadError = 'Only image/PDF allowed for bilty.';
      return;
    }

    this.uploadingBiltyFile = true;
    this.biltyUploadError = '';
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `stores/${this.storeId}/orders/${this.orderId}/attachments/bilty_${Date.now()}_${safeName}`;
      const storageRef = ref(this.storage, path);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      const type = isPdf ? 'pdf' : 'image';
      const attachment = {
        name: file.name,
        url,
        type,
        uploadedAt: Timestamp.now()
      };
      const attachments = [...(this.order.attachments || []), attachment];
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, { attachments } as any);
      this.order.attachments = attachments;
      this.trackingData.biltyUrl = url;
      this.trackingData.biltyName = file.name;
    } catch (e: any) {
      console.error('Bilty upload failed', e);
      this.biltyUploadError = e?.message || 'Failed to upload bilty file.';
    } finally {
      this.uploadingBiltyFile = false;
      input.value = '';
    }
  }

  get canSaveDispatchDetails(): boolean {
    if (this.dispatchModalMode !== 'simple') return false;
    return !!(this.trackingData.trackingNumber || this.trackingData.trackingLink);
  }

  get canSaveBiltyOnlyDetails(): boolean {
    if (this.dispatchModalMode !== 'bilty-only') return false;
    return !!(
      this.trackingData.transporterName?.trim() ||
      this.trackingData.transporterGstNo?.trim() ||
      this.trackingData.lrNo?.trim() ||
      this.trackingData.biltyUrl?.trim() ||
      this.trackingData.biltyTrackingNumber?.trim() ||
      this.trackingData.biltyTrackingLink?.trim() ||
      this.trackingData.biltyInvoiceNumber?.trim() ||
      this.trackingData.biltyStatus?.trim() ||
      this.trackingData.biltyDispatchMode?.trim() ||
      this.trackingData.biltyDispatchStatus?.trim() ||
      this.trackingData.biltyReceivedStatus?.trim()
    );
  }

  async saveTrackingDetails() {
    if (this.dispatchModalMode !== 'simple') return;
    if (!this.trackingData.trackingNumber && !this.trackingData.trackingLink) {
      alert('Please enter either tracking number or tracking link.');
      return;
    }

    if (!this.canDispatchByAdvanceRule(true)) {
      return;
    }

    this.savingTracking = true;
    try {
      const now = Timestamp.now();
      const timelineEntry = {
        type: 'status-update',
        message: 'Status changed to Dispatched with tracking details',
        createdAt: now
      };

      const updates: any = {
        status: 'Dispatched',
        trackingNumber: this.trackingData.trackingNumber || '',
        trackingLink: this.trackingData.trackingLink || '',
        dispatchedAt: now,
        gstReportEligible: true,
        taxInvoiceIssuedAt: now,
        timeline: [...(this.order.timeline || []), timelineEntry]
      };

      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, updates);

      this.order.status = 'Dispatched';
      this.order.trackingNumber = this.trackingData.trackingNumber || '';
      this.order.trackingLink = this.trackingData.trackingLink || '';
      (this.order as any).dispatchedAt = now;
      (this.order as any).gstReportEligible = true;
      (this.order as any).taxInvoiceIssuedAt = now;
      this.order.timeline.push(timelineEntry);

      await this.sendTrackingEmail();

      if (
        this.isManufacturerStore &&
        String(this.order.channel || '').toLowerCase() === 'pos' &&
        !(Array.isArray(this.order.dispatches) && this.order.dispatches.length > 0)
      ) {
        try {
          await this.printInvoice();
        } catch (e) {
          console.error('Tax invoice after dispatch:', e);
        }
      }

      this.closeTrackingModal();
      alert('✅ Order dispatched. Tax invoice downloaded; GST reporting includes this sale from now.');
    } catch (error) {
      console.error('Error saving tracking details:', error);
      alert('Failed to save tracking details. Please try again.');
    } finally {
      this.savingTracking = false;
    }
  }

  /** Save transport + bilty document + bilty tracking — does not change order status (Delivered stays). */
  async saveBiltyOnlyDetails(): Promise<void> {
    if (this.dispatchModalMode !== 'bilty-only' || !this.order) return;
    if (!this.canManageBiltyForCurrentStatus) {
      alert('Bilty can only be saved while order is Partially Dispatched or Delivered.');
      return;
    }
    if (!this.canSaveBiltyOnlyDetails) {
      alert('Please add at least one transport or bilty detail.');
      return;
    }

    this.savingTracking = true;
    try {
      const now = Timestamp.now();
      const biltyInvoiceNumber = String(this.trackingData.biltyInvoiceNumber || '').trim();
      const biltyStatus = this.normalizeBiltyStatus(
        this.trackingData.biltyStatus ||
        this.deriveBiltyStatusFromLegacy(this.trackingData.biltyDispatchStatus, this.trackingData.biltyReceivedStatus)
      );
      const biltyDispatchMode = this.normalizeBiltyDispatchMode(this.trackingData.biltyDispatchMode);
      const legacyStatus = this.toLegacyBiltyStatuses(biltyStatus);
      const biltyDispatchStatus = legacyStatus.dispatchStatus;
      const biltyReceivedStatus = legacyStatus.receivedStatus;
      const existingRows = this.biltyDispatches;
      const isEdit = this.selectedBiltyDispatchIdx >= 0 && this.selectedBiltyDispatchIdx < existingRows.length;
      if (!isEdit && biltyInvoiceNumber) {
        const duplicateInvoice = existingRows.some(
          (row) => String(row?.biltyInvoiceNumber || '').trim() === biltyInvoiceNumber
        );
        if (duplicateInvoice) {
          alert('This tax invoice already has a bilty entry. Please edit existing bilty instead.');
          return;
        }
      }
      const previous = isEdit ? existingRows[this.selectedBiltyDispatchIdx] : null;
      const nextEntry: BiltyDispatchEntry = {
        transporterName: this.trackingData.transporterName || '',
        transporterGstNo: this.trackingData.transporterGstNo || '',
        lrNo: this.trackingData.lrNo || '',
        biltyUrl: this.trackingData.biltyUrl || '',
        biltyName: this.trackingData.biltyName || '',
        biltyTrackingNumber: this.trackingData.biltyTrackingNumber || '',
        biltyTrackingLink: this.trackingData.biltyTrackingLink || '',
        biltyInvoiceNumber,
        biltyStatus,
        biltyDispatchMode,
        biltyDispatchStatus: this.normalizeBiltyDispatchStatus(biltyDispatchStatus),
        biltyReceivedStatus: this.normalizeBiltyReceivedStatus(biltyReceivedStatus),
        sentAt: now,
        createdAt: previous?.createdAt || now,
        updatedAt: now
      };
      const nextRows = [...existingRows];
      if (isEdit) nextRows[this.selectedBiltyDispatchIdx] = nextEntry;
      else nextRows.push(nextEntry);
      const latest = nextRows[nextRows.length - 1] || nextEntry;
      const timelineEntry = {
        type: 'bilty-update',
        message:
          `${isEdit ? 'Bilty entry updated' : 'Bilty entry added'}` +
          `${biltyInvoiceNumber ? ` for ${biltyInvoiceNumber}` : ''}` +
          ` · mode: ${this.getBiltyDispatchModeLabel(biltyDispatchMode)}` +
          ` · status: ${this.getBiltyStatusLabel(biltyStatus)}`,
        createdAt: now
      };

      const updates: any = {
        transporterName: latest.transporterName || '',
        transporterGstNo: latest.transporterGstNo || '',
        lrNo: latest.lrNo || '',
        agentName: '',
        biltyUrl: latest.biltyUrl || '',
        biltyName: latest.biltyName || '',
        biltyTrackingNumber: latest.biltyTrackingNumber || '',
        biltyTrackingLink: latest.biltyTrackingLink || '',
        biltyInvoiceNumber: latest.biltyInvoiceNumber || '',
        biltyStatus: latest.biltyStatus || '',
        biltyDispatchMode: latest.biltyDispatchMode || '',
        biltyDispatchStatus: latest.biltyDispatchStatus || '',
        biltyReceivedStatus: latest.biltyReceivedStatus || '',
        biltyDispatches: nextRows,
        biltySentAt: now,
        timeline: [...(this.order.timeline || []), timelineEntry]
      };

      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, updates);

      this.order.transporterName = updates.transporterName;
      this.order.transporterGstNo = updates.transporterGstNo;
      this.order.lrNo = updates.lrNo;
      this.order.agentName = '';
      this.order.biltyUrl = updates.biltyUrl;
      this.order.biltyName = updates.biltyName;
      (this.order as any).biltyTrackingNumber = updates.biltyTrackingNumber;
      (this.order as any).biltyTrackingLink = updates.biltyTrackingLink;
      (this.order as any).biltyInvoiceNumber = updates.biltyInvoiceNumber;
      (this.order as any).biltyStatus = updates.biltyStatus;
      (this.order as any).biltyDispatchMode = updates.biltyDispatchMode;
      (this.order as any).biltyDispatchStatus = updates.biltyDispatchStatus;
      (this.order as any).biltyReceivedStatus = updates.biltyReceivedStatus;
      (this.order as any).biltyDispatches = nextRows;
      (this.order as any).biltySentAt = now;
      this.order.timeline.push(timelineEntry);

      await this.sendBiltyEmail();

      this.closeTrackingModal();
      alert('✅ Bilty details saved. Customer has been emailed.');
    } catch (error) {
      console.error('Error saving bilty details:', error);
      alert('Failed to save bilty details. Please try again.');
    } finally {
      this.savingTracking = false;
    }
  }

  /** Email for courier dispatch only (tracking number / link). Bilty uses sendBiltyEmail(). */
  async sendTrackingEmail() {
    try {
      const customerName = `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer';
      const orderNumber = this.order.orderNumber || this.orderId;
      const storeName = this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store';
      const trackingNumber = this.trackingData.trackingNumber || this.order?.trackingNumber || '';
      const trackingLink = this.trackingData.trackingLink || this.order?.trackingLink || '';

      let trackingInfo = '';
      if (trackingNumber && trackingLink) {
        trackingInfo = `Tracking Number: ${trackingNumber}\nTracking Link: ${trackingLink}`;
      } else if (trackingNumber) {
        trackingInfo = `Tracking Number: ${trackingNumber}`;
      } else if (trackingLink) {
        trackingInfo = `Tracking Link: ${trackingLink}`;
      }

      const emailSubject = `Track Your Order #${orderNumber} - ${storeName}`;
      const emailBody =
        `Hello ${customerName},\n\nGreat news! Your order #${orderNumber} has been dispatched.\n\nCourier tracking:\n${trackingInfo || '-'}\n\n` +
        `Order Details:\n- Order Number: ${orderNumber}\n- Status: Dispatched\n\nThank you for shopping with ${storeName}!\n\nBest regards,\n${storeName}`;

      if (this.order.email) {
        await this.sendStatusUpdateEmail(this.order.email, emailSubject, emailBody);
      }
    } catch (error) {
      console.error('Error sending tracking email:', error);
    }
  }

  /** Shipping address on the order — bilty email ties consignment to this address (not agent). */
  private getBiltyShippingAddressBlock(): string {
    const o = this.order;
    if (!o) return '';
    const line1 = String(o.address || '').trim();
    const cityState = [o.city, o.state].filter(Boolean).join(', ');
    const pin = o.pin != null && String(o.pin).trim() !== '' ? ` – ${o.pin}` : '';
    const line2 = (cityState || pin) ? `${cityState}${pin}`.trim() : '';
    const phone = o.phone != null && String(o.phone).trim() !== '' ? `Phone: ${o.phone}` : '';
    const lines = [line1, line2, phone].filter(Boolean);
    if (!lines.length) return '';
    return `Shipping address (bilty consignment):\n${lines.join('\n')}`;
  }

  async sendBiltyEmail(): Promise<void> {
    try {
      const customerName = `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || this.order.customerName || 'Customer';
      const orderNumber = this.order.orderNumber || this.orderId;
      const storeName = this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store';
      const transporterName = this.trackingData.transporterName || this.order?.transporterName || '';
      const transporterGstNo = this.trackingData.transporterGstNo || this.order?.transporterGstNo || '';
      const lrNo = this.trackingData.lrNo || this.order?.lrNo || '';
      const biltyUrl = this.trackingData.biltyUrl || this.order?.biltyUrl || '';
      const biltyName = this.trackingData.biltyName || this.order?.biltyName || 'Bilty document';
      const biltyTrackingNumber = this.trackingData.biltyTrackingNumber || (this.order as any)?.biltyTrackingNumber || '';
      const biltyTrackingLink = this.trackingData.biltyTrackingLink || (this.order as any)?.biltyTrackingLink || '';
      const biltyInvoiceNumber = this.trackingData.biltyInvoiceNumber || (this.order as any)?.biltyInvoiceNumber || '';
      const biltyStatus = this.getBiltyStatusLabel(
        this.trackingData.biltyStatus ||
        (this.order as any)?.biltyStatus ||
        this.deriveBiltyStatusFromLegacy((this.order as any)?.biltyDispatchStatus, (this.order as any)?.biltyReceivedStatus)
      );
      const biltyDispatchMode = this.getBiltyDispatchModeLabel(
        this.trackingData.biltyDispatchMode || (this.order as any)?.biltyDispatchMode || ''
      );

      const shippingBlock = this.getBiltyShippingAddressBlock();

      const lines = [
        transporterName ? `Courier / transport: ${transporterName}` : '',
        transporterGstNo ? `Transport GST: ${transporterGstNo}` : '',
        lrNo ? `LR / Bilty no.: ${lrNo}` : '',
        biltyInvoiceNumber ? `Tax invoice: ${biltyInvoiceNumber}` : '',
        biltyDispatchMode ? `Dispatch mode: ${biltyDispatchMode}` : '',
        biltyStatus ? `Bilty status: ${biltyStatus}` : '',
        biltyUrl ? `Bilty file: ${biltyName} — ${biltyUrl}` : '',
        biltyTrackingNumber ? `Bilty tracking no.: ${biltyTrackingNumber}` : '',
        biltyTrackingLink ? `Bilty tracking link: ${biltyTrackingLink}` : ''
      ].filter(Boolean);

      const emailSubject = `Bilty / transport details — Order #${orderNumber} - ${storeName}`;
      const emailBody =
        `Hello ${customerName},\n\n` +
        `Your order #${orderNumber} bilty and transport details (Delivered). This consignment is for the shipping address on your order:\n\n` +
        (shippingBlock ? `${shippingBlock}\n\n` : '') +
        `Transport & bilty:\n${lines.join('\n') || '(details on file)'}\n\n` +
        `Order status: Delivered\n\nThank you,\n${storeName}`;

      if (this.order.email) {
        await this.sendStatusUpdateEmail(this.order.email, emailSubject, emailBody);
      }
    } catch (error) {
      console.error('Error sending bilty email:', error);
    }
  }

  async updatePaymentStatus(newPaymentStatus: string) {
    const now = Timestamp.now();
    const timelineEntry = {
      type: 'payment-status-update',
      message: `Payment status changed to ${newPaymentStatus}`,
      createdAt: now
    };

    const updates = {
      paymentStatus: newPaymentStatus,
      timeline: [...(this.order.timeline || []), timelineEntry]
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    await updateDoc(orderRef, updates);
    this.order.paymentStatus = newPaymentStatus;
    this.order.timeline.push(timelineEntry);
  }

  prepareTcsFormFromOrder(): void {
    const rec: any = this.order?.tcsRecord || {};
    const base = this.getTcsBaseAmountExcludingGst();
    const savedAmount = this.orderTcsRecordService.normalizeAmount(rec?.amount);
    const derivedRate = base > 0 ? this.money((savedAmount / base) * 100) : 0;
    this.tcsForm = {
      buyerTcsDeducted: this.orderTcsRecordService.normalizeTcsFlag(rec?.buyerTcsDeducted),
      ratePercent: this.orderTcsRecordService.normalizeAmount(rec?.ratePercent ?? derivedRate),
      amount: savedAmount,
      note: String(rec?.note || '')
    };
  }

  getTcsBaseAmountExcludingGst(): number {
    return this.money(Math.max(0, Number(this.getInvoiceSubtotal() || this.order?.subtotal || 0)));
  }

  getTcsComputedAmount(): number {
    if (!this.orderTcsRecordService.normalizeTcsFlag(this.tcsForm.buyerTcsDeducted)) return 0;
    const base = this.getTcsBaseAmountExcludingGst();
    const rate = this.orderTcsRecordService.normalizeAmount(this.tcsForm.ratePercent);
    return this.money((base * rate) / 100);
  }

  async saveTcsRecord(): Promise<void> {
    if (!this.storeId || !this.orderId || !this.order) return;
    const buyerTcsDeducted = this.orderTcsRecordService.normalizeTcsFlag(this.tcsForm.buyerTcsDeducted);
    const ratePercent = buyerTcsDeducted ? this.orderTcsRecordService.normalizeAmount(this.tcsForm.ratePercent) : 0;
    const baseAmountExcludingGst = this.getTcsBaseAmountExcludingGst();
    const amount = buyerTcsDeducted ? this.getTcsComputedAmount() : 0;
    const note = String(this.tcsForm.note || '').trim();

    if (buyerTcsDeducted && (ratePercent <= 0 || ratePercent > 100)) {
      alert('Please enter valid TCS % (0-100).');
      return;
    }

    const now = Timestamp.now();
    const timelineEntry = {
      type: 'tcs-update',
      message: buyerTcsDeducted
        ? `TCS recorded: ${ratePercent.toFixed(2)}% on ₹${baseAmountExcludingGst.toFixed(2)} (excl GST) = ₹${amount.toFixed(2)}`
        : 'Marked as no TCS cut by buyer',
      createdAt: now
    };
    const patch = this.orderTcsRecordService.buildOrderTcsPatch(
      buyerTcsDeducted,
      'manual',
      now,
      '',
      amount,
      note,
      ratePercent,
      baseAmountExcludingGst
    );
    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    const updates: any = {
      ...patch,
      timeline: [...(this.order.timeline || []), timelineEntry],
      updatedAt: now
    };
    await updateDoc(orderRef, updates);
    this.order.tcsRecord = updates.tcsRecord;
    this.order.timeline = updates.timeline;
    alert('✅ TCS record saved.');
  }

  private async mirrorOrderPaymentStateToDraft(
    timelineEntry?: { type: string; message: string; createdAt: any }
  ): Promise<void> {
    const sourceDraftId = String(this.order?.sourceDraftId || '').trim();
    if (!sourceDraftId || !this.storeId) return;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${sourceDraftId}`);
      const draftSnap = await getDoc(draftRef);
      if (!draftSnap.exists()) return;
      const draftData: any = draftSnap.data() || {};
      const nextTimeline = timelineEntry
        ? [...(Array.isArray(draftData.timeline) ? draftData.timeline : []), timelineEntry]
        : (Array.isArray(draftData.timeline) ? draftData.timeline : []);
      await updateDoc(draftRef, {
        payments: Array.isArray(this.order?.payments) ? this.order.payments : [],
        pendingPayments: Array.isArray(this.order?.pendingPayments) ? this.order.pendingPayments : [],
        paidAmount: this.money(this.order?.paidAmount || 0),
        balance: this.money(this.order?.balance || 0),
        paymentStatus: String(this.order?.paymentStatus || 'pending'),
        timeline: nextTimeline,
        updatedAt: Timestamp.now()
      } as any);
    } catch (e) {
      console.warn('mirrorOrderPaymentStateToDraft failed', e);
    }
  }

  async submitPaymentEntry() {
    const pending = this.getAmountDueForPayment();
    const { amount, mode, transactionId } = this.newPayment;

    if (!amount || !mode) return alert('Please fill amount and mode');
    if (amount > pending)
      return alert(`Amount exceeds remaining balance (₹${pending.toFixed(2)})`);

    const entry = {
      id: `PAYREQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      amount: this.money(Number(amount)),
      mode,
      transactionId: transactionId || '',
      createdAt: Timestamp.now(),
      status: 'pending',
      requestedByUserId: this.currentUserId || '',
      requestedByRole: this.currentUserRole || ''
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    if (!this.isManufacturerStore) {
      // Non-manufacturer flow: direct payment posting
      const directEntry = {
        amount: entry.amount,
        mode: entry.mode,
        transactionId: entry.transactionId,
        createdAt: Timestamp.now()
      };
      this.order.payments = [...(this.order.payments || []), directEntry];
      const allPayments = this.mergeCreditNotePayment(this.order.payments);
      const newPaidAmount = this.money(allPayments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0));
      const payableTotal = this.getPayableTotalForAdvanceCheck();
      const newRemainingBalance = this.money(payableTotal - newPaidAmount);
      const updates: any = {
        payments: this.order.payments,
        paidAmount: newPaidAmount,
        balance: newRemainingBalance
      };
      if (newRemainingBalance <= 0.01) {
        updates.paymentStatus = 'complete';
        this.order.paymentStatus = 'complete';
      }
      await updateDoc(orderRef, updates);
      this.order.paidAmount = newPaidAmount;
      this.order.balance = newRemainingBalance;
      await this.mirrorOrderPaymentStateToDraft({
        type: 'payment-approval',
        message: `Payment added from order: ₹${directEntry.amount} via ${directEntry.mode || ''}`,
        createdAt: Timestamp.now()
      });
      alert(newRemainingBalance <= 0.01 ? '✅ Payment added. Order is now fully paid!' : '✅ Payment added');
      this.newPayment = { amount: 0, mode: '', transactionId: '' };
      return;
    }

    this.order.pendingPayments = [...(this.order.pendingPayments || []), entry];
    const timelineEntry = {
      type: 'payment-request',
      message: `Payment request submitted: ₹${entry.amount} via ${entry.mode}`,
      createdAt: Timestamp.now()
    };
    await updateDoc(orderRef, {
      pendingPayments: this.order.pendingPayments,
      timeline: [...(this.order.timeline || []), timelineEntry]
    });
    this.order.timeline = [...(this.order.timeline || []), timelineEntry];
    await this.mirrorOrderPaymentStateToDraft(timelineEntry);
    alert('✅ Payment request submitted for approval.');
    this.newPayment = { amount: 0, mode: '', transactionId: '' };
  }

  async approvePaymentRequest(request: any) {
    if (!this.canApprovePaymentRequests) return;
    if (!request || request.status !== 'pending') return;
    const amount = this.money(Number(request.amount || 0));
    if (amount <= 0) return;

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    const approvedPayment = {
      amount,
      mode: request.mode || '',
      transactionId: request.transactionId || '',
      createdAt: Timestamp.now(),
      approvedFromPendingId: String(request.id || ''),
      approvedByUserId: this.currentUserId || '',
      approvedByRole: this.currentUserRole || ''
    };

    // Add to actual payments now (only on approval)
    const existingPayments = Array.isArray(this.order.payments) ? this.order.payments : [];
    const alreadyPosted = existingPayments.some(
      (p: any) => String(p?.approvedFromPendingId || '').trim() === String(request.id || '').trim()
    );
    this.order.payments = alreadyPosted ? existingPayments : [...existingPayments, approvedPayment];

    // Mark request as approved (keep for audit)
    this.order.pendingPayments = (this.order.pendingPayments || []).map((r: any) =>
      r.id === request.id
        ? {
            ...r,
            status: 'approved',
            approvedAt: Timestamp.now(),
            approvedByUserId: this.currentUserId || '',
            approvedByRole: this.currentUserRole || ''
          }
        : r
    );

    const allPayments = this.mergeCreditNotePayment(this.order.payments);
    const newPaidAmount = this.money(allPayments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0));
    const payableTotal = this.getPayableTotalForAdvanceCheck();
    const newRemainingBalance = this.money(payableTotal - newPaidAmount);

    const updates: any = {
      payments: this.order.payments,
      pendingPayments: this.order.pendingPayments,
      paidAmount: newPaidAmount,
      balance: newRemainingBalance,
      timeline: [
        ...(this.order.timeline || []),
        {
          type: 'payment-approval',
          message: `Payment approved: ₹${amount} via ${request.mode || ''}`,
          createdAt: Timestamp.now()
        }
      ]
    };
    if (newRemainingBalance <= 0.01) {
      updates.paymentStatus = 'complete';
      this.order.paymentStatus = 'complete';
    }

    this.order.paidAmount = newPaidAmount;
    this.order.balance = newRemainingBalance;
    await updateDoc(orderRef, updates);
    this.order.timeline = updates.timeline;

    await this.mirrorOrderPaymentStateToDraft({
      type: 'payment-approval',
      message: `Payment approved from order: ₹${amount} via ${request.mode || ''}`,
      createdAt: Timestamp.now()
    });
    alert('✅ Payment approved and added to payment history.');
  }

  async rejectPaymentRequest(request: any) {
    if (!this.canApprovePaymentRequests) return;
    if (!request || request.status !== 'pending') return;
    this.order.pendingPayments = (this.order.pendingPayments || []).map((r: any) =>
      r.id === request.id
        ? {
            ...r,
            status: 'rejected',
            rejectedAt: Timestamp.now(),
            rejectedByUserId: this.currentUserId || '',
            rejectedByRole: this.currentUserRole || ''
          }
        : r
    );
    const timeline = [
      ...(this.order.timeline || []),
      {
        type: 'payment-rejection',
        message: `Payment request rejected: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
        createdAt: Timestamp.now()
      }
    ];
    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    await updateDoc(orderRef, { pendingPayments: this.order.pendingPayments, timeline });
    this.order.timeline = timeline;
    await this.mirrorOrderPaymentStateToDraft({
      type: 'payment-rejection',
      message: `Payment request rejected from order: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
      createdAt: Timestamp.now()
    });
    alert('Payment request rejected.');
  }

  // ================= Item Editing Logic (UPDATED) =================
  async saveEditedItems() {
    // 1. Recalculate all totals based on the new quantities
    // This call uses the SYNCHRONIZED logic now.
    this.recalculateAndSetTotals(); 

    // The new totals are now in this.tot. We get the values from the getters.
    const newItems = this.order.items.map((item: any) => ({
        ...item,
        // Gross line total (Unit Price * Qty)
        total: this.money(item.unitPrice * item.quantity) 
    }));
    
    // Get new calculated values from the synchronized this.tot
    const newSubtotal = this.getSubtotal(); // Net Subtotal
    const newTaxTotal = this.getTax();
    const newShipping = this.shipping;
    const newGrandTotal = this.getTotal();

    const timelineEntry = {
      type: 'edit-items',
      message: 'Order items updated and totals recalculated.',
      createdAt: Timestamp.now()
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    
    // 2. Update database fields with the new item data AND new totals
    await updateDoc(orderRef, {
      items: newItems,
      
      // CRITICAL UPDATE: Save the new calculated totals
      subtotal: newSubtotal, // Net (Tax Exclusive) Subtotal
      shipping: newShipping,
      tax: {
          cgst: this.taxCGST,
          sgst: this.taxSGST,
          igst: this.taxIGST,
          total: newTaxTotal,
      },
      total: newGrandTotal, // Final Grand Total
      
      timeline: [...(this.order.timeline || []), timelineEntry]
    });

    // 3. Update local model
    this.order.items = newItems;
    this.order.subtotal = newSubtotal;
    this.order.shipping = newShipping;
    this.order.total = newGrandTotal;
    
    this.order.timeline.push(timelineEntry);
    this.isEditingItems = false;
    alert('✅ Items and Totals updated.');
  }

  increaseQty(item: any) {
    item.quantity++;
    if (!this.isEditingItems) this.saveEditedItems(); // Trigger save if not in edit mode
  }

  decreaseQty(item: any) {
    if (item.quantity > 1) {
      item.quantity--;
      if (!this.isEditingItems) this.saveEditedItems(); // Trigger save if not in edit mode
    }
  }

  isStatusSelectable(status: string): boolean {
    const current = this.order.status;
    const currentIndex = this.statuses.indexOf(current);
    const targetIndex = this.statuses.indexOf(status);

    if (status === 'Partially Dispatched') {
      return false;
    }

    const isReturnStatus = status === 'Partially Returned' || status === 'Fully Returned';
    if (isReturnStatus) {
      return current === 'Delivered' || current === 'Partially Returned' || current === 'Fully Returned';
    }

    if (current === 'Partially Dispatched') {
      if (status === 'Dispatched') {
        return this.remainingDispatchUnits() === 0;
      }
      if (targetIndex === currentIndex) return true;
      if (targetIndex === currentIndex - 1 && status === 'Processed') return true;
      return false;
    }

    // Block Processed → Dispatched only when there is a real backorder with remaining qty
    if (
      status === 'Dispatched' &&
      current === 'Processed' &&
      this.order?.stockPending &&
      this.remainingDispatchUnits() > 0
    ) {
      return false;
    }

    // Allow jumping OVER 'Partially Dispatched' for normal (full-stock) orders:
    // Processed (idx 3) → Dispatched (idx 5) is allowed when stockPending = false
    const partialDispIdx = this.statuses.indexOf('Partially Dispatched');
    if (
      !this.order?.stockPending &&
      targetIndex === partialDispIdx + 1 &&
      currentIndex < partialDispIdx
    ) {
      return true;
    }

    return (
      targetIndex === currentIndex ||
      targetIndex === currentIndex + 1 ||
      targetIndex === currentIndex - 1
    );
  }

  amountInWords(n: number): string {
    // Placeholder implementation
    return 'INR ' + this.money(n).toLocaleString('en-IN') + ' Only';
  }

  getReturnReasonLabel(reason: string): string {
    const reasonMap: { [key: string]: string } = {
      'defective': 'Defective',
      'wrong-item': 'Wrong Item',
      'damaged': 'Damaged',
      'not-as-described': 'Not As Described',
      'size-issue': 'Size Issue',
      'color-issue': 'Color Issue',
      'quality-issue': 'Quality Issue',
      'customer-request': 'Customer Request',
      'other': 'Other'
    };
    return reasonMap[reason] || reason;
  }

  getInvoiceItems(): OrderItem[] {
    if (Array.isArray(this.order?.invoiceItemsSnapshot) && this.order.invoiceItemsSnapshot.length > 0) {
      return this.order.invoiceItemsSnapshot;
    }

    const map = new Map<string, OrderItem>();

    if (Array.isArray(this.order?.items)) {
      this.order.items.forEach((item: any, idx: number) => {
        const key = `${item.productId || item.id || 'item'}__${String(item.variantId || item.selectedOptionId || '')}__${idx}`;
        const cloned: OrderItem = {
          ...item,
          quantity: Number(item.quantity || 0),
          unitPrice: Number(item.unitPrice || item.price || 0),
          total: this.money(Number(item.unitPrice || item.price || 0) * Number(item.quantity || 0))
        };
        map.set(key, cloned);
      });
    }

    if (Array.isArray(this.order?.returnHistory)) {
      for (const entry of this.order.returnHistory) {
        for (const returned of entry.returnItems || []) {
          const key = returned.orderItemId || returned.id || returned.productId || returned.productName;
          const existing = map.get(key);
          if (existing) {
            existing.quantity = Number(existing.quantity || 0) + Number(returned.quantity || 0);
            existing.total = this.money(existing.unitPrice * existing.quantity);
          } else {
            map.set(key, {
              id: key,
              name: returned.productName,
              photos: returned.photos || [],
              quantity: Number(returned.quantity || 0),
              unitPrice: Number(returned.unitPrice || 0),
              total: this.money(Number(returned.unitPrice || 0) * Number(returned.quantity || 0)),
              isSet: false,
              selectedSize: returned.selectedSize || null,
              selectedSetSizes: returned.selectedSetSizes || []
            });
          }
        }
      }
    }

    return Array.from(map.values());
  }

  private getInvoiceTotalsSnapshot(): {
    subtotal: number;
    shipping: number;
    discount: number;
    tax: { cgst: number; sgst: number; igst: number; total: number };
    total: number;
    payments: any[];
  } {
    const sanitizeMoney = (value: any) => this.money(value || 0);
    const sanitizeTax = (tax: any) => ({
      cgst: sanitizeMoney(tax?.cgst),
      sgst: sanitizeMoney(tax?.sgst),
      igst: sanitizeMoney(tax?.igst),
      total: sanitizeMoney(tax?.total)
    });

    if (this.order?.invoiceTotalsSnapshot) {
      const snapshot = this.order.invoiceTotalsSnapshot;
      const orderPayments = Array.isArray(this.order?.payments) ? this.order.payments : [];
      const snapshotPayments = Array.isArray(snapshot?.payments) ? snapshot.payments : [];
      const paymentsSource = orderPayments.length > 0 ? orderPayments : snapshotPayments;
      return {
        subtotal: sanitizeMoney(snapshot.subtotal ?? this.order.subtotal),
        shipping: sanitizeMoney(snapshot.shipping ?? this.order.shipping),
        discount: sanitizeMoney(snapshot.discount ?? this.order.discount),
        tax: sanitizeTax(snapshot.tax ?? this.order.tax),
        total: sanitizeMoney(snapshot.total ?? this.order.total),
        payments: this.getUniquePostedPayments(this.mergeCreditNotePayment(paymentsSource))
      };
    }

    const returnSummary = (this.order?.returnHistory || []).reduce(
      (acc: any, entry: any) => {
        acc.subtotal += Number(entry.returnSubtotal || 0);
        acc.tax.cgst += Number(entry.returnTax?.cgst || 0);
        acc.tax.sgst += Number(entry.returnTax?.sgst || 0);
        acc.tax.igst += Number(entry.returnTax?.igst || 0);
        acc.tax.total += Number(entry.returnTax?.total || 0);
        acc.total += Number(entry.returnTotal || 0);
        return acc;
      },
      { subtotal: 0, tax: { cgst: 0, sgst: 0, igst: 0, total: 0 }, total: 0 }
    );

    return {
      subtotal: this.money((Number(this.order?.subtotal || 0)) + returnSummary.subtotal),
      shipping: this.shipping,
      discount: this.discount,
      tax: {
        cgst: this.money(this.taxCGST + returnSummary.tax.cgst),
        sgst: this.money(this.taxSGST + returnSummary.tax.sgst),
        igst: this.money(this.taxIGST + returnSummary.tax.igst),
        total: this.money(this.getTax() + returnSummary.tax.total)
      },
      total: this.money(this.getTotal() + returnSummary.total),
      payments: this.getUniquePostedPayments(this.mergeCreditNotePayment(this.order?.payments || []))
    };
  }

  get orderPaymentHistoryRows(): any[] {
    return this.getUniquePostedPayments(this.order?.payments || []);
  }

  private getUniquePostedPayments(payments: any[]): any[] {
    const list = Array.isArray(payments) ? payments : [];
    const dedup = new Map<string, any>();
    for (const p of list) {
      const approvedFromPendingId = String(p?.approvedFromPendingId || '').trim();
      const id = String(p?.id || '').trim();
      const amount = this.money(Number(p?.amount || 0));
      const mode = String(p?.mode || '').trim().toLowerCase();
      const txn = String(p?.transactionId || p?.reference || '').trim().toLowerCase();
      const ts =
        (typeof p?.createdAt?.toDate === 'function' ? p.createdAt.toDate()?.getTime?.() : undefined) ??
        (typeof p?.createdAt?.seconds === 'number' ? p.createdAt.seconds * 1000 : undefined) ??
        (new Date(p?.createdAt || 0).getTime() || 0);
      const key = approvedFromPendingId
        ? `pending:${approvedFromPendingId}`
        : id
          ? `id:${id}`
          : `f:${amount}|${mode}|${txn}|${ts}`;
      if (!dedup.has(key)) dedup.set(key, p);
    }
    return Array.from(dedup.values());
  }

  private mergeCreditNotePayment(payments: any[]): any[] {
    const list = Array.isArray(payments) ? [...payments] : [];
    const hasCreditPayment = list.some(p => (p?.mode === 'credit-note') || !!p?.creditNoteId);
    if (!hasCreditPayment && this.order?.creditNoteAdjustment?.creditNoteAmount > 0) {
      list.push({
        amount: this.order.creditNoteAdjustment.creditNoteAmount,
        mode: 'credit-note',
        creditNoteId: this.order.creditNoteAdjustment.creditNoteId,
        createdAt: this.order.creditNoteAdjustment.appliedAt || this.order.createdAt || Timestamp.now()
      });
    }
    return list;
  }

  getInvoiceDiscount(): number {
    return this.getInvoiceTotalsSnapshot().discount;
  }

  getInvoiceSubtotal(): number {
    return this.getInvoiceTotalsSnapshot().subtotal;
  }

  getInvoiceShipping(): number {
    return this.getInvoiceTotalsSnapshot().shipping;
  }

  getInvoiceTax(): number {
    return this.getInvoiceTotalsSnapshot().tax.total;
  }

  getInvoiceTotal(): number {
    return this.getInvoiceTotalsSnapshot().total;
  }

  getInvoicePaid(): number {
    const payments = this.getInvoiceTotalsSnapshot().payments;
    const paidRaw = payments.reduce(
      (sum: number, p: any) => sum + Number(p.amount || 0),
      0
    );
    return this.money(paidRaw);
  }

  getInvoiceBalance(): number {
    return this.money(this.getInvoiceTotal() - this.getInvoicePaid());
  }

  /** Opens the file picker for order attachment (image or PDF). */
  triggerAttachmentUpload(): void {
    this.attachmentError = '';
    const el = document.getElementById('orderAttachmentInput') as HTMLInputElement;
    if (el) {
      el.value = '';
      el.click();
    }
  }

  /** Handles file selection: uploads to Storage and saves URL on the order. */
  async onAttachmentSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file || !this.storeId || !this.orderId) return;

    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf';
    if (!isImage && !isPdf) {
      this.attachmentError = 'Only images and PDF files are allowed.';
      return;
    }

    this.uploadingAttachment = true;
    this.attachmentError = '';
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `stores/${this.storeId}/orders/${this.orderId}/attachments/${Date.now()}_${safeName}`;
      const storageRef = ref(this.storage, path);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      const type = isPdf ? 'pdf' : 'image';
      const attachment = {
        name: file.name,
        url,
        type,
        uploadedAt: Timestamp.now()
      };
      const attachments = [...(this.order.attachments || []), attachment];
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      await updateDoc(orderRef, { attachments });
      this.order.attachments = attachments;
    } catch (err: any) {
      console.error('Order attachment upload failed', err);
      this.attachmentError = err?.message || 'Upload failed. Please try again.';
    } finally {
      this.uploadingAttachment = false;
      input.value = '';
    }
  }

  /** Open attachment in new tab (view). */
  viewAttachment(att: { url: string; name: string }): void {
    if (att?.url) window.open(att.url, '_blank');
  }

  async downloadCreditNote(note: any): Promise<void> {
    if (!note || !this.order) {
      return;
    }

    const createdAt: Date = note.createdAt?.toDate ? note.createdAt.toDate() : new Date();
    const tax = note.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };

    const creditNoteData: CreditNoteData = {
      creditNoteId: note.id,
      returnId: note.returnId,
      orderId: this.orderId,
      orderNumber: this.order.orderNumber || this.orderId,
      date: createdAt,
      customer: {
        name: this.order.customerName || `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || 'Customer',
        phone: this.order.phone || '',
        email: this.order.email || '',
        address: this.order.address || '',
        city: this.order.city || '',
        state: this.order.state || '',
        pin: this.order.pin || ''
      },
      items: (note.items || []).map((item: any) => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice || 0),
        total: Number(item.total || 0)
      })),
      subtotal: Number(note.subtotal ?? note.returnSubtotal ?? 0),
      tax: {
        cgst: Number(tax.cgst || 0),
        sgst: Number(tax.sgst || 0),
        igst: Number(tax.igst || 0),
        total: Number(tax.total || 0)
      },
      total: Number(note.amount ?? note.returnTotal ?? 0),
      reason: note.reason || `Credit issued for return ${note.returnId || ''}`,
      notes: note.notes || '',
      storeName: this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store',
      storeAddress: this.storeProfile?.address || '',
      storePhone: this.storeProfile?.contactNo || '',
      storeEmail: this.storeProfile?.email || ''
    };

    await this.returnInvoiceService.downloadCreditNote(creditNoteData);
  }

  getDebitNoteMaxAmount(): number {
    const total = this.money(Number(this.getInvoiceTotal() || this.order?.total || 0));
    const paid = this.money(Number(this.getInvoicePaid() || 0));
    const existingDebit = Array.isArray(this.order?.debitNotes)
      ? this.order.debitNotes.reduce((s: number, n: any) => s + Number(n?.amount || 0), 0)
      : 0;
    // Keep debit notes bounded to outstanding amount on this order.
    return this.money(Math.max(0, total - paid - existingDebit));
  }

  async raiseDebitNote(): Promise<void> {
    if (!this.order || !this.storeId || !this.orderId) return;
    const maxAmount = this.getDebitNoteMaxAmount();
    if (maxAmount <= 0) {
      alert('No outstanding amount available for debit note.');
      return;
    }
    const amountRaw = prompt(`Enter debit note amount (max ₹${maxAmount.toFixed(2)}):`, `${maxAmount.toFixed(2)}`);
    if (amountRaw == null) return;
    const amount = this.money(Number(amountRaw));
    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Please enter a valid debit note amount.');
      return;
    }
    if (amount > maxAmount) {
      alert(`Amount exceeds allowed debit note limit (₹${maxAmount.toFixed(2)}).`);
      return;
    }
    const reason = prompt('Enter debit note reason:', 'Pending amount against tax invoice') || '';
    const notes = prompt('Notes (optional):', '') || '';
    const debitNoteId = `DN-${Date.now()}`;
    const createdAt = Timestamp.now();
    const customerName =
      this.order.customerName || `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || 'Customer';
    const debitNote = {
      id: debitNoteId,
      orderId: this.orderId,
      orderNumber: this.order.orderNumber || this.orderId,
      customerName,
      customerPhone: String(this.order.phone || ''),
      customerEmail: String(this.order.email || ''),
      amount,
      status: 'issued',
      reason: String(reason || '').trim() || 'Pending amount against invoice',
      notes: String(notes || '').trim(),
      createdAt,
      issuedByUserId: this.currentUserId || '',
      issuedByRole: this.currentUserRole || '',
    };
    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    const debitRef = doc(this.firestore, `stores/${this.storeId}/debitNotes/${debitNoteId}`);
    const updatedNotes = [...(Array.isArray(this.order.debitNotes) ? this.order.debitNotes : []), debitNote];
    const timelineEntry = {
      type: 'debit-note',
      message: `Debit note issued (${debitNoteId}) for ₹${amount.toFixed(2)}`,
      createdAt,
    };
    await updateDoc(orderRef, {
      debitNotes: updatedNotes,
      timeline: [...(Array.isArray(this.order.timeline) ? this.order.timeline : []), timelineEntry],
      updatedAt: Timestamp.now(),
    } as any);
    await setDoc(debitRef, debitNote as any);
    this.order.debitNotes = updatedNotes;
    this.order.timeline = [...(Array.isArray(this.order.timeline) ? this.order.timeline : []), timelineEntry];
    alert(`Debit note created: ${debitNoteId}`);
  }

  async downloadDebitNote(note: any): Promise<void> {
    if (!note || !this.order) return;
    const createdAt: Date = note.createdAt?.toDate ? note.createdAt.toDate() : new Date();
    const debitNoteData: DebitNoteData = {
      debitNoteId: String(note.id || ''),
      orderId: this.orderId,
      orderNumber: this.order.orderNumber || this.orderId,
      date: createdAt,
      customer: {
        name: this.order.customerName || `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || 'Customer',
        phone: this.order.phone || '',
        email: this.order.email || '',
        address: this.order.address || '',
        city: this.order.city || '',
        state: this.order.state || '',
        pin: this.order.pin || '',
      },
      amount: Number(note.amount || 0),
      reason: String(note.reason || 'Pending amount against invoice'),
      notes: String(note.notes || ''),
      storeName: this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store',
      storeAddress: this.storeProfile?.address || '',
      storePhone: this.storeProfile?.contactNo || '',
      storeEmail: this.storeProfile?.email || '',
    };
    await this.returnInvoiceService.downloadDebitNote(debitNoteData);
  }
}