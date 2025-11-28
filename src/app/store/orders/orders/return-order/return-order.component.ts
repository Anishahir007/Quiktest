import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, Timestamp, collection, getDocs, query, where, updateDoc } from '@angular/fire/firestore';
import { CommonModule, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ReturnService } from '../../services/return.service';
import { ReturnItem, ReturnReason, ReturnCalculation, ReturnEntry } from '../../types/return.types';
import { AuthService } from '../../../../services/auth.service';
import { ToastService } from '../../../../services/toast.service';
import { ReturnInvoiceService, ReturnInvoiceData, CreditNoteData } from '../../services/return-invoice.service';

@Component({
  selector: 'app-return-order',
  standalone: true,
  templateUrl: './return-order.component.html',
  styleUrls: ['./return-order.component.css'],
  imports: [CommonModule, FormsModule, RouterModule, CurrencyPipe, DecimalPipe],
  encapsulation: ViewEncapsulation.None
})
export class ReturnOrderComponent implements OnInit {
  storeId = '';
  orderId = '';
  order: any = null; // Store order data for invoice generation
  loading = true;
  processing = false;
  effectivePricingMode: 'inclusive' | 'exclusive' = 'inclusive';

  // Return items
  returnItems: any[] = [];
  selectedReturnItems: Map<string, {
    quantity: number;
    reason: ReturnReason;
    description: string;
    selectedSize?: string; // Selected size for return
  }> = new Map();

  // Return calculation
  returnCalculation: ReturnCalculation | null = null;

  // Return reasons
  returnReasons: { value: ReturnReason; label: string }[] = [];

  // Refund details
  refundMethod = 'cash';
  refundTransactionId = '';
  returnNotes = '';

  fallbackImage = 'https://via.placeholder.com/60x60?text=No+Image';

