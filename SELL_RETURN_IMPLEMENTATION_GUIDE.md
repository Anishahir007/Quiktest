# Sell Return Functionality - Complete Implementation Guide

## 📋 Overview

Sell Return functionality allows customers/staff to return products from an order with specific reasons (defective, wrong item, damaged, etc.). The system will:
- Track returned items with reasons
- Calculate return amounts (partial or full)
- Update inventory automatically
- Generate return receipts/invoices
- Maintain return history

---

## 🎯 Use Case Example

**Scenario:** 
- Customer bought items worth ₹2,000
- 100 worth items are defective/wrong/damaged
- User can return those specific items with reason
- System calculates return amount including tax adjustments
- Inventory is updated automatically

---

## 📊 Data Structure Changes

### 1. Order Document Structure (Firestore)

#### Existing Order Structure:
```typescript
stores/{storeId}/orders/{orderId}
{
  id: string;
  orderNumber: string;
  items: OrderItem[];
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  shipping: number;
  total: number;
  status: string;
  createdAt: Timestamp;
  // ... other fields
}
```

#### New Fields to Add:
```typescript
{
  // ... existing fields
  returns?: ReturnItem[];        // Array of returned items
  returnTotal?: number;          // Total return amount
  returnStatus?: 'none' | 'partial' | 'full';  // Return status
  returnHistory?: ReturnEntry[]; // Return transactions
}
```

### 2. Return Item Structure

```typescript
interface ReturnItem {
  id: string;                    // Unique return ID
  originalOrderId: string;       // Reference to original order
  orderItemId: string;           // ID of the item in order.items[]
  productId: string;             // Product ID
  productName: string;           // Product name
  quantity: number;              // Quantity being returned
  originalQuantity: number;      // Original quantity ordered
  unitPrice: number;             // Unit price at time of purchase
  reason: ReturnReason;          // Reason for return
  reasonDescription?: string;    // Additional description
  returnAmount: number;          // Calculated return amount
  taxAmount: number;             // Tax amount for returned items
  subtotal: number;              // Subtotal for returned items
  status: 'pending' | 'approved' | 'rejected' | 'processed';
  createdAt: Timestamp;
  processedAt?: Timestamp;
  processedBy?: string;          // User ID who processed
}
```

### 3. Return Reason Enum

```typescript
type ReturnReason = 
  | 'defective'
  | 'wrong-item'
  | 'damaged'
  | 'not-as-described'
  | 'size-issue'
  | 'color-issue'
  | 'quality-issue'
  | 'customer-request'
  | 'other';
```

### 4. Return Entry (Transaction History)

```typescript
interface ReturnEntry {
  id: string;
  returnItems: ReturnItem[];
  returnSubtotal: number;
  returnTax: number;
  returnTotal: number;
  refundMethod: 'cash' | 'card' | 'upi' | 'wallet' | 'credit-note';
  refundTransactionId?: string;
  notes?: string;
  processedBy: string;
  createdAt: Timestamp;
}
```

### 5. New Collection: Returns (Optional - for better tracking)

```typescript
stores/{storeId}/returns/{returnId}
{
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  items: ReturnItem[];
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  total: number;
  refundMethod: string;
  status: string;
  createdAt: Timestamp;
  processedAt?: Timestamp;
}
```

---

## 🎨 UI Components Required

### 1. Return Button (View Order Page)
- Location: `src/app/store/orders/orders/view-order/view-order.component.html`
- Position: Next to "Print Invoice" button
- Visibility: Only if order status is "Delivered" or "Fulfilled"
- Button Text: "Return Items" / "Return Products"

### 2. Return Items Modal/Page
**Option A: Modal (Recommended)**
- Opens as a modal from View Order page
- Shows list of order items
- Allows selection of items to return with quantity and reason

**Option B: Separate Page**
- Route: `/stores/{slug}/orders/return/{orderId}`
- Dedicated page for return process

### 3. Return Items Interface
- Checkbox/selection for each item
- Quantity selector (cannot exceed ordered quantity)
- Reason dropdown with options
- Optional description textarea
- Return amount preview

### 4. Return Summary
- Total items being returned
- Return subtotal
- Return tax (proportional)
- Return total amount
- Refund method selection

