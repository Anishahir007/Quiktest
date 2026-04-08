import { Injectable } from '@angular/core';
import { Firestore, doc, getDoc, updateDoc, addDoc, collection, Timestamp, runTransaction } from '@angular/fire/firestore';
import { ReturnItem, ReturnEntry, ReturnCalculation, ReturnReason, CreditNoteEntry } from '../types/return.types';

@Injectable({
  providedIn: 'root'
})
export class ReturnService {
  constructor(private firestore: Firestore) {}

  /**
   * Calculate return amounts for selected items
   */
  calculateReturnAmounts(
    items: ReturnItem[],
    originalOrder: any,
    pricingMode: 'inclusive' | 'exclusive'
  ): ReturnCalculation {
    let returnSubtotal = 0;
    let returnTax = 0;

    const invoiceTotals = originalOrder.invoiceTotalsSnapshot || null;
    const taxSource =
      invoiceTotals?.tax ||
      originalOrder.tax ||
      { cgst: 0, sgst: 0, igst: 0, total: 0 };
    const baseSubtotal = Number(
      invoiceTotals?.subtotal ??
      originalOrder.invoiceTotalsSnapshot?.subtotal ??
      originalOrder.subtotal ??
      0
    );
    const originalDiscount = Number(
      invoiceTotals?.discount ??
      originalOrder.invoiceTotalsSnapshot?.discount ??
      originalOrder.discount ??
      0
    );
    const originalTaxTotal = Number(taxSource.total || 0);
    const originalGrossTotal = Number(
      invoiceTotals?.total ??
      originalOrder.creditNoteAdjustment?.originalTotal ??
      originalOrder.originalTotal ??
      originalOrder.total ??
      baseSubtotal + originalTaxTotal
    );

    // Best-effort fallback to sum of stored order item totals
    const orderItemsTotal = Array.isArray(originalOrder.items)
      ? originalOrder.items.reduce((sum: number, item: any) => {
          const qty = Number(item.quantity ?? 1) || 0;
          const unit = Number(item.unitPrice ?? item.price ?? 0) || 0;
          return sum + unit * qty;
        }, 0)
      : 0;

    const grossItemsTotal = originalGrossTotal > 0
      ? originalGrossTotal
      : baseSubtotal + originalTaxTotal;
    const taxBase =
      pricingMode === 'exclusive'
        ? (baseSubtotal > 0 ? baseSubtotal : orderItemsTotal)
        : (grossItemsTotal > 0 ? grossItemsTotal : orderItemsTotal);

    const taxRatio = taxBase > 0 ? originalTaxTotal / taxBase : 0;

    // Calculate total value of items being returned (before discount)
    let returnItemsTotalBeforeDiscount = 0;
    for (const returnItem of items) {
      const lineTotal = returnItem.unitPrice * returnItem.quantity;
      returnItemsTotalBeforeDiscount += lineTotal;
    }

    // Calculate proportional discount for returned items
    // Discount ratio = returned items value / total order items value
    const orderItemsValueBeforeDiscount = orderItemsTotal > 0 ? orderItemsTotal : taxBase;
    const discountRatio = orderItemsValueBeforeDiscount > 0 
      ? returnItemsTotalBeforeDiscount / orderItemsValueBeforeDiscount 
      : 0;
    const proportionalDiscount = originalDiscount * discountRatio;

    for (const returnItem of items) {
      // Calculate line total
      const lineTotal = returnItem.unitPrice * returnItem.quantity;
      returnSubtotal += lineTotal;

      // Calculate proportional tax for this line
      returnTax += lineTotal * taxRatio;
    }

    // Apply proportional discount to return subtotal
    returnSubtotal = Math.max(0, returnSubtotal - proportionalDiscount);

    // Adjust for pricing mode
    if (pricingMode === 'inclusive') {
      // Tax inclusive: extract tax from total (avoid negative due to rounding)
      returnSubtotal = Math.max(0, returnSubtotal - returnTax);
    }

    const returnTotal = returnSubtotal + returnTax;

    // Split tax into CGST/SGST/IGST proportionally
    const cgstRatio = originalTaxTotal > 0 ? Number(taxSource.cgst || 0) / originalTaxTotal : 0;
    const sgstRatio = originalTaxTotal > 0 ? Number(taxSource.sgst || 0) / originalTaxTotal : 0;
    const igstRatio = originalTaxTotal > 0 ? Number(taxSource.igst || 0) / originalTaxTotal : 0;

    return {
      subtotal: Math.round(returnSubtotal * 100) / 100,
      tax: {
        cgst: Math.round(returnTax * cgstRatio * 100) / 100,
        sgst: Math.round(returnTax * sgstRatio * 100) / 100,
        igst: Math.round(returnTax * igstRatio * 100) / 100,
        total: Math.round(returnTax * 100) / 100
      },
      total: Math.round(returnTotal * 100) / 100,
      discount: Math.round(proportionalDiscount * 100) / 100
    };
  }

