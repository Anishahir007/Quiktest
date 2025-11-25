import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, updateDoc, Timestamp, collection, query, where, getDocs, orderBy } from '@angular/fire/firestore';
import { CommonModule, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { ReturnInvoiceService, CreditNoteData } from '../../services/return-invoice.service';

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
  fallbackImage = 'https://via.placeholder.com/60x60?text=No+Image';
  newPayment = { amount: 0, mode: '', transactionId: '' };

  statuses = ['Pending', 'Accepted', 'Fulfilled', 'Processed', 'Dispatched', 'Delivered'];

  // Store branding (from profile + customisation)
  storeProfile: any = {};
  storeCustomisation: any = {};
  returnRequests: any[] = [];
  loadingReturnRequests = false;
  
  // ✅ SYNCHRONIZED TAX CONSTANTS from CheckoutComponent
  private readonly GROSS_TOTAL_THRESHOLD = 2500; // INR (Unit Price Threshold)
  private readonly TAX_RATE_ABOVE = 0.18;      // 18% for Unit Price >= 2500 INR
  private readonly TAX_RATE_BELOW = 0.05;       // 5% for Unit Price < 2500 INR
  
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
    private returnInvoiceService: ReturnInvoiceService,
    private router: Router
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

    await this.loadStoreProfile();
    await this.loadStoreCustomisation();
    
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
      this.order.status ??= 'Pending';
      this.order.payments ??= [];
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
      
      // CRITICAL: Set totals based on loaded data immediately (will be recalculated with metadata later)
      this.refreshTotals(); 
      this.loading = false;
    }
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

  /**
   * Determines the conditional tax rate based on the base price of a single piece.
   */
  private getTaxRateForProduct(unitPrice: number): number {
    if (unitPrice <= 0) return 0;
    // Returns the decimal rate (e.g., 0.18 or 0.05)
    return unitPrice >= this.GROSS_TOTAL_THRESHOLD ? this.TAX_RATE_ABOVE : this.TAX_RATE_BELOW;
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
    
    // Calculate total tax and net/gross *per item line*
    for (const item of items) {
        // 1. Determine Rate based on Base Piece Price (Fetched from Firestore)
        const basePiecePriceForTax = this.getBasePiecePriceForTaxCheck(item); 
        const effectiveTaxRate = this.getTaxRateForProduct(basePiecePriceForTax); 
        
        // 2. Calculate Line Totals based on Item's Cart Unit Price
        const itemUnitPrice = Number(item.unitPrice) || 0; // Price of one unit/set in the order
        const itemQty = Number(item.quantity) || 0;
        const itemTotalBase = this.money(itemUnitPrice * itemQty); 

        let lineTax: number;
        let lineNet: number;
        let lineGross: number;

        if (pricingMode === 'inclusive') {
            // MODE 1: Price is Tax Inclusive (Gross)
            lineGross = itemTotalBase;
            const multiplier = 1 + effectiveTaxRate;
            
            lineNet = this.money(lineGross / multiplier);
            lineTax = this.money(lineGross - lineNet);
            
        } else { 
            // MODE 2: Price is Tax Exclusive (Net)
            lineNet = itemTotalBase;
            
            lineTax = this.money(lineNet * effectiveTaxRate);
            lineGross = this.money(lineNet + lineTax);
        }
        
        totalSubtotalNetPreDiscount = this.money(totalSubtotalNetPreDiscount + lineNet);
        totalTaxAmount = this.money(totalTaxAmount + lineTax);
        totalGrossInvoicePreDiscount = this.money(totalGrossInvoicePreDiscount + lineGross);
    }
    
    
    // --- 2. Apply Discount (Flat) ---
    // The flat discount is applied to the Gross Total of items.
    const grossAfterDiscount = Math.max(0, totalGrossInvoicePreDiscount - appliedDiscount);
    
    // --- 3. Final Net Subtotal Calculation ---
    // Recalculate tax based on the new Gross total and old ratio
    // This is the simplest way to maintain the proportional tax deduction after a flat discount on Gross.
    const ratio = totalGrossInvoicePreDiscount > 0 ? totalTaxAmount / totalGrossInvoicePreDiscount : 0;
    const taxAfterDiscount = this.money(grossAfterDiscount * ratio);
    
    // Final Net Subtotal = Gross After Discount - Tax After Discount
    const netSubtotalFinal = this.money(grossAfterDiscount - taxAfterDiscount);
    
    
    // --- 4. Shipping & Grand Total ---
    // Shipping is calculated based on the total Gross price of items *after* discount
    const localShipping = this.computeShipping(grossAfterDiscount); 
    
    const finalGrandTotal = this.money(grossAfterDiscount + localShipping);

    // --- 5. Get tax breakdown (Assuming IGST, but split for CGST/SGST if order state is local) ---
    // Note: Since we don't know the store's state and customer's state here, 
    // we assume the tax breakdown saved on the order is correct, or just use IGST.
    // For admin recalculation, we simplify to IGST (total tax) unless we add state checking.
    const taxBreakdown = this.calculateTaxComponents(taxAfterDiscount);


    // --- 6. Return Totals Object ---
    return { 
        pricingMode: pricingMode,
        subtotal: netSubtotalFinal, // Corrected Net Subtotal after discount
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

  // ================= Invoice PDF =================
  async printInvoice() {
    // ... (Implementation remains the same)
    const element = document.getElementById('invoicePrint');
    if (!element) {
      alert('Invoice template not found');
      return;
    }

    // Make sure invoice section is visible for capture
    element.style.display = 'block';

    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      logging: false
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');
    pdf.save(`invoice-${this.orderId}.pdf`);

    // Hide again after rendering
    element.style.display = 'none';
  }

  // ================= Status & Payments =================
  async updateOrderStatus(newStatus: string) {
    const current = this.order.status;
    const currentIndex = this.statuses.indexOf(current);
    const newIndex = this.statuses.indexOf(newStatus);

    if (!(newIndex === currentIndex + 1 || newIndex === currentIndex - 1)) {
      alert('Status must change step-by-step.');
      return;
    }

    const now = Timestamp.now();
    const timelineEntry = {
      type: 'status-update',
      message: `Status changed to ${newStatus}`,
      createdAt: now
    };

    const updates = {
      status: newStatus,
      timeline: [...(this.order.timeline || []), timelineEntry]
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    await updateDoc(orderRef, updates);
    this.order.status = newStatus;
    this.order.timeline.push(timelineEntry);
  }

  async submitPaymentEntry() {
    const pending = this.getRemainingBalance();
    const { amount, mode, transactionId } = this.newPayment;

    if (!amount || !mode) return alert('Please fill amount and mode');
    if (amount > pending)
      return alert(`Amount exceeds remaining balance (₹${pending.toFixed(2)})`);

    const entry = {
      amount: this.money(Number(amount)),
      mode,
      transactionId: transactionId || '',
      createdAt: Timestamp.now()
    };

    const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
    this.order.payments.push(entry);
    await updateDoc(orderRef, { payments: this.order.payments });

    alert('✅ Payment added');
    this.newPayment = { amount: 0, mode: '', transactionId: '' };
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
    const currentIndex = this.statuses.indexOf(this.order.status);
    const targetIndex = this.statuses.indexOf(status);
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