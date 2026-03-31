import { Injectable } from '@angular/core';
import {
  Firestore,
  doc,
  getDoc,
  updateDoc,
  addDoc,
  collection,
  Timestamp,
  runTransaction,
  query,
  where,
  getDocs,
  orderBy,
  limit
} from '@angular/fire/firestore';

export interface PurchaseReturnItem {
  productId: string;
  productName: string;
  sku?: string;
  size?: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  reason?: string;
  condition?: 'damaged' | 'defective' | 'wrong-item' | 'excess' | 'other';
}

export interface PurchaseReturnEntry {
  id?: string;
  storeId: string;
  purchaseId: string;
  vendorId: string;
  vendorName: string;
  vendorGstin?: string; // For GST reporting (GSTR-2A)
  agentId?: string;
  agentName?: string;
  
  // Return Details
  returnNumber: string;
  returnDate: Timestamp;
  originalPurchaseDate?: Timestamp;
  originalInvoiceNo?: string;
  
  // Items
  items: PurchaseReturnItem[];
  
  // Amounts
  subtotal: number;
  tax?: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  total: number;
  
  // Adjustments
  restockingFee?: number;
  transportCharges?: number;
  netRefundAmount: number;
  
  // Status
  status: 'pending' | 'approved' | 'completed' | 'rejected';
  approvedBy?: string;
  approvedAt?: Timestamp;
  
  // Debit Note
  debitNoteNumber?: string;
  debitNoteGenerated?: boolean;
  debitNoteGeneratedAt?: Timestamp;
  
  // Notes
  notes?: string;
  internalNotes?: string;
  
  // Refund Details
  refundMethod?: 'credit' | 'cash' | 'bank-transfer' | 'adjustment';
  refundStatus?: 'pending' | 'processed' | 'completed';
  refundDate?: Timestamp;
  refundReference?: string;
  
  // Timestamps
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy?: string;
  updatedBy?: string;
}

export interface PurchaseReturnCalculation {
  subtotal: number;
  tax: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  restockingFee: number;
  transportCharges: number;
  netRefundAmount: number;
  total: number;
}

export const PURCHASE_RETURN_REASONS = [
  { value: 'damaged', label: 'Damaged Goods' },
  { value: 'defective', label: 'Defective/Quality Issues' },
  { value: 'wrong-item', label: 'Wrong Item Received' },
  { value: 'excess', label: 'Excess Quantity' },
  { value: 'not-as-described', label: 'Not as Described' },
  { value: 'expired', label: 'Expired/Near Expiry' },
  { value: 'cancel-order', label: 'Order Cancellation' },
  { value: 'other', label: 'Other' }
];

@Injectable({
  providedIn: 'root'
})
export class PurchaseReturnService {
  constructor(private firestore: Firestore) {}