### 5. Return History Section
- Display in View Order page
- Shows all return transactions for the order
- Return receipt download button

---

## 📝 Step-by-Step Implementation

### Phase 1: Data Model & Types

#### Step 1.1: Create Types File
**File:** `src/app/store/orders/types/return.types.ts`

```typescript
export type ReturnReason = 
  | 'defective'
  | 'wrong-item'
  | 'damaged'
  | 'not-as-described'
  | 'size-issue'
  | 'color-issue'
  | 'quality-issue'
  | 'customer-request'
  | 'other';

export interface ReturnItem {
  id: string;
  originalOrderId: string;
  orderItemId: string;
  productId: string;
  productName: string;
  quantity: number;
  originalQuantity: number;
  unitPrice: number;
  reason: ReturnReason;
  reasonDescription?: string;
  returnAmount: number;
  taxAmount: number;
  subtotal: number;
  status: 'pending' | 'approved' | 'rejected' | 'processed';
  createdAt: any; // Timestamp
  processedAt?: any; // Timestamp
  processedBy?: string;
}

export interface ReturnEntry {
  id: string;
  returnItems: ReturnItem[];
  returnSubtotal: number;
  returnTax: { cgst: number; sgst: number; igst: number; total: number };
  returnTotal: number;
  refundMethod: 'cash' | 'card' | 'upi' | 'wallet' | 'credit-note';
  refundTransactionId?: string;
  notes?: string;
  processedBy: string;
  createdAt: any; // Timestamp
}

export interface ReturnCalculation {
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  total: number;
}
```

---

### Phase 2: Return Service

#### Step 2.1: Create Return Service
**File:** `src/app/store/orders/services/return.service.ts`