  // Store branding (from profile + customisation)
  storeProfile: any = {};
  storeCustomisation: any = {};
  prefillRequestId: string | null = null;
  prefillRequest: any = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private returnService: ReturnService,
    private authService: AuthService,
    private toast: ToastService,
    private returnInvoiceService: ReturnInvoiceService
  ) {}

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.orderId = this.route.snapshot.paramMap.get('id') || '';
    this.prefillRequestId = this.route.snapshot.queryParamMap.get('requestId');

    if (!this.storeId || !this.orderId) {
      this.toast.show('Invalid order ID', 'error');
      return;
    }

    this.returnReasons = this.returnService.getReturnReasons();
    await this.loadStoreProfile();
    await this.loadOrder();
    if (this.prefillRequestId) {
      await this.prefillFromReturnRequest();
    }
  }

  async loadStoreProfile() {
    try {
      const profileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        this.storeProfile = profileSnap.data();
      }

      const customisationRef = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
      const customisationSnap = await getDoc(customisationRef);
      if (customisationSnap.exists()) {
        this.storeCustomisation = customisationSnap.data();
      }
    } catch (error) {
      console.error('Error loading store profile:', error);
    }
  }

  async loadOrder() {
    try {
      this.loading = true;
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
      const orderSnap = await getDoc(orderRef);
      
      if (!orderSnap.exists()) {
        this.toast.show('Order not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/orders`]);
        return;
      }

      const data: any = orderSnap.data();
      
      // Normalize items
      if (Array.isArray(data.items)) {
        data.items = data.items.map((i: any) => {
          // Normalize selectedSetSizes - handle both string arrays and object arrays
          // Check multiple possible field names: selectedSetSizes, selectedSizes, setSizes, sizes
          let selectedSetSizes: string[] = [];
          
          // Priority: selectedSetSizes > selectedSizes > setSizes > sizes
          const sizesSource = i.selectedSetSizes || i.selectedSizes || i.setSizes || i.sizes;
          
          if (sizesSource && Array.isArray(sizesSource) && sizesSource.length > 0) {
            selectedSetSizes = sizesSource.map((s: any) => 
              typeof s === 'string' ? s : (s.label || s.name || String(s))
            ).filter((s: string) => s && s.trim().length > 0); // Filter out empty strings
          }
          
          // Also check if selectedSize is a range like "XS-L" and parse it
          if (selectedSetSizes.length === 0 && i.selectedSize && typeof i.selectedSize === 'string') {
            const sizeLabel = i.selectedSize.trim();
            // Check if it's a range like "XS-L" or "XL-3XL"
            if (sizeLabel.includes('-') || sizeLabel.includes('–')) {
              // Try to parse the range (this is a fallback, ideally sizes should be in selectedSizes)
              // For now, we'll rely on selectedSizes being populated
            }
          }
          
          return {
            ...i,
            id: i.id || i.productId,
            selectedSetSizes: selectedSetSizes,
            isSet: i.isSet === true || (selectedSetSizes.length > 1),
            quantity: i.quantity || 1,
            returnedQuantity: i.returnedQuantity || 0,
            unitPrice: Number(i.unitPrice || i.price || 0),
            availableQuantity: (i.quantity || 1) - (i.returnedQuantity || 0)
          };
        });
      }

      this.order = data;
      const storePricingMode = (this.storeCustomisation?.pricingMode as 'inclusive' | 'exclusive') || 'inclusive';
      this.effectivePricingMode = this.returnService.determinePricingMode(data, storePricingMode);
      this.order.pricingMode = this.effectivePricingMode;
      this.order.creditNotes ??= [];
      
      // Initialize return items from order items
      // Break down sets into individual sizes for return
      this.returnItems = [];
      for (const item of data.items) {
        if (item.availableQuantity <= 0) continue;
        
        // Check if item is a set (either by isSet flag or by having multiple sizes)
        const isSetItem = item.isSet === true || 
                         (item.selectedSetSizes && Array.isArray(item.selectedSetSizes) && item.selectedSetSizes.length > 1);
        
        // If item has a set with multiple sizes, break it down into individual sizes
        if (isSetItem && item.selectedSetSizes && item.selectedSetSizes.length > 1) {
          const setPrice = Number(item.unitPrice || item.price || 0);
          const setSizeCount = item.selectedSetSizes.length;
          const pricePerSize = setPrice / setSizeCount; // Divide set price equally among sizes
          
          // Create a separate return item for each size in the set
          for (const sizeLabel of item.selectedSetSizes) {
            if (!sizeLabel) continue; // Skip empty sizes
            
            this.returnItems.push({
              ...item,
              id: `${item.id || item.productId}-${sizeLabel}`, // Unique ID for each size
              selectedSize: sizeLabel, // Individual size
              selectedSetSizes: undefined, // Remove set reference
              isSet: false, // Mark as individual size
              originalSetSizes: [...item.selectedSetSizes], // Keep reference to original set (copy array)
              originalItemId: item.id || item.productId, // Keep reference to original order item
              unitPrice: pricePerSize, // Individual size price
              quantity: item.quantity, // Same quantity as ordered
              availableQuantity: item.availableQuantity, // Same available quantity
              selectedQuantity: 0,
              reason: null,
              description: ''
            });
          }
        } else {
          // Single size item - keep as is
          this.returnItems.push({
            ...item,
            selectedQuantity: 0,
            reason: null,
            description: ''
          });
        }
      }

      this.loading = false;
    } catch (error: any) {
      console.error('Error loading order:', error);
      this.toast.show('Error loading order: ' + error.message, 'error');
      this.loading = false;
    }
  }

  private getAvailableQuantity(item: any): number {
    const ordered = Number(item?.quantity || 0);
    const returned = Number(item?.returnedQuantity || 0);
    return Math.max(0, ordered - returned);
  }

  private async prefillFromReturnRequest() {
    if (!this.prefillRequestId) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests/${this.prefillRequestId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Return request not found or already processed', 'error');
        this.prefillRequestId = null;
        return;
      }
      this.prefillRequest = { id: snap.id, ...(snap.data() as any) };
      const requestItems = Array.isArray(this.prefillRequest.items) ? this.prefillRequest.items : [];
      for (const requestItem of requestItems) {
        const orderItem = this.order?.items?.find((i: any) =>
          i.id === requestItem.orderItemId || i.productId === requestItem.productId
        );
        if (!orderItem) continue;
        
        // Find the matching return item (could be broken down from a set)
        const requestedSize = requestItem.selectedSize || requestItem.selectedSetSizes?.[0] || '';
        const matchingReturnItem = this.returnItems.find((ri: any) => {
          const matchesProduct = (ri.id === orderItem.id) || (ri.productId === orderItem.productId) || 
                                (ri.originalItemId === orderItem.id) || (ri.originalItemId === orderItem.productId);
          const matchesSize = !requestedSize || ri.selectedSize === requestedSize;
          return matchesProduct && matchesSize;
        });
        
        if (!matchingReturnItem) continue;
        
        const available = this.getAvailableQuantity(matchingReturnItem);
        const quantity = Math.min(available, Number(requestItem.quantity || 0));
        if (quantity <= 0) continue;
        
        const returnItemId = matchingReturnItem.id;
        this.selectedReturnItems.set(returnItemId, {
          quantity,
          reason: requestItem.reason as ReturnReason,
          description: requestItem.notes || '',
          selectedSize: matchingReturnItem.selectedSize || requestedSize || ''
        });
      }
      if (requestItems.length > 0) {
        this.returnNotes = this.prefillRequest?.notes || '';
        this.calculateReturnAmounts();
        this.toast.show('Loaded customer return request', 'success');
      }
      if (this.prefillRequest?.status === 'pending') {
        await updateDoc(ref, {
          status: 'approved',
          approvedAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
      }
    } catch (error) {
      console.error('[ReturnOrder] Prefill request failed', error);
      this.toast.show('Could not load the selected return request', 'error');
      this.prefillRequestId = null;
    }
  }

  private async markReturnRequestProcessed(returnEntryId: string, creditNoteId?: string) {
    if (!this.prefillRequestId) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests/${this.prefillRequestId}`);
      await updateDoc(ref, {
        status: 'processed',
        returnEntryId,
        creditNoteId: creditNoteId || null,
        processedAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
      await this.clearPendingReturnRequestsFlag();
    } catch (error) {
      console.error('[ReturnOrder] Unable to mark request processed', error);
    }
  }

  private async clearPendingReturnRequestsFlag() {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/orders/${this.orderId}/returnRequests`);
      const pendingSnap = await getDocs(query(ref, where('status', 'in', ['pending', 'approved'])));
      if (pendingSnap.empty) {
        const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${this.orderId}`);
        await updateDoc(orderRef, { hasPendingReturnRequest: false });
      }
    } catch (error) {
      console.error('[ReturnOrder] Pending flag cleanup failed', error);
    }
  }

  onReturnItemToggle(itemId: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked) {
      const item = this.returnItems.find(i => i.id === itemId);
      if (item && item.availableQuantity > 0) {
      this.selectedReturnItems.set(itemId, {
        quantity: 1,
        reason: 'other',
        description: '',
          selectedSize: item?.selectedSize || item?.selectedSetSizes?.[0] || '' // Default to individual size
      });
      }
    } else {
      this.selectedReturnItems.delete(itemId);
    }
    this.calculateReturnAmounts();
  }

  onReturnQuantityChange(itemId: string, event: Event) {
    const quantity = parseInt((event.target as HTMLInputElement).value) || 0;
    const item = this.returnItems.find(i => i.id === itemId);
    const current = this.selectedReturnItems.get(itemId);

    if (item && quantity > 0 && quantity <= item.availableQuantity) {
      this.selectedReturnItems.set(itemId, {
        quantity,
        reason: current?.reason || 'other',
        description: current?.description || '',
        selectedSize: current?.selectedSize || item?.selectedSize || '' // Use individual size
      });
    } else if (quantity === 0) {
      this.selectedReturnItems.delete(itemId);
    } else {
      this.toast.show(`Maximum ${item?.availableQuantity} items can be returned`, 'error');
    }
    this.calculateReturnAmounts();
  }

  onReturnSizeChange(itemId: string, event: Event) {
    const selectedSize = (event.target as HTMLSelectElement).value;
    const current = this.selectedReturnItems.get(itemId);

    if (current) {
      this.selectedReturnItems.set(itemId, {
        quantity: current.quantity,
        reason: current.reason,
        description: current.description,
        selectedSize: selectedSize
      });
    }
  }

  onReturnReasonChange(itemId: string, event: Event) {
    const reason = (event.target as HTMLSelectElement).value as ReturnReason;
    const current = this.selectedReturnItems.get(itemId);

    if (reason && current) {
      this.selectedReturnItems.set(itemId, {
        quantity: current.quantity,
        reason,
        description: current.description,
        selectedSize: current.selectedSize
      });
    }
    this.calculateReturnAmounts();
  }

  onReturnDescriptionChange(itemId: string, event: Event) {
    const description = (event.target as HTMLInputElement).value;
    const current = this.selectedReturnItems.get(itemId);

    if (current) {
      this.selectedReturnItems.set(itemId, {
        quantity: current.quantity,
        reason: current.reason,
        description,
        selectedSize: current.selectedSize
      });
    }
  }

  calculateReturnAmounts() {
    if (this.selectedReturnItems.size === 0) {
      this.returnCalculation = null;
      return;
    }

    const returnItems: ReturnItem[] = [];
    
    for (const [itemId, data] of this.selectedReturnItems.entries()) {
      // Find the return item (which may be a broken-down size from a set)
      const returnItem = this.returnItems.find((i: any) => i.id === itemId);
      if (!returnItem) continue;
      
      if (data.quantity > 0 && data.reason) {
        // Find the original order item
        const originalItemId = returnItem.originalItemId || returnItem.id || itemId;
        const orderItem = this.order.items.find((i: any) => 
          (i.id === originalItemId) || (i.productId === originalItemId) || 
          (returnItem.originalItemId && (i.id === returnItem.originalItemId || i.productId === returnItem.originalItemId))
        );
        
        // Use the selected size from the return item (individual size if broken down from set)
        const selectedSize = data.selectedSize || returnItem.selectedSize || null;
        
        // If this was broken down from a set, we need to track which size from the set is being returned
        const isFromSet = returnItem.originalSetSizes && returnItem.originalSetSizes.length > 1;
        
        returnItems.push({
          id: `RET-${Date.now()}-${itemId}`,
          originalOrderId: this.orderId,
          orderItemId: originalItemId, // Use original order item ID
          productId: (orderItem || returnItem).id || (orderItem || returnItem).productId,
          productName: (orderItem || returnItem).name,
          quantity: data.quantity,
          originalQuantity: (orderItem || returnItem).quantity,
          unitPrice: returnItem.unitPrice || (orderItem || returnItem).unitPrice || (orderItem || returnItem).price,
          reason: data.reason,
          reasonDescription: data.description,
          selectedSize: selectedSize,
          // If returning from a set, only include the specific size being returned
          selectedSetSizes: isFromSet && selectedSize ? [selectedSize] : (orderItem?.selectedSetSizes || (selectedSize ? [selectedSize] : [])),
          returnAmount: 0,
          taxAmount: 0,
          subtotal: 0,
          status: 'pending',
          createdAt: Timestamp.now()
        });
      }
    }

    if (returnItems.length === 0) {
      this.returnCalculation = null;
      return;
    }

    // Calculate using service
    this.returnCalculation = this.returnService.calculateReturnAmounts(
      returnItems,
      this.order,
      this.effectivePricingMode
    );
  }

  async processReturn() {
    if (!this.returnCalculation || this.selectedReturnItems.size === 0) {
      this.toast.show('Please select items to return', 'error');
      return;
    }

    if (!this.refundMethod) {
      this.toast.show('Please select refund method', 'error');
      return;
    }

    // Validate all selected items have reason
    for (const [itemId, data] of this.selectedReturnItems.entries()) {
      if (!data.reason) {
        this.toast.show('Please select reason for all items', 'error');
        return;
      }
    }

    try {
      this.processing = true;

      // Get current user ID
      const userId = await this.authService.getCurrentUserId() || 'system';

      // Build return items array
      const returnItems: ReturnItem[] = [];
      for (const [itemId, data] of this.selectedReturnItems.entries()) {
        // Find the return item (which may be a broken-down size from a set)
        const returnItem = this.returnItems.find((i: any) => i.id === itemId);
        if (!returnItem) continue;
        
        // Find the original order item
        const originalItemId = returnItem.originalItemId || returnItem.id || itemId;
        const orderItem = this.order.items.find((i: any) => 
          (i.id === originalItemId) || (i.productId === originalItemId) || 
          (returnItem.originalItemId && (i.id === returnItem.originalItemId || i.productId === returnItem.originalItemId))
        );
        
        if (orderItem || returnItem) {
          // Use the selected size from the return item (individual size if broken down from set)
          const selectedSize = data.selectedSize || returnItem.selectedSize || null;
          
          // If this was broken down from a set, we need to track which size from the set is being returned
          const isFromSet = returnItem.originalSetSizes && returnItem.originalSetSizes.length > 1;
          
          returnItems.push({
            id: `RET-${Date.now()}-${itemId}`,
            originalOrderId: this.orderId,
            orderItemId: originalItemId, // Use original order item ID
            productId: (orderItem || returnItem).id || (orderItem || returnItem).productId,
            productName: (orderItem || returnItem).name,
            quantity: data.quantity,
            originalQuantity: (orderItem || returnItem).quantity,
            unitPrice: returnItem.unitPrice || (orderItem || returnItem).unitPrice || (orderItem || returnItem).price,
            reason: data.reason,
            reasonDescription: data.description,
            selectedSize: selectedSize,
            // If returning from a set, only include the specific size being returned
            selectedSetSizes: isFromSet && selectedSize ? [selectedSize] : (orderItem?.selectedSetSizes || (selectedSize ? [selectedSize] : [])),
            returnAmount: 0,
            taxAmount: 0,
            subtotal: 0,
            status: 'pending',
            createdAt: Timestamp.now()
          });
        }
      }

      const creditNoteId = this.refundMethod === 'credit-note' ? `CN-${Date.now()}` : undefined;

      // Process return
      const result = await this.returnService.processReturn(
        this.storeId,
        this.orderId,
        returnItems,
        this.refundMethod,
        this.refundTransactionId,
        this.returnNotes,
        userId,
        {
          creditNoteId,
          pricingMode: this.effectivePricingMode
        }
      );

      this.toast.show('Return processed successfully', 'success');
      
      // Generate and download return invoice
      const returnEntryId = result?.returnEntryId || `RET-${Date.now()}`;
      await this.downloadReturnInvoice(returnItems, userId, returnEntryId);

      // Generate credit note if applicable
      const issuedCreditNoteId = result?.creditNoteId || creditNoteId;
      if (this.refundMethod === 'credit-note' && issuedCreditNoteId) {
        await this.downloadCreditNote(issuedCreditNoteId, returnItems, returnEntryId);
      }

      if (this.prefillRequestId) {
        await this.markReturnRequestProcessed(returnEntryId, issuedCreditNoteId);
      }

      // Navigate back to orders list
      setTimeout(() => {
        this.router.navigate([`/stores/${this.storeId}/orders/view/${this.orderId}`]);
      }, 1500);

    } catch (error: any) {
      console.error('Error processing return:', error);
      this.toast.show('Error processing return: ' + error.message, 'error');
      this.processing = false;
    }
  }

  cancel() {
    this.router.navigate([`/stores/${this.storeId}/orders/view/${this.orderId}`]);
  }

  isItemSelected(itemId: string): boolean {
    return this.selectedReturnItems.has(itemId);
  }

  getSelectedQuantity(itemId: string): number {
    return this.selectedReturnItems.get(itemId)?.quantity || 0;
  }

  getSelectedReason(itemId: string): ReturnReason | null {
    return this.selectedReturnItems.get(itemId)?.reason || null;
  }

  getSelectedDescription(itemId: string): string {
    return this.selectedReturnItems.get(itemId)?.description || '';
  }

  getSelectedSize(itemId: string): string {
    return this.selectedReturnItems.get(itemId)?.selectedSize || '';
  }

  getAvailableSizes(item: any): string[] {
    // For broken-down set items, return the single size
    if (item.selectedSize && !item.isSet) {
      return [item.selectedSize];
    }
    // For original set items (if any remain), return all sizes
    if (item.selectedSetSizes && item.selectedSetSizes.length > 0) {
      return item.selectedSetSizes;
    }
    if (item.selectedSize) {
      return [item.selectedSize];
    }
    if (item.sizes && Array.isArray(item.sizes)) {
      return item.sizes.map((s: any) => s.label || s);
    }
    return [];
  }

  hasMultipleSizes(item: any): boolean {
    // Broken-down items from sets always have single size
    if (item.selectedSize && !item.isSet && item.originalSetSizes) {
      return false;
    }
    const sizes = this.getAvailableSizes(item);
    return sizes.length > 1;
  }

  canProcessReturn(): boolean {
    return (
      this.returnCalculation !== null &&
      this.selectedReturnItems.size > 0 &&
      this.refundMethod !== '' &&
      !this.processing
    );
  }

  async downloadReturnInvoice(returnItems: ReturnItem[], userId: string, returnId: string): Promise<void> {
    try {
      if (!this.order || !this.returnCalculation) return;

      // Prepare invoice data
      const invoiceData: ReturnInvoiceData = {
        returnId,
        orderId: this.orderId,
        orderNumber: this.order.orderNumber || this.orderId,
        date: new Date(),
        customer: {
          name: this.order.customerName || `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || 'Customer',
          phone: this.order.phone || '',
          email: this.order.email || '',
          address: this.order.address || '',
          city: this.order.city || '',
          state: this.order.state || '',
          pin: this.order.pin || ''
        },
        returnItems: returnItems.map(item => ({
          name: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          reason: item.reason,
          total: item.unitPrice * item.quantity
        })),
        returnSubtotal: this.returnCalculation.subtotal,
        returnTax: this.returnCalculation.tax,
        returnTotal: this.returnCalculation.total,
        refundMethod: this.refundMethod,
        storeName: this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store',
        storeAddress: this.storeProfile?.address || '',
        storePhone: this.storeProfile?.contactNo || '',
        storeEmail: this.storeProfile?.email || ''
      };

      // Download invoice
      await this.returnInvoiceService.downloadReturnInvoice(invoiceData);
    } catch (error: any) {
      console.error('Error generating return invoice:', error);
      // Don't show error to user as return was successful
    }
  }

  async downloadCreditNote(creditNoteId: string, returnItems: ReturnItem[], returnId: string): Promise<void> {
    try {
      if (!this.order || !this.returnCalculation) return;

      const creditNoteData: CreditNoteData = {
        creditNoteId,
        returnId,
        orderId: this.orderId,
        orderNumber: this.order.orderNumber || this.orderId,
        date: new Date(),
        customer: {
          name: this.order.customerName || `${this.order.firstName || ''} ${this.order.lastName || ''}`.trim() || 'Customer',
          phone: this.order.phone || '',
          email: this.order.email || '',
          address: this.order.address || '',
          city: this.order.city || '',
          state: this.order.state || '',
          pin: this.order.pin || ''
        },
        items: returnItems.map(item => ({
          name: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.unitPrice * item.quantity
        })),
        subtotal: this.returnCalculation.subtotal,
        tax: this.returnCalculation.tax,
        total: this.returnCalculation.total,
        reason: this.returnNotes || `Return processed for order #${this.orderId}`,
        notes: this.returnNotes || '',
        storeName: this.storeProfile?.brandName || this.storeCustomisation?.storeName || 'Store',
        storeAddress: this.storeProfile?.address || '',
        storePhone: this.storeProfile?.contactNo || '',
        storeEmail: this.storeProfile?.email || ''
      };

      await this.returnInvoiceService.downloadCreditNote(creditNoteData);
    } catch (error) {
      console.error('Error generating credit note:', error);
    }
  }
}