  /**
   * Calculate return amounts for selected items
   */
  calculatePurchaseReturnAmounts(
    items: PurchaseReturnItem[],
    originalPurchase: any,
    restockingFeePercent: number = 0,
    transportCharges: number = 0
  ): PurchaseReturnCalculation {
    let subtotal = 0;
    let taxCgst = 0;
    let taxSgst = 0;
    let taxIgst = 0;

    // Get original purchase tax structure
    const originalTax = originalPurchase.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
    const originalSubtotal = Number(originalPurchase.subtotal || 0);
    const originalTaxTotal = Number(originalTax.total || 0);

    console.log('📊 Purchase Return Tax Calculation:', {
      originalSubtotal,
      originalTax,
      originalTaxTotal
    });

    // Calculate tax ratio from original purchase
    let taxRatio = originalSubtotal > 0 ? originalTaxTotal / originalSubtotal : 0;
    let cgstRatio = originalSubtotal > 0 ? Number(originalTax.cgst || 0) / originalSubtotal : 0;
    let sgstRatio = originalSubtotal > 0 ? Number(originalTax.sgst || 0) / originalSubtotal : 0;
    let igstRatio = originalSubtotal > 0 ? Number(originalTax.igst || 0) / originalSubtotal : 0;

    // ⚠️ FALLBACK: If original purchase has NO tax, assume 12% GST (standard garment rate)
    // This happens when old purchases were created without tax calculation
    if (originalTaxTotal === 0 || taxRatio === 0) {
      console.warn('⚠️ Original purchase has no tax! Using fallback 12% GST (6% CGST + 6% SGST)');
      
      // Standard GST rate for garments: 12% (6% CGST + 6% SGST for intra-state)
      // If you need inter-state, use 12% IGST instead
      cgstRatio = 0.06; // 6% CGST
      sgstRatio = 0.06; // 6% SGST
      igstRatio = 0;    // 0% IGST (intra-state by default)
      taxRatio = 0.12;  // Total 12%
      
      // Alternative: If inter-state, use IGST
      // cgstRatio = 0;
      // sgstRatio = 0;
      // igstRatio = 0.12;
    }

    // Calculate totals for return items
    for (const item of items) {
      const lineTotal = item.unitCost * item.quantity;
      subtotal += lineTotal;

      // Proportional tax split
      taxCgst += lineTotal * cgstRatio;
      taxSgst += lineTotal * sgstRatio;
      taxIgst += lineTotal * igstRatio;
    }

    const totalTax = taxCgst + taxSgst + taxIgst;
    const grossTotal = subtotal + totalTax;

    console.log('💰 Calculated Return Tax:', {
      subtotal,
      cgst: taxCgst,
      sgst: taxSgst,
      igst: taxIgst,
      totalTax,
      grossTotal
    });

    // Calculate fees
    const restockingFee = (grossTotal * restockingFeePercent) / 100;
    const netRefundAmount = grossTotal - restockingFee + transportCharges;

    return {
      subtotal: this.round2(subtotal),
      tax: {
        cgst: this.round2(taxCgst),
        sgst: this.round2(taxSgst),
        igst: this.round2(taxIgst),
        total: this.round2(totalTax)
      },
      restockingFee: this.round2(restockingFee),
      transportCharges: this.round2(transportCharges),
      netRefundAmount: this.round2(netRefundAmount),
      total: this.round2(grossTotal)
    };
  }

  /**
   * Generate unique return number
   */
  async generateReturnNumber(storeId: string): Promise<string> {
    const today = new Date();
    const year = today.getFullYear().toString().slice(-2);
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    
    // Query for returns in current month
    const returnsRef = collection(this.firestore, `stores/${storeId}/purchase-returns`);
    const q = query(
      returnsRef,
      where('returnDate', '>=', Timestamp.fromDate(new Date(today.getFullYear(), today.getMonth(), 1))),
      orderBy('returnDate', 'desc'),
      limit(1)
    );

    const snapshot = await getDocs(q);
    let sequence = 1;

    if (!snapshot.empty) {
      const lastReturn = snapshot.docs[0].data();
      const lastNumber = lastReturn['returnNumber'] || '';
      const match = lastNumber.match(/PR(\d{2})(\d{2})-(\d+)$/);
      if (match && match[1] === year && match[2] === month) {
        sequence = parseInt(match[3]) + 1;
      }
    }

    return `PR${year}${month}-${sequence.toString().padStart(4, '0')}`;
  }

  /**
   * Generate debit note number
   */
  async generateDebitNoteNumber(storeId: string): Promise<string> {
    const today = new Date();
    const year = today.getFullYear().toString();
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    
    // Simple incremental debit note number
    const returnsRef = collection(this.firestore, `stores/${storeId}/purchase-returns`);
    const q = query(
      returnsRef,
      where('debitNoteGenerated', '==', true),
      orderBy('debitNoteGeneratedAt', 'desc'),
      limit(1)
    );

    const snapshot = await getDocs(q);
    let sequence = 1;

    if (!snapshot.empty) {
      const lastReturn = snapshot.docs[0].data();
      const lastNumber = lastReturn['debitNoteNumber'] || '';
      const match = lastNumber.match(/DN\/(\d{4})\/(\d{2})-(\d+)$/);
      if (match && match[1] === year && match[2] === month) {
        sequence = parseInt(match[3]) + 1;
      }
    }

    return `DN/${year}/${month}-${sequence.toString().padStart(4, '0')}`;
  }