```typescript
import { Injectable } from '@angular/core';
import { Firestore, doc, getDoc, updateDoc, addDoc, collection, Timestamp, runTransaction } from '@angular/fire/firestore';
import { ReturnItem, ReturnEntry, ReturnCalculation, ReturnReason } from '../types/return.types';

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

    // Get original order tax breakdown
    const originalTax = originalOrder.tax || { cgst: 0, sgst: 0, igst: 0, total: 0 };
    const originalSubtotal = originalOrder.subtotal || 0;
    const originalTotal = originalOrder.total || 0;

    // Calculate proportional tax
    const taxRatio = originalTotal > 0 ? originalTax.total / originalTotal : 0;

    for (const returnItem of items) {
      // Calculate line total
      const lineTotal = returnItem.unitPrice * returnItem.quantity;
      returnSubtotal += lineTotal;

      // Calculate proportional tax for this line
      if (pricingMode === 'inclusive') {
        // Tax inclusive: extract tax
        const lineTaxRatio = originalTax.total / originalTotal;
        returnTax += lineTotal * lineTaxRatio;
      } else {
        // Tax exclusive: calculate tax
        // Use original tax rate for consistency
        const lineTaxRatio = originalTax.total / originalTotal;
        returnTax += lineTotal * lineTaxRatio;
      }
    }

    // Adjust for pricing mode
    if (pricingMode === 'inclusive') {
      returnSubtotal = returnSubtotal - returnTax;
    }

    const returnTotal = returnSubtotal + returnTax;

    // Split tax into CGST/SGST/IGST proportionally
    const cgstRatio = originalTax.total > 0 ? originalTax.cgst / originalTax.total : 0;
    const sgstRatio = originalTax.total > 0 ? originalTax.sgst / originalTax.total : 0;
    const igstRatio = originalTax.total > 0 ? originalTax.igst / originalTax.total : 0;

    return {
      subtotal: Math.round(returnSubtotal * 100) / 100,
      tax: {
        cgst: Math.round(returnTax * cgstRatio * 100) / 100,
        sgst: Math.round(returnTax * sgstRatio * 100) / 100,
        igst: Math.round(returnTax * igstRatio * 100) / 100,
        total: Math.round(returnTax * 100) / 100
      },
      total: Math.round(returnTotal * 100) / 100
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
    userId: string
  ): Promise<void> {
    const orderRef = doc(this.firestore, `stores/${storeId}/orders/${orderId}`);
    
    return runTransaction(this.firestore, async (transaction) => {
      // 1. Read order document
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order not found');
      }

      const order = orderSnap.data() as any;
      const existingReturns = order.returns || [];
      const existingReturnHistory = order.returnHistory || [];

      // 2. Calculate return amounts
      const calculation = this.calculateReturnAmounts(
        returnItems,
        order,
        order.pricingMode || 'inclusive'
      );

      // 3. Create return entry
      const returnEntry: ReturnEntry = {
        id: `RET-${Date.now()}`,
        returnItems: returnItems.map(item => ({
          ...item,
          status: 'processed' as const,
          processedAt: Timestamp.now(),
          processedBy: userId
        })),
        returnSubtotal: calculation.subtotal,
        returnTax: calculation.tax,
        returnTotal: calculation.total,
        refundMethod: refundMethod as any,
        refundTransactionId,
        notes,
        processedBy: userId,
        createdAt: Timestamp.now()
      };

      // 4. Update order items - reduce quantities
      const updatedItems = order.items.map((item: any) => {
        const returnItem = returnItems.find(ri => ri.orderItemId === item.id || ri.productId === item.id);
        if (returnItem) {
          return {
            ...item,
            quantity: (item.quantity || 0) - returnItem.quantity,
            returnedQuantity: (item.returnedQuantity || 0) + returnItem.quantity
          };
        }
        return item;
      });

      // 5. Calculate new order totals
      const newReturnTotal = (order.returnTotal || 0) + calculation.total;
      const newTotal = Math.max(0, order.total - newReturnTotal);
      const newSubtotal = Math.max(0, (order.subtotal || 0) - calculation.subtotal);
      const newTaxTotal = Math.max(0, (order.tax?.total || 0) - calculation.tax.total);

      // 6. Determine return status
      let returnStatus: 'none' | 'partial' | 'full' = 'none';
      if (newTotal <= 0.01) {
        returnStatus = 'full';
      } else if (newReturnTotal > 0) {
        returnStatus = 'partial';
      }

      // 7. Update order document
      transaction.update(orderRef, {
        items: updatedItems,
        returns: [...existingReturns, ...returnItems],
        returnHistory: [...existingReturnHistory, returnEntry],
        returnTotal: newReturnTotal,
        returnStatus,
        total: newTotal,
        subtotal: newSubtotal,
        'tax.total': newTaxTotal,
        // Update tax breakdown
        'tax.cgst': Math.max(0, (order.tax?.cgst || 0) - calculation.tax.cgst),
        'tax.sgst': Math.max(0, (order.tax?.sgst || 0) - calculation.tax.sgst),
        'tax.igst': Math.max(0, (order.tax?.igst || 0) - calculation.tax.igst),
        timeline: [
          ...(order.timeline || []),
          {
            type: 'return',
            message: `Return processed: ₹${calculation.total.toFixed(2)} via ${refundMethod}`,
            createdAt: Timestamp.now()
          }
        ]
      });

      // 8. Update inventory for each returned product
      for (const returnItem of returnItems) {
        const productRef = doc(this.firestore, `stores/${storeId}/products/${returnItem.productId}`);
        const productSnap = await transaction.get(productRef);
        
        if (productSnap.exists()) {
          const product = productSnap.data() as any;
          const currentStock = product.stock || 0;
          
          transaction.update(productRef, {
            stock: currentStock + returnItem.quantity,
            updatedAt: Timestamp.now()
          });
        }
      }
    });
  }

  /**
   * Create a standalone return document (optional)
   */
  async createReturnDocument(
    storeId: string,
    returnData: any
  ): Promise<string> {
    const returnsRef = collection(this.firestore, `stores/${storeId}/returns`);
    const docRef = await addDoc(returnsRef, {
      ...returnData,
      createdAt: Timestamp.now()
    });
    return docRef.id;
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
```

---

### Phase 3: UI Components

#### Step 3.1: Update View Order Component

**File:** `src/app/store/orders/orders/view-order/view-order.component.ts`

Add these properties:

