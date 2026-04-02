import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, updateDoc, Timestamp, collection, query, where, getDocs, orderBy, limit } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { CommonModule, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ReturnInvoiceService, CreditNoteData } from '../../services/return-invoice.service';
import { getGstRate, calculateGstComponents } from '../../../../utils/gst-slab.util';
import { InvoiceService, InvoiceData } from '../../../pos/services/invoice.service';
import { AuthService } from '../../../../services/auth.service';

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
// --- End Types ---

@Component({
  selector: 'app-view-order',
  standalone: true,
  templateUrl: './view-order.component.html',
  styleUrls: ['./view-order.component.css'],
  imports: [CommonModule, FormsModule, RouterModule, CurrencyPipe, DecimalPipe],
  encapsulation: ViewEncapsulation.None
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
  currentUserRole = '';
  currentUserId = '';

  statuses = ['Pending', 'Accepted', 'Fulfilled', 'Processed', 'Dispatched', 'Delivered', 'Partially Returned', 'Fully Returned'];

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
    biltyTrackingLink: ''
  };
  savingTracking = false;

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
  
  // 💡 SYNCHRONIZED SHIPPING CONSTANTS from CheckoutComponent (fallback defaults)
  private readonly SHIPPING_THRESHOLD = 1499; // Free shipping above 1499
  private readonly SHIPPING_COST = 99;      // 99 fixed shipping charge
  
  // 🎯 NEW: Store base price data fetched from Firestore (for tax check)
  private productMetadata: Record<string, { price: number }> = {}; 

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
    private authSvc: AuthService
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
          // Ensure unitPrice is numeric for recalculation
          unitPrice: Number(i.unitPrice) || Number(i.price) || 0
        }));
      }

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
      if (this.order.channel === 'POS') {
        const isReturnStatus = this.order.status === 'Partially Returned' || 
                              this.order.status === 'Fully Returned' ||
                              this.order.status?.toLowerCase() === 'partially returned' ||
                              this.order.status?.toLowerCase() === 'fully returned';
        const hasKnownWorkflowStatus =
          !!this.order.status && this.statuses.includes(this.order.status);

        // Only force Delivered for POS when status is missing or not a known workflow value (legacy / typo)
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
      this.order.attachments ??= [];
      
      // CRITICAL: Set totals based on loaded data immediately (will be recalculated with metadata later)
      this.refreshTotals(); 
      await this.loadRequiredAdvancePercent();
      this.loading = false;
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
    const productIds = Array.from(new Set(items.map(item => item.id)));

    if (productIds.length === 0) {
      this.productMetadata = {};
      return;
    }
    
    try {
      const metadata: Record<string, { price: number }> = {};
      const productPromises = productIds.map(id => 
        getDoc(doc(this.firestore, `stores/${this.storeId}/products/${id}`))
      );

      const snapshots = await Promise.all(productPromises);

      snapshots.forEach(snap => {
        if (snap.exists()) {
          const data = snap.data() as any;
          // Store the base price (from Firestore) for the tax rate check
          metadata[snap.id] = { price: Number(data.price || 0) };
        }
      });
      
      this.productMetadata = metadata;
    } catch (e) {
      console.error('Failed to fetch product metadata for tax calculation.', e);
    }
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
    const paidRaw = this.order?.payments?.reduce(
        (sum: number, p: any) => sum + Number(p.amount || 0),
        0
      ) || 0;
    return this.money(paidRaw);
  }

  getRemainingBalance(): number {
    const remainingRaw = this.getTotal() - this.getTotalPaid();
    return this.money(remainingRaw);
  }

  /**
   * Manufacturer + POS: tax invoice is issued at dispatch (not at POS checkout). Until then, hide print/share.
   */
  get canIssueTaxInvoice(): boolean {
    if (!this.order) return false;
    if (!this.isManufacturerStore || String(this.order.channel || '').toLowerCase() !== 'pos') {
      return true;
    }
    const st = String(this.order.status || '');
    return ['Dispatched', 'Delivered', 'Partially Returned', 'Fully Returned'].includes(st);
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

      // Get invoice items
      const invoiceItems = this.getInvoiceItems();

      // Prepare items data with tax rates
      const items = invoiceItems.map(item => {
        // Get piece count for sets
        let pieceCount = 1;
        if ((item as any).isSet || (item.selectedSetSizes && item.selectedSetSizes.length > 0)) {
          pieceCount = item.selectedSetSizes?.length || (item as any).pieceCount || 1;
        }

        // Get base price for tax calculation
        const basePrice = this.productMetadata[item.id]?.price || item.unitPrice || 0;
        const taxRate = this.selectedInvoiceFormat === 'format1' 
          ? getGstRate(basePrice, pieceCount) * 100 
          : 0;

        return {
          name: item.name,
          sku: (item as any).sku || '',
          size: item.selectedSize || (item.selectedSetSizes?.join(', ') || ''),
          hsn: (item as any).hsn || '621142', // Default HSN for garments
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
          taxRate: taxRate
        };
      });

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
        bankBranch: this.storeProfile?.bankBranch || ''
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
      const items = invoiceItems.map(item => {
        let pieceCount = 1;
        if ((item as any).isSet || (item.selectedSetSizes && item.selectedSetSizes.length > 0)) {
          pieceCount = item.selectedSetSizes?.length || (item as any).pieceCount || 1;
        }
        const basePrice = this.productMetadata[item.id]?.price || item.unitPrice || 0;
        const taxRate = this.selectedInvoiceFormat === 'format1' 
          ? getGstRate(basePrice, pieceCount) * 100 
          : 0;

        return {
          name: item.name,
          sku: (item as any).sku || '',
          size: item.selectedSize || (item.selectedSetSizes?.join(', ') || ''),
          hsn: (item as any).hsn || '621142',
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
          taxRate: taxRate
        };
      });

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
        bankBranch: this.storeProfile?.bankBranch || ''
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
      const items = invoiceItems.map(item => {
        let pieceCount = 1;
        if ((item as any).isSet || (item.selectedSetSizes && item.selectedSetSizes.length > 0)) {
          pieceCount = item.selectedSetSizes?.length || (item as any).pieceCount || 1;
        }
        const basePrice = this.productMetadata[item.id]?.price || item.unitPrice || 0;
        const taxRate = this.selectedInvoiceFormat === 'format1' 
          ? getGstRate(basePrice, pieceCount) * 100 
          : 0;

        return {
          name: item.name,
          sku: (item as any).sku || '',
          size: item.selectedSize || (item.selectedSetSizes?.join(', ') || ''),
          hsn: (item as any).hsn || '621142',
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
          taxRate: taxRate
        };
      });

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
        bankBranch: this.storeProfile?.bankBranch || ''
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
    
    // For non-return statuses, enforce step-by-step progression
    if (!isNewReturnStatus && !isCurrentReturnStatus && !(newIndex === currentIndex + 1 || newIndex === currentIndex - 1)) {
      alert('Status must change step-by-step.');
      return;
    }

    // If status is being changed to "Dispatched", open tracking modal first
    if (newStatus === 'Dispatched' && current !== 'Dispatched') {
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
        biltyTrackingLink: ''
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
  openBiltyOnlyModal(): void {
    if (!this.isManufacturerStore) return;
    if (!this.order || String(this.order.status || '') !== 'Delivered') {
      alert('Bilty can be sent only after the order is marked Delivered.');
      return;
    }
    this.dispatchModalMode = 'bilty-only';
    this.trackingData = {
      trackingNumber: '',
      trackingLink: '',
      transporterName: this.order?.transporterName || '',
      transporterGstNo: this.order?.transporterGstNo || '',
      lrNo: this.order?.lrNo || '',
      biltyUrl: this.order?.biltyUrl || '',
      biltyName: this.order?.biltyName || '',
      biltyTrackingNumber: (this.order as any)?.biltyTrackingNumber || '',
      biltyTrackingLink: (this.order as any)?.biltyTrackingLink || ''
    };
    this.showTrackingModal = true;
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
      biltyTrackingLink: ''
    };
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
      this.trackingData.biltyTrackingLink?.trim()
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

      // First tax invoice for manufacturer POS (was deferred from POS checkout).
      if (this.isManufacturerStore && String(this.order.channel || '').toLowerCase() === 'pos') {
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
    if (String(this.order.status || '') !== 'Delivered') {
      alert('Bilty can only be saved while the order is Delivered.');
      return;
    }
    if (!this.canSaveBiltyOnlyDetails) {
      alert('Please add at least one transport or bilty detail.');
      return;
    }

    this.savingTracking = true;
    try {
      const now = Timestamp.now();
      const timelineEntry = {
        type: 'bilty-update',
        message: 'Bilty / transport details saved',
        createdAt: now
      };

      const updates: any = {
        transporterName: this.trackingData.transporterName || '',
        transporterGstNo: this.trackingData.transporterGstNo || '',
        lrNo: this.trackingData.lrNo || '',
        agentName: '',
        biltyUrl: this.trackingData.biltyUrl || '',
        biltyName: this.trackingData.biltyName || '',
        biltyTrackingNumber: this.trackingData.biltyTrackingNumber || '',
        biltyTrackingLink: this.trackingData.biltyTrackingLink || '',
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

      const shippingBlock = this.getBiltyShippingAddressBlock();

      const lines = [
        transporterName ? `Courier / transport: ${transporterName}` : '',
        transporterGstNo ? `Transport GST: ${transporterGstNo}` : '',
        lrNo ? `LR / Bilty no.: ${lrNo}` : '',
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

  async submitPaymentEntry() {
    const pending = this.getRemainingBalance();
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
      approvedByUserId: this.currentUserId || '',
      approvedByRole: this.currentUserRole || ''
    };

    // Add to actual payments now (only on approval)
    this.order.payments = [...(this.order.payments || []), approvedPayment];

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
    
    // Return statuses can only be selected from "Delivered"
    const isReturnStatus = status === 'Partially Returned' || status === 'Fully Returned';
    if (isReturnStatus) {
      return current === 'Delivered' || current === 'Partially Returned' || current === 'Fully Returned';
    }
    
    // For other statuses, allow step-by-step progression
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
      for (const item of this.order.items) {
        const key = item.id || item.productId || item.name;
        const cloned: OrderItem = {
          ...item,
          quantity: Number(item.quantity || 0),
          unitPrice: Number(item.unitPrice || item.price || 0),
          total: this.money(Number(item.unitPrice || item.price || 0) * Number(item.quantity || 0))
        };
        map.set(key, cloned);
      }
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
      return {
        subtotal: sanitizeMoney(snapshot.subtotal ?? this.order.subtotal),
        shipping: sanitizeMoney(snapshot.shipping ?? this.order.shipping),
        discount: sanitizeMoney(snapshot.discount ?? this.order.discount),
        tax: sanitizeTax(snapshot.tax ?? this.order.tax),
        total: sanitizeMoney(snapshot.total ?? this.order.total),
        payments: this.mergeCreditNotePayment(
          Array.isArray(snapshot.payments) ? snapshot.payments : (this.order?.payments || [])
        )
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
      payments: this.mergeCreditNotePayment(this.order?.payments || [])
    };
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
}