  /**
   * Create purchase return (inventory will be updated on approval)
   */
  async createPurchaseReturn(
    storeId: string,
    returnData: Partial<PurchaseReturnEntry>
  ): Promise<string> {
    // Get original purchase first (outside transaction)
    const purchaseRef = doc(this.firestore, `stores/${storeId}/purchases/${returnData.purchaseId}`);
    const purchaseSnap = await getDoc(purchaseRef);

    if (!purchaseSnap.exists()) {
      throw new Error('Original purchase not found');
    }

    const purchase = purchaseSnap.data();

    // Fetch vendor GSTIN for GST reporting (GSTR-2A)
    let vendorGstin = '';
    const vendorId = returnData.vendorId || purchase['vendorId'];
    if (vendorId && vendorId !== 'Unknown') {
      try {
        const vendorRef = doc(this.firestore, `stores/${storeId}/vendors/${vendorId}`);
        const vendorSnap = await getDoc(vendorRef);
        if (vendorSnap.exists()) {
          vendorGstin = vendorSnap.data()['gstin'] || '';
        }
      } catch (err) {
        console.warn('Could not fetch vendor GSTIN:', err);
      }
    }

    // Generate return number
    const returnNumber = await this.generateReturnNumber(storeId);

    // Create return entry - ensure no undefined values
    const returnEntry: any = {
      storeId,
      purchaseId: returnData.purchaseId!,
      vendorId: vendorId || 'Unknown',
      vendorName: returnData.vendorName || purchase['vendorName'] || 'Unknown Vendor',
      returnNumber,
      returnDate: Timestamp.now(),
      items: returnData.items || [],
      subtotal: returnData.subtotal || 0,
      total: returnData.total || 0,
      restockingFee: returnData.restockingFee || 0,
      transportCharges: returnData.transportCharges || 0,
      netRefundAmount: returnData.netRefundAmount || 0,
      status: returnData.status || 'pending',
      refundMethod: returnData.refundMethod || 'adjustment',
      refundStatus: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    };

    // Add vendor GSTIN if available (for GST reporting)
    if (vendorGstin) {
      returnEntry.vendorGstin = vendorGstin;
    }

    // Add optional fields only if they have valid values
    if (purchase['invoiceDate']) {
      returnEntry.originalPurchaseDate = purchase['invoiceDate'];
    } else if (purchase['createdAt']) {
      returnEntry.originalPurchaseDate = purchase['createdAt'];
    }

    if (purchase['invoiceNo']) {
      returnEntry.originalInvoiceNo = purchase['invoiceNo'];
    } else if (returnData.purchaseId) {
      returnEntry.originalInvoiceNo = returnData.purchaseId;
    }

    if (returnData.agentId) returnEntry.agentId = returnData.agentId;
    if (returnData.agentName) returnEntry.agentName = returnData.agentName;
    if (returnData.tax) returnEntry.tax = returnData.tax;
    if (returnData.notes) returnEntry.notes = returnData.notes;
    if (returnData.internalNotes) returnEntry.internalNotes = returnData.internalNotes;
    if (returnData.createdBy) returnEntry.createdBy = returnData.createdBy;

    // Add return to Firestore (outside transaction)
    const returnsRef = collection(this.firestore, `stores/${storeId}/purchase-returns`);
    const returnDocRef = await addDoc(returnsRef, returnEntry);

    // Update purchase document with return reference
    const purchaseReturns = purchase['returns'] || [];
    purchaseReturns.push({
      returnId: returnDocRef.id,
      returnNumber,
      returnDate: Timestamp.now(),
      amount: returnEntry.netRefundAmount
    });

    await updateDoc(purchaseRef, {
      returns: purchaseReturns,
      hasReturns: true,
      updatedAt: Timestamp.now()
    });

    console.log(`✅ Purchase return ${returnNumber} created. Inventory will be updated upon approval.`);

    return returnDocRef.id;
  }

  /**
   * Update purchase return
   */
  async updatePurchaseReturn(
    storeId: string,
    returnId: string,
    updates: Partial<PurchaseReturnEntry>
  ): Promise<void> {
    const returnRef = doc(this.firestore, `stores/${storeId}/purchase-returns/${returnId}`);
    
    await updateDoc(returnRef, {
      ...updates,
      updatedAt: Timestamp.now()
    });
  }