```typescript
// Return functionality
showReturnModal = false;
returnItems: any[] = []; // Items selected for return
returnReasons: { value: ReturnReason; label: string }[] = [];
selectedReturnItems: Map<string, {
  quantity: number;
  reason: ReturnReason;
  description: string;
}> = new Map();
returnCalculation: ReturnCalculation | null = null;
refundMethod = 'cash';
refundTransactionId = '';
returnNotes = '';
```

Add these methods:

```typescript
openReturnModal() {
  // Initialize return items from order items
  this.returnItems = (this.order.items || []).map((item: any) => ({
    ...item,
    selectedQuantity: 0,
    maxQuantity: item.quantity - (item.returnedQuantity || 0),
    reason: null,
    description: ''
  }));
  this.selectedReturnItems.clear();
  this.returnCalculation = null;
  this.showReturnModal = true;
}

onReturnItemChange(itemId: string, quantity: number, reason: ReturnReason, description: string) {
  if (quantity > 0 && reason) {
    this.selectedReturnItems.set(itemId, { quantity, reason, description });
  } else {
    this.selectedReturnItems.delete(itemId);
  }
  this.calculateReturnAmounts();
}

calculateReturnAmounts() {
  if (this.selectedReturnItems.size === 0) {
    this.returnCalculation = null;
    return;
  }

  const returnItems: ReturnItem[] = [];
  
  for (const [itemId, data] of this.selectedReturnItems.entries()) {
    const orderItem = this.order.items.find((i: any) => i.id === itemId || i.productId === itemId);
    if (orderItem) {
      returnItems.push({
        id: `RET-${Date.now()}-${itemId}`,
        originalOrderId: this.orderId,
        orderItemId: itemId,
        productId: orderItem.id || orderItem.productId,
        productName: orderItem.name,
        quantity: data.quantity,
        originalQuantity: orderItem.quantity,
        unitPrice: orderItem.unitPrice || orderItem.price,
        reason: data.reason,
        reasonDescription: data.description,
        returnAmount: 0, // Will be calculated
        taxAmount: 0,
        subtotal: 0,
        status: 'pending',
        createdAt: Timestamp.now()
      });
    }
  }

  // Calculate using service
  const returnService = new ReturnService(this.firestore);
  this.returnCalculation = returnService.calculateReturnAmounts(
    returnItems,
    this.order,
    this.order.pricingMode || 'inclusive'
  );

  // Update return items with calculated amounts
  const subtotalPerItem = this.returnCalculation.subtotal / returnItems.length;
  const taxPerItem = this.returnCalculation.tax.total / returnItems.length;
  
  returnItems.forEach(item => {
    item.subtotal = subtotalPerItem;
    item.taxAmount = taxPerItem;
    item.returnAmount = subtotalPerItem + taxPerItem;
  });
}

async processReturn() {
  if (!this.returnCalculation || this.selectedReturnItems.size === 0) {
    alert('Please select items to return');
    return;
  }

  if (!this.refundMethod) {
    alert('Please select refund method');
    return;
  }

  try {
    // Get current user ID
    const userId = ''; // Get from AuthService

    // Build return items array
    const returnItems: ReturnItem[] = [];
    for (const [itemId, data] of this.selectedReturnItems.entries()) {
      const orderItem = this.order.items.find((i: any) => i.id === itemId || i.productId === itemId);
      if (orderItem) {
        returnItems.push({
          id: `RET-${Date.now()}-${itemId}`,
          originalOrderId: this.orderId,
          orderItemId: itemId,
          productId: orderItem.id || orderItem.productId,
          productName: orderItem.name,
          quantity: data.quantity,
          originalQuantity: orderItem.quantity,
          unitPrice: orderItem.unitPrice || orderItem.price,
          reason: data.reason,
          reasonDescription: data.description,
          returnAmount: 0,
          taxAmount: 0,
          subtotal: 0,
          status: 'pending',
          createdAt: Timestamp.now()
        });
      }
    }

    // Process return
    const returnService = new ReturnService(this.firestore);
    await returnService.processReturn(
      this.storeId,
      this.orderId,
      returnItems,
      this.refundMethod,
      this.refundTransactionId,
      this.returnNotes,
      userId
    );

    // Reload order
    await this.loadOrder();
    
    // Close modal
    this.showReturnModal = false;
    this.selectedReturnItems.clear();
    this.returnCalculation = null;
    
    alert('Return processed successfully');
  } catch (error: any) {
    alert('Error processing return: ' + error.message);
    console.error(error);
  }
}
```