  /**
   * Process return and update order
   */
  async processReturn(
    storeId: string,
    orderId: string,
    returnItems: ReturnItem[],
    refundMethod: string,
    refundTransactionId: string,
    notes: string,
    userId: string,
    options?: { creditNoteId?: string; pricingMode?: 'inclusive' | 'exclusive' }
  ): Promise<{ returnEntryId: string; creditNoteId?: string }> {
    const orderRef = doc(this.firestore, `stores/${storeId}/orders/${orderId}`);
    
    return runTransaction(this.firestore, async (transaction) => {
      // ========== PHASE 1: ALL READS FIRST ==========
      
      // 1. Read order document
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order not found');
      }

      const order = orderSnap.data() as any;
      
      // 2. Read all product documents for inventory updates
      const productIds = Array.from(new Set(returnItems.map(item => item.productId)));
      
      // Create product refs map and read all products at once
      const productRefMap = new Map<string, any>();
      const productDataMap = new Map<string, any>();
      
      for (const productId of productIds) {
        const productRef = doc(this.firestore, `stores/${storeId}/products/${productId}`);
        productRefMap.set(productId, productRef);
      }
      
      // Read all products at once - ALL READS MUST COMPLETE BEFORE ANY WRITES
      const productSnaps = await Promise.all(
        Array.from(productRefMap.values()).map(ref => transaction.get(ref))
      );
      
      // Store product data for later use
      const productRefArray = Array.from(productRefMap.values());
      productSnaps.forEach((snap, index) => {
        const productId = productIds[index];
        if (snap.exists()) {
          productDataMap.set(productId, snap.data());
        }
      });

      // ========== PHASE 2: ALL WRITES AFTER READS ==========
      
      const existingReturns = order.returns || [];
      const existingReturnHistory = order.returnHistory || [];
      const existingCreditNotes = order.creditNotes || [];

      // 3. Calculate return amounts
      const pricingMode = options?.pricingMode || this.determinePricingMode(order);
      const calculation = this.calculateReturnAmounts(
        returnItems,
        order,
        pricingMode
      );

      const processedAt = Timestamp.now();

      // 4. Create return entry
      const returnEntry: ReturnEntry = {
        id: `RET-${Date.now()}`,
        returnItems: returnItems.map(item => ({
          ...item,
          status: 'processed' as const,
          processedAt,
          processedBy: userId
        })),
        returnSubtotal: calculation.subtotal,
        returnTax: calculation.tax,
        returnTotal: calculation.total,
        returnDiscount: calculation.discount || 0,
        refundMethod: refundMethod as any,
        refundTransactionId,
        notes,
        processedBy: userId,
        createdAt: processedAt
      };

      let creditNoteEntry: CreditNoteEntry | null = null;
      if (refundMethod === 'credit-note') {
        const creditNoteId = options?.creditNoteId || `CN-${Date.now()}`;
        creditNoteEntry = {
          id: creditNoteId,
          returnId: returnEntry.id,
          orderId,
          orderNumber: order.orderNumber || orderId,
          storeId,
          customerId: order.customerId || order.customer?.id || null,
          customerName: order.customerName || `${order.firstName || ''} ${order.lastName || ''}`.trim() || 'Customer',
          customerPhone: order.phone || '',
          customerEmail: order.email || '',
          amount: calculation.total,
          subtotal: calculation.subtotal,
          tax: calculation.tax,
          items: returnItems.map(item => ({
            productId: item.productId,
            name: item.productName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: item.unitPrice * item.quantity
          })),
          notes,
          status: 'issued',
          issuedBy: userId,
          createdAt: processedAt
        };
      }

      // 5. Update order items - reduce quantities
      const updatedItems = order.items.map((item: any) => {
        const returnItem = returnItems.find(ri => ri.orderItemId === item.id || ri.productId === item.id);
        if (returnItem) {
          const newQuantity = Math.max(0, (item.quantity || 0) - returnItem.quantity);
          return {
            ...item,
            quantity: newQuantity,
            returnedQuantity: (item.returnedQuantity || 0) + returnItem.quantity
          };
        }
        return item;
      });

      // 6. Calculate new order totals
      const newReturnTotal = (order.returnTotal || 0) + calculation.total;
      const newTotal = Math.max(0, order.total - newReturnTotal);
      const newSubtotal = Math.max(0, (order.subtotal || 0) - calculation.subtotal);
      const newTaxTotal = Math.max(0, (order.tax?.total || 0) - calculation.tax.total);

      // 7. Determine return status
      let returnStatus: 'none' | 'partial' | 'full' = 'none';
      let newOrderStatus = order.status; // Keep current status by default
      
      // Normalize current status for comparison (handle case variations)
      const currentStatus = (order.status || '').toLowerCase().trim();
      
      // Determine new order status based on return amount
      if (newTotal <= 0.01) {
        // Fully returned - all items returned
        returnStatus = 'full';
        // Update order status to "Fully Returned" if current status is "Delivered" or "Partially Returned"
        if (currentStatus === 'delivered' || currentStatus === 'partially returned' || currentStatus === 'fully returned') {
          newOrderStatus = 'Fully Returned';
        }
      } else if (newReturnTotal > 0) {
        // Partially returned - some items returned
        returnStatus = 'partial';
        // Update order status to "Partially Returned" if current status is "Delivered"
        if (currentStatus === 'delivered') {
          newOrderStatus = 'Partially Returned';
        }
        // Keep "Partially Returned" if already partially returned
        else if (currentStatus === 'partially returned') {
          newOrderStatus = 'Partially Returned';
        }
        // If currently "Fully Returned" but now partially returned (edge case - some items re-added)
        else if (currentStatus === 'fully returned') {
          newOrderStatus = 'Partially Returned';
        }
      }
      
      console.log(`[Return Service] Current status: "${order.status}", New status: "${newOrderStatus}", Return status: "${returnStatus}"`);

      // 8. Update order document (WRITE)
      // Calculate updated tax breakdown
      const updatedTax = {
        cgst: Math.max(0, (order.tax?.cgst || 0) - calculation.tax.cgst),
        sgst: Math.max(0, (order.tax?.sgst || 0) - calculation.tax.sgst),
        igst: Math.max(0, (order.tax?.igst || 0) - calculation.tax.igst),
        total: newTaxTotal
      };
      
      const timelineEntries = [
        ...(order.timeline || []),
        {
          type: 'return',
          message: `Return processed: ₹${calculation.total.toFixed(2)} via ${refundMethod}`,
          createdAt: processedAt
        }
      ];

      if (creditNoteEntry) {
        timelineEntries.push({
          type: 'credit-note',
          message: `Credit note issued (${creditNoteEntry.id}) for ₹${calculation.total.toFixed(2)}`,
          createdAt: processedAt
        });
      }
      
      // Add status update to timeline if order status is being changed
      if (newOrderStatus !== order.status) {
        timelineEntries.push({
          type: 'status-update',
          message: `Status automatically updated to ${newOrderStatus} due to return`,
          createdAt: processedAt
        });
      }

      const invoiceSnapshot = Array.isArray(order.invoiceItemsSnapshot) && order.invoiceItemsSnapshot.length > 0
        ? order.invoiceItemsSnapshot
        : Array.isArray(order.items) 
          ? order.items.map((item: any) => ({ ...item }))
          : [];
      const invoiceTotalsSnapshot = order.invoiceTotalsSnapshot || {
        subtotal: Number(order.subtotal || 0),
        shipping: Number(order.shipping || 0),
        discount: Number(order.discount || 0),
        tax: {
          cgst: Number(order.tax?.cgst || 0),
          sgst: Number(order.tax?.sgst || 0),
          igst: Number(order.tax?.igst || 0),
          total: Number(order.tax?.total || 0)
        },
        total: Number(order.total || 0),
        payments: Array.isArray(order.payments) ? order.payments.map((p: any) => ({ ...p })) : [],
        pricingMode: order.pricingMode || pricingMode
      };

      const orderUpdates: any = {
        items: updatedItems,
        returns: [...existingReturns, ...returnItems],
        returnHistory: [...existingReturnHistory, returnEntry],
        returnTotal: newReturnTotal,
        returnStatus,
        total: newTotal,
        subtotal: newSubtotal,
        tax: updatedTax,
        creditNotes: creditNoteEntry ? [...existingCreditNotes, creditNoteEntry] : existingCreditNotes,
        timeline: timelineEntries,
        invoiceItemsSnapshot: invoiceSnapshot,
        invoiceTotalsSnapshot
      };
      
      // Update order status if return status changed (case-insensitive comparison)
      const currentStatusLower = (order.status || '').toLowerCase().trim();
      const newStatusLower = (newOrderStatus || '').toLowerCase().trim();
      
      // Always update status if it's different (case-insensitive) OR if there's a return
      // This ensures status is updated even if there are case mismatches
      if (newStatusLower !== currentStatusLower || returnStatus !== 'none') {
        orderUpdates.status = newOrderStatus;
        console.log(`[Return Service] ✅ Updating order status from "${order.status}" to "${newOrderStatus}" (Return status: ${returnStatus})`);
      } else {
        console.log(`[Return Service] ⚠️ Status unchanged: "${order.status}" (Return status: ${returnStatus})`);
      }
      
      transaction.update(orderRef, orderUpdates);

      if (creditNoteEntry) {
        const creditNoteRef = doc(this.firestore, `stores/${storeId}/creditNotes/${creditNoteEntry.id}`);
        transaction.set(creditNoteRef, {
          ...creditNoteEntry,
          status: 'issued',
          redeemedAmount: 0,
          remainingAmount: Number(creditNoteEntry.amount || 0),
          usedPercent: 0,
          usageHistory: [],
          redeemedAt: null,
          redeemedOrderId: null,
          redeemedOrderNumber: null,
          redeemedBy: null,
          redeemedByName: null
        });
      }

      // 9. Update inventory for each returned product (WRITES)
      // Group returns by productId and size for size-based inventory updates
      const returnsByProductAndSize = new Map<string, Map<string, number>>(); // productId -> size -> quantity
      const totalQuantityByProduct = new Map<string, number>(); // productId -> total quantity
      
      for (const returnItem of returnItems) {
        const productId = returnItem.productId;
        
        // Use selected size from return item (user selected during return)
        // Fallback to order item size if not specified
        const orderItem = order.items.find((item: any) => 
          item.id === returnItem.orderItemId || item.productId === returnItem.productId
        );
        
        // Priority: returnItem.selectedSize > orderItem.selectedSize > orderItem.selectedSetSizes[0]
        const size = returnItem.selectedSize || 
                     orderItem?.selectedSize || 
                     orderItem?.selectedSetSizes?.[0] || 
                     returnItem.selectedSetSizes?.[0] || 
                     null;
        
        // Track total quantity per product
        const currentTotal = totalQuantityByProduct.get(productId) || 0;
        totalQuantityByProduct.set(productId, currentTotal + returnItem.quantity);
        
        // Track quantity per product and size (if size exists)
        if (size) {
          if (!returnsByProductAndSize.has(productId)) {
            returnsByProductAndSize.set(productId, new Map());
          }
          const sizeMap = returnsByProductAndSize.get(productId)!;
          const currentSizeQty = sizeMap.get(size) || 0;
          sizeMap.set(size, currentSizeQty + returnItem.quantity);
        }
      }
      
      // Update each product
      for (const [productId, totalQuantity] of totalQuantityByProduct.entries()) {
        const productRef = productRefMap.get(productId);
        const productData = productDataMap.get(productId);
        
        if (productRef && productData) {
          const currentInventory = Number(productData.totalInventory) || 0;
          const newInventory = currentInventory + totalQuantity;
          
          const updatePayload: any = {
            totalInventory: newInventory,
            updatedAt: Timestamp.now()
          };
          
          // Update size-based inventory if sizes exist and we have size-specific returns
          const sizeMap = returnsByProductAndSize.get(productId);
          if (sizeMap && Array.isArray(productData.sizes) && productData.sizes.length > 0) {
            const updatedSizes = productData.sizes.map((sizeObj: any) => {
              const sizeLabel = sizeObj.label || sizeObj;
              const returnQty = sizeMap.get(sizeLabel) || 0;
              if (returnQty > 0) {
                // Increase inventory for this size
                const currentSizeInventory = Number(sizeObj.inventory) || 0;
                return {
                  ...sizeObj,
                  inventory: currentSizeInventory + returnQty
                };
              }
              return sizeObj;
            });
            updatePayload.sizes = updatedSizes;
          }
          
          transaction.update(productRef, updatePayload);
        }
      }
      return {
        returnEntryId: returnEntry.id,
        creditNoteId: creditNoteEntry?.id || undefined
      };
    });
  }

  determinePricingMode(
    order: any,
    fallback: 'inclusive' | 'exclusive' = 'inclusive'
  ): 'inclusive' | 'exclusive' {
    const snapshot = order?.invoiceTotalsSnapshot || null;
    const explicitSnapshot = snapshot?.pricingMode as 'inclusive' | 'exclusive' | undefined;
    const explicit = (order?.pricingMode as 'inclusive' | 'exclusive' | undefined) || explicitSnapshot;

    const taxTotal = Number(snapshot?.tax?.total ?? order?.tax?.total ?? 0);
    const shipping = Number(snapshot?.shipping ?? order?.shipping ?? 0);
    const discount = Number(snapshot?.discount ?? order?.discount ?? 0);
    const recordedTotal = Number(snapshot?.total ?? order?.total ?? 0);

    const sourceItems = Array.isArray(order?.invoiceItemsSnapshot) && order.invoiceItemsSnapshot.length
      ? order.invoiceItemsSnapshot
      : order?.items;

    const itemsTotal = Array.isArray(sourceItems)
      ? sourceItems.reduce((sum: number, item: any) => {
          const qty = Number(item.quantity ?? 1) || 0;
          const price = Number(item.unitPrice ?? item.price ?? 0) || 0;
          return sum + price * qty;
        }, 0)
      : 0;

    if (itemsTotal > 0 && recordedTotal > 0) {
      const netAfterDiscount = Math.max(0, itemsTotal - discount);
      const exclusiveEstimate = netAfterDiscount + shipping + taxTotal;
      const inclusiveEstimate = netAfterDiscount + shipping;
      const tolerance = 0.5;

      const exclusiveDiff = Math.abs(exclusiveEstimate - recordedTotal);
      const inclusiveDiff = Math.abs(inclusiveEstimate - recordedTotal);

      if (exclusiveDiff + tolerance < inclusiveDiff) {
        return 'exclusive';
      }
      if (inclusiveDiff + tolerance < exclusiveDiff) {
        return 'inclusive';
      }
    }

    if (explicit) {
      return explicit;
    }

    return fallback;
  }

  /**
   * Get return reasons list
   */
  getReturnReasons(): { value: ReturnReason; label: string }[] {
    return [
      { value: 'defective', label: 'Defective Product' },
      { value: 'wrong-item', label: 'Wrong Item Received' },
      { value: 'damaged', label: 'Damaged During Shipping' },
      { value: 'not-as-described', label: 'Not As Described' },
      { value: 'size-issue', label: 'Size Issue' },
      { value: 'color-issue', label: 'Color Issue' },
      { value: 'quality-issue', label: 'Quality Issue' },
      { value: 'customer-request', label: 'Customer Request' },
      { value: 'other', label: 'Other' }
    ];
  }
}