  /**
   * Approve purchase return and update inventory
   */
  async approvePurchaseReturn(
    storeId: string,
    returnId: string,
    approvedBy: string
  ): Promise<void> {
    console.log('🚀 Starting approval process for return:', returnId);
    
    // Get return details
    const returnRef = doc(this.firestore, `stores/${storeId}/purchase-returns/${returnId}`);
    const returnSnap = await getDoc(returnRef);

    if (!returnSnap.exists()) {
      throw new Error('Purchase return not found');
    }

    const returnData = returnSnap.data() as PurchaseReturnEntry;
    console.log('📋 Return Data:', {
      returnNumber: returnData.returnNumber,
      status: returnData.status,
      itemCount: returnData.items.length,
      items: returnData.items.map(i => `${i.productName} (${i.size}): ${i.quantity}`)
    });

    // Update return status and inventory in a transaction
    await runTransaction(this.firestore, async (transaction) => {
      console.log('🔄 Transaction started');
      
      // STEP 1: READ all products first
      const productReads: Array<{ ref: any; snap: any; item: any }> = [];
      
      for (const item of returnData.items) {
        const productRef = doc(this.firestore, `stores/${storeId}/products/${item.productId}`);
        const productSnap = await transaction.get(productRef);
        console.log(`📖 Reading product ${item.productId}:`, {
          exists: productSnap.exists(),
          productName: item.productName,
          size: item.size,
          returnQty: item.quantity
        });
        productReads.push({ ref: productRef, snap: productSnap, item });
      }

      // STEP 2: WRITE - Update return status
      console.log('✏️ Updating return status to approved');
      transaction.update(returnRef, {
        status: 'approved',
        approvedBy,
        approvedAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });

      // STEP 3: WRITE - Update inventory (reduce stock from sizes array)
      console.log('📦 Starting inventory updates...');
      for (const { ref, snap, item } of productReads) {
        if (snap.exists()) {
          const product = snap.data();
          console.log(`🔍 Product ${item.productId} structure:`, {
            hasSizes: !!product['sizes'],
            sizesArray: product['sizes'],
            totalInventory: product['totalInventory']
          });
          
          // Products use sizes[] array with inventory field
          if (product['sizes'] && Array.isArray(product['sizes'])) {
            const sizes = [...product['sizes']];
            console.log(`  Current sizes:`, JSON.stringify(sizes));
            
            const sizeIndex = sizes.findIndex((s: any) => s.label === item.size);
            console.log(`  Looking for size "${item.size}", found at index: ${sizeIndex}`);
            
            if (sizeIndex !== -1) {
              const currentInventory = Number(sizes[sizeIndex].inventory || 0);
              const newInventory = Math.max(0, currentInventory - item.quantity);
              sizes[sizeIndex].inventory = newInventory;
              
              console.log(`  ✅ UPDATING: ${item.productName} (${item.size})`);
              console.log(`     Before: ${currentInventory}`);
              console.log(`     Reduce by: ${item.quantity}`);
              console.log(`     After: ${newInventory}`);
              console.log(`     New sizes:`, JSON.stringify(sizes));
              
              // Calculate new total inventory
              const newTotalInventory = sizes.reduce((sum: number, s: any) => sum + Number(s.inventory || 0), 0);
              console.log(`     Total inventory: ${product['totalInventory']} → ${newTotalInventory}`);
              
              transaction.update(ref, {
                sizes: sizes,
                totalInventory: newTotalInventory,
                updatedAt: Timestamp.now()
              });
              
              console.log(`📦 ✅ Inventory Update SUCCESS: ${item.productName} (${item.size}) - Inventory: ${currentInventory} → ${newInventory} (reduced by ${item.quantity})`);
            } else {
              console.error(`❌ Size ${item.size} not found in product ${item.productName}`);
              console.error(`   Available sizes:`, sizes.map((s: any) => s.label).join(', '));
            }
          } else {
            // Fallback: Use simple stock/totalInventory field
            console.log(`  Using fallback totalInventory field`);
            const currentInventory = Number(product['totalInventory'] || product['stock'] || 0);
            const newInventory = Math.max(0, currentInventory - item.quantity);

            console.log(`  ✅ UPDATING totalInventory: ${currentInventory} → ${newInventory}`);
            
            transaction.update(ref, {
              totalInventory: newInventory,
              stock: newInventory, // Update both for compatibility
              updatedAt: Timestamp.now()
            });

            console.log(`📦 ✅ Inventory Update SUCCESS: ${item.productName} - Inventory: ${currentInventory} → ${newInventory} (reduced by ${item.quantity})`);
          }
        } else {
          console.error(`❌ Product ${item.productId} not found!`);
        }
      }
      
      console.log('✅ Transaction complete - all writes done');
    });
    
    console.log('🎉 Approval process completed successfully');
  }