#### Step 3.2: Update View Order HTML

**File:** `src/app/store/orders/orders/view-order/view-order.component.html`

Add Return button (around line 44, after Print Invoice button):

```html
<button
  class="btn btn-outline-warning btn-sm"
  (click)="openReturnModal()"
  [disabled]="order.status !== 'Delivered' && order.status !== 'Fulfilled'"
>
  🔄 Return Items
</button>
```

Add Return History section (before closing div, around line 215):

```html
@if (order.returnHistory && order.returnHistory.length > 0) {
  <div class="shopify-card mb-4">
    <h6 class="fw-semibold mb-3">🔄 Return History</h6>
    @for (returnEntry of order.returnHistory; track returnEntry.id) {
      <div class="border rounded p-3 mb-3">
        <div class="d-flex justify-content-between align-items-start mb-2">
          <div>
            <strong>Return #{{ returnEntry.id }}</strong>
            <div class="text-muted small">
              {{ returnEntry.createdAt?.toDate() | date: "short" }}
            </div>
          </div>
          <div class="text-end">
            <div class="fw-semibold">₹{{ returnEntry.returnTotal | number: "1.0-2" }}</div>
            <div class="text-muted small">via {{ returnEntry.refundMethod }}</div>
          </div>
        </div>
        <div class="small">
          @for (item of returnEntry.returnItems; track item.id) {
            <div class="mb-1">
              {{ item.productName }} × {{ item.quantity }} - 
              <span class="text-muted">{{ item.reason }}</span>
            </div>
          }
        </div>
      </div>
    }
  </div>
}
```

Add Return Modal (at the end, before closing div):

```html
<!-- Return Items Modal -->
<div class="modal fade" id="returnModal" tabindex="-1" [class.show]="showReturnModal" [style.display]="showReturnModal ? 'block' : 'none'">
  <div class="modal-dialog modal-lg">
    <div class="modal-content">
      <div class="modal-header">
        <h6 class="modal-title">🔄 Return Items</h6>
        <button type="button" class="btn-close" (click)="showReturnModal = false"></button>
      </div>
      <div class="modal-body">
        <div class="mb-3">
          <label class="form-label fw-semibold">Select Items to Return</label>
          @for (item of returnItems; track item.id) {
            @if (item.maxQuantity > 0) {
              <div class="border rounded p-3 mb-3">
                <div class="form-check mb-2">
                  <input
                    class="form-check-input"
                    type="checkbox"
                    [id]="'return-item-' + item.id"
                    [checked]="selectedReturnItems.has(item.id)"
                    (change)="onReturnItemToggle(item.id, $event)"
                  />
                  <label class="form-check-label fw-semibold" [for]="'return-item-' + item.id">
                    {{ item.name }}
                  </label>
                </div>
                @if (selectedReturnItems.has(item.id)) {
                  <div class="row g-2">
                    <div class="col-md-4">
                      <label class="form-label small">Quantity</label>
                      <input
                        type="number"
                        class="form-control form-control-sm"
                        [value]="selectedReturnItems.get(item.id)?.quantity || 0"
                        [max]="item.maxQuantity"
                        min="1"
                        (input)="onReturnQuantityChange(item.id, $event, selectedReturnItems.get(item.id)?.reason || 'other', selectedReturnItems.get(item.id)?.description || '')"
                      />
                      <small class="text-muted">Max: {{ item.maxQuantity }}</small>
                    </div>
                    <div class="col-md-4">
                      <label class="form-label small">Reason</label>
                      <select
                        class="form-select form-select-sm"
                        [value]="selectedReturnItems.get(item.id)?.reason || ''"
                        (change)="onReturnReasonChange(item.id, $event, selectedReturnItems.get(item.id)?.quantity || 0, selectedReturnItems.get(item.id)?.description || '')"
                      >
                        <option value="">Select Reason</option>
                        @for (reason of returnReasons; track reason.value) {
                          <option [value]="reason.value">{{ reason.label }}</option>
                        }
                      </select>
                    </div>
                    <div class="col-md-4">
                      <label class="form-label small">Description (Optional)</label>
                      <input
                        type="text"
                        class="form-control form-control-sm"
                        [value]="selectedReturnItems.get(item.id)?.description || ''"
                        placeholder="Additional details"
                        (input)="onReturnDescriptionChange(item.id, $event, selectedReturnItems.get(item.id)?.quantity || 0, selectedReturnItems.get(item.id)?.reason || 'other')"
                      />
                    </div>
                  </div>
                }
              </div>
            }
          }
        </div>

        @if (returnCalculation) {
          <div class="border rounded p-3 bg-light mb-3">
            <h6 class="fw-semibold mb-2">Return Summary</h6>
            <div class="d-flex justify-content-between small mb-1">
              <span>Return Subtotal:</span>
              <span>₹{{ returnCalculation.subtotal | number: "1.0-2" }}</span>
            </div>
            <div class="d-flex justify-content-between small mb-1">
              <span>Return Tax:</span>
              <span>₹{{ returnCalculation.tax.total | number: "1.0-2" }}</span>
            </div>
            <hr class="my-2" />
            <div class="d-flex justify-content-between fw-semibold">
              <span>Return Total:</span>
              <span>₹{{ returnCalculation.total | number: "1.0-2" }}</span>
            </div>
          </div>

          <div class="mb-3">
            <label class="form-label">Refund Method</label>
            <select class="form-select" [(ngModel)]="refundMethod">
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="upi">UPI</option>
              <option value="wallet">Wallet</option>
              <option value="credit-note">Credit Note</option>
            </select>
          </div>

          <div class="mb-3">
            <label class="form-label">Transaction ID (Optional)</label>
            <input
              type="text"
              class="form-control"
              [(ngModel)]="refundTransactionId"
              placeholder="Enter transaction ID if applicable"
            />
          </div>

          <div class="mb-3">
            <label class="form-label">Notes (Optional)</label>
            <textarea
              class="form-control"
              rows="3"
              [(ngModel)]="returnNotes"
              placeholder="Additional notes about the return"
            ></textarea>
          </div>
        }
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary btn-sm" (click)="showReturnModal = false">
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-warning btn-sm"
          (click)="processReturn()"
          [disabled]="!returnCalculation || selectedReturnItems.size === 0 || !refundMethod"
        >
          Process Return
        </button>
      </div>
    </div>
  </div>
</div>
```

Add helper methods in component:

```typescript
onReturnItemToggle(itemId: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  if (checked) {
    this.selectedReturnItems.set(itemId, {
      quantity: 1,
      reason: 'other',
      description: ''
    });
  } else {
    this.selectedReturnItems.delete(itemId);
  }
  this.calculateReturnAmounts();
}

onReturnQuantityChange(itemId: string, event: Event, reason: ReturnReason, description: string) {
  const quantity = parseInt((event.target as HTMLInputElement).value) || 0;
  if (quantity > 0) {
    this.selectedReturnItems.set(itemId, { quantity, reason, description });
  } else {
    this.selectedReturnItems.delete(itemId);
  }
  this.calculateReturnAmounts();
}

onReturnReasonChange(itemId: string, event: Event, quantity: number, description: string) {
  const reason = (event.target as HTMLSelectElement).value as ReturnReason;
  if (reason && quantity > 0) {
    this.selectedReturnItems.set(itemId, { quantity, reason, description });
  } else {
    this.selectedReturnItems.delete(itemId);
  }
  this.calculateReturnAmounts();
}

onReturnDescriptionChange(itemId: string, event: Event, quantity: number, reason: ReturnReason) {
  const description = (event.target as HTMLInputElement).value;
  if (quantity > 0 && reason) {
    this.selectedReturnItems.set(itemId, { quantity, reason, description });
  }
}
```

---

### Phase 4: Inventory Update

#### Step 4.1: Update Stock Automatically

The `processReturn` method in `ReturnService` already handles inventory updates. It:
- Reads each product document
- Increases stock by returned quantity
- Updates product timestamp