  /**
   * Complete purchase return (final step after approval)
   */
  async completePurchaseReturn(
    storeId: string,
    returnId: string
  ): Promise<void> {
    const returnRef = doc(this.firestore, `stores/${storeId}/purchase-returns/${returnId}`);
    const returnSnap = await getDoc(returnRef);

    if (!returnSnap.exists()) {
      throw new Error('Purchase return not found');
    }

    const returnData = returnSnap.data() as PurchaseReturnEntry;

    if (returnData.status !== 'approved') {
      throw new Error('Purchase return must be approved before completing');
    }

    // Update return status to completed
    await updateDoc(returnRef, {
      status: 'completed',
      refundStatus: 'completed',
      refundDate: Timestamp.now(),
      updatedAt: Timestamp.now()
    });

    console.log(`✅ Purchase return ${returnData.returnNumber} marked as completed`);
  }

  /**
   * Generate debit note
   */
  async generateDebitNote(
    storeId: string,
    returnId: string
  ): Promise<string> {
    const returnRef = doc(this.firestore, `stores/${storeId}/purchase-returns/${returnId}`);
    const returnSnap = await getDoc(returnRef);

    if (!returnSnap.exists()) {
      throw new Error('Purchase return not found');
    }

    const returnData = returnSnap.data() as PurchaseReturnEntry;

    if (returnData.debitNoteGenerated) {
      return returnData.debitNoteNumber || '';
    }

    // Generate debit note number
    const debitNoteNumber = await this.generateDebitNoteNumber(storeId);

    // Update return with debit note info and mark as completed
    await updateDoc(returnRef, {
      debitNoteNumber,
      debitNoteGenerated: true,
      debitNoteGeneratedAt: Timestamp.now(),
      status: 'completed', // Automatically complete when debit note is generated
      refundStatus: 'completed',
      refundDate: Timestamp.now(),
      updatedAt: Timestamp.now()
    });

    console.log(`✅ Debit note ${debitNoteNumber} generated and return marked as completed`);

    return debitNoteNumber;
  }

  /**
   * Get purchase return by ID
   */
  async getPurchaseReturn(storeId: string, returnId: string): Promise<PurchaseReturnEntry | null> {
    const returnRef = doc(this.firestore, `stores/${storeId}/purchase-returns/${returnId}`);
    const returnSnap = await getDoc(returnRef);

    if (!returnSnap.exists()) {
      return null;
    }

    return { id: returnSnap.id, ...returnSnap.data() } as PurchaseReturnEntry;
  }

  /**
   * Get all returns for a specific purchase
   */
  async getPurchaseReturns(storeId: string, purchaseId: string): Promise<PurchaseReturnEntry[]> {
    const returnsRef = collection(this.firestore, `stores/${storeId}/purchase-returns`);
    const q = query(
      returnsRef,
      where('purchaseId', '==', purchaseId)
    );

    const snapshot = await getDocs(q);
    
    // Filter non-rejected returns in memory (to avoid complex index)
    return snapshot.docs
      .map(doc => ({ id: doc.id, ...doc.data() } as PurchaseReturnEntry))
      .filter(r => r.status !== 'rejected')
      .sort((a, b) => (b.returnDate?.toMillis() || 0) - (a.returnDate?.toMillis() || 0));
  }

  /**
   * Calculate already returned quantities for a purchase
   * Returns a map: productId_size -> total returned quantity
   */
  async getReturnedQuantities(storeId: string, purchaseId: string): Promise<Map<string, number>> {
    const returns = await this.getPurchaseReturns(storeId, purchaseId);
    const returnedQtyMap = new Map<string, number>();

    console.log(`📋 Found ${returns.length} existing returns for purchase ${purchaseId}`);

    for (const returnEntry of returns) {
      console.log(`  Return ${returnEntry.returnNumber} - Status: ${returnEntry.status}`);
      
      // Only count non-rejected returns
      if (returnEntry.status !== 'rejected') {
        for (const item of returnEntry.items) {
          const key = `${item.productId}_${item.size || 'no-size'}`;
          const currentQty = returnedQtyMap.get(key) || 0;
          const newQty = currentQty + item.quantity;
          returnedQtyMap.set(key, newQty);
          
          console.log(`    ➕ ${item.productName} (${item.size}): +${item.quantity} = ${newQty} total returned`);
        }
      }
    }

    return returnedQtyMap;
  }

  private round2(num: number): number {
    return Math.round(num * 100) / 100;
  }
}