**Important:** Ensure inventory update is part of the transaction to maintain data consistency.

---

### Phase 5: Return Receipt/Invoice

#### Step 5.1: Generate Return Receipt

**File:** `src/app/store/orders/services/return-receipt.service.ts`

```typescript
import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

@Injectable({
  providedIn: 'root'
})
export class ReturnReceiptService {
  async generateReturnReceipt(
    returnEntry: ReturnEntry,
    order: any,
    storeInfo: any
  ): Promise<void> {
    // Similar to invoice generation
    // Create HTML template for return receipt
    // Convert to PDF using html2canvas and jsPDF
    // Download automatically
  }
}
```

---

## 🔄 Complete Workflow

### User Flow:
1. **View Order** → Click "Return Items" button
2. **Select Items** → Check items to return, enter quantity
3. **Enter Reason** → Select reason from dropdown, add description
4. **Review Summary** → See calculated return amounts
5. **Select Refund Method** → Choose how to refund
6. **Process Return** → System processes and updates:
   - Order totals (reduced)
   - Item quantities (reduced)
   - Inventory (increased)
   - Return history (added)
7. **Confirmation** → Return receipt generated (optional)

### System Flow:
1. Validate return request
2. Calculate return amounts (proportional tax)
3. Create return entry
4. Update order document (transaction)
5. Update inventory (transaction)
6. Log in timeline
7. Generate receipt

---

## 🧮 Calculation Logic

### Return Amount Calculation:

**Example:**
- Original Order Total: ₹2,000
- Original Subtotal: ₹1,800
- Original Tax: ₹200 (10%)
- Return Item: 1 unit of ₹100 item

**Calculation:**
1. **Return Subtotal:** ₹100 (proportional to original subtotal)
2. **Return Tax:** ₹10 (proportional to original tax rate)
3. **Return Total:** ₹110

**After Return:**
- New Order Total: ₹1,890
- New Subtotal: ₹1,700
- New Tax: ₹190

---

## 📁 File Structure

```
src/app/store/orders/
├── types/
│   └── return.types.ts              (NEW)
├── services/
│   ├── return.service.ts            (NEW)
│   └── return-receipt.service.ts    (NEW - Optional)
├── orders/
│   └── view-order/
│       ├── view-order.component.ts  (MODIFIED)
│       └── view-order.component.html (MODIFIED)
└── orders.component.ts              (No changes needed)
```

---

## ✅ Testing Checklist

- [ ] Can open return modal from delivered/fulfilled orders
- [ ] Can select items with quantities less than ordered
- [ ] Cannot return more than ordered quantity
- [ ] Return amounts calculate correctly (proportional)
- [ ] Order totals update correctly after return
- [ ] Inventory increases when items returned
- [ ] Return history displays correctly
- [ ] Multiple returns work (partial returns)
- [ ] Full return marks order as fully returned
- [ ] Return receipt generates correctly
- [ ] Refund methods work correctly
- [ ] Timeline updates with return entries

---

## 🚀 Deployment Steps

1. **Create Types File** - `return.types.ts`
2. **Create Return Service** - `return.service.ts`
3. **Update View Order Component** - Add return functionality
4. **Update View Order HTML** - Add return UI
5. **Test Locally** - Test all scenarios
6. **Build** - `ng build --configuration production`
7. **Deploy** - Deploy to Firebase/Server

---

## 📝 Additional Notes

### Future Enhancements:
1. Return approval workflow
2. Return reasons analytics
3. Return policy configuration
4. Automatic refund processing
5. Return shipping tracking
6. Return restocking fees
7. Return expiration dates

### Important Considerations:
- Always use Firestore transactions for data consistency
- Handle concurrent return requests
- Validate quantities before processing
- Maintain audit trail with timeline
- Consider return policies and restrictions
- Test edge cases (full returns, multiple partial returns)

---

## 🎯 Summary

This guide provides a complete step-by-step implementation for Sell Return functionality. The system allows:
- Returning products with specific reasons
- Calculating proportional return amounts
- Updating order totals and inventory
- Maintaining return history
- Generating return receipts

All changes integrate seamlessly with existing order management system without breaking existing functionality.

