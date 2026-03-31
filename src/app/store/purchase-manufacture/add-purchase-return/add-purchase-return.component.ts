import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, doc, getDoc, collection, collectionData } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import {
  PurchaseReturnService,
  PurchaseReturnItem,
  PurchaseReturnEntry,
  PurchaseReturnCalculation,
  PURCHASE_RETURN_REASONS
} from '../services/purchase-return.service';

@Component({
  selector: 'app-add-purchase-return',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-purchase-return.component.html',
  styleUrls: ['./add-purchase-return.component.css']
})
export class AddPurchaseReturnComponent implements OnInit {
  storeId = '';
  purchaseId = '';
  purchase: any = null;
  loading = true;
  submitting = false;

  // Return form data
  returnItems: (PurchaseReturnItem & { selected: boolean; availableQty: number })[] = [];
  restockingFeePercent = 0;
  transportCharges = 0;
  notes = '';
  internalNotes = '';
  refundMethod: 'credit' | 'cash' | 'bank-transfer' | 'adjustment' = 'adjustment';

  // Calculation
  calculation: PurchaseReturnCalculation | null = null;

  // Return reasons
  returnReasons = PURCHASE_RETURN_REASONS;

  // Modal state
  showItemSelectionModal = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseReturnService: PurchaseReturnService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    this.purchaseId = this.route.snapshot.paramMap.get('id') || '';

    if (!slug || !this.purchaseId) {
      this.toast.show('Invalid purchase ID', 'error');
      this.router.navigate([`/stores/${this.storeId}/purchase`]);
      return;
    }

    this.storeId = slug;
    this.loadPurchase();
  }

  private async loadPurchase() {
    this.loading = true;
    try {
      const purchaseRef = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      const purchaseSnap = await getDoc(purchaseRef);

      if (!purchaseSnap.exists()) {
        this.toast.show('Purchase not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/purchase`]);
        return;
      }

      this.purchase = { id: purchaseSnap.id, ...purchaseSnap.data() };
      
      // Get already returned quantities
      const returnedQtyMap = await this.purchaseReturnService.getReturnedQuantities(this.storeId, this.purchaseId);
      
      console.log('📊 Returned Quantities Map:', returnedQtyMap);
      console.log('📦 Purchase Items:', this.purchase.items);
      
      this.prepareReturnItems(returnedQtyMap);
      this.loading = false;
    } catch (error: any) {
      console.error('❌ Error loading purchase:', error);
      this.toast.show('Error loading purchase: ' + error.message, 'error');
      this.loading = false;
    }
  }

  private prepareReturnItems(returnedQtyMap: Map<string, number>) {
    if (!this.purchase || !this.purchase.items) {
      return;
    }

    // Convert purchase items to return items format
    this.returnItems = [];

    for (const item of this.purchase.items) {
      if (item.sizeQuantities && item.sizeQuantities.length > 0) {
        // Expand size quantities
        for (const sq of item.sizeQuantities) {
          const originalQty = Number(sq.qty) || 0;
          const key = `${item.productId}_${sq.label || 'no-size'}`;
          const alreadyReturned = returnedQtyMap.get(key) || 0;
          const availableForReturn = Math.max(0, originalQty - alreadyReturned);
          
          console.log(`🔍 Item: ${item.productName} (${sq.label}) - Original: ${originalQty}, Returned: ${alreadyReturned}, Available: ${availableForReturn}`);
          
          // Only add items that can still be returned
          if (availableForReturn > 0) {
            this.returnItems.push({
              productId: item.productId,
              productName: item.productName,
              sku: item.sku || '',
              size: sq.label,
              quantity: 0, // User will select quantity to return
              availableQty: availableForReturn,
              unitCost: Number(item.unitCost) || 0,
              lineTotal: 0,
              reason: '',
              condition: 'other',
              selected: false
            });
          }
        }
      }
    }

    console.log(`✅ Total returnable items: ${this.returnItems.length}`);

    // Show info if all items already returned
    if (this.returnItems.length === 0) {
      this.toast.show('All items from this purchase have already been returned', 'info');
    }
  }

  selectAll(checked: boolean) {
    this.returnItems.forEach(item => {
      item.selected = checked;
      if (!checked) {
        item.quantity = 0;
      }
    });
    this.calculateAmounts();
  }

  onItemSelect(item: any, selected: boolean) {
    item.selected = selected;
    if (!selected) {
      item.quantity = 0;
    }
    this.calculateAmounts();
  }

  onQuantityChange(item: any) {
    if (item.quantity > item.availableQty) {
      item.quantity = item.availableQty;
      this.toast.show(`Quantity cannot exceed ${item.availableQty}`, 'info');
    }
    if (item.quantity < 0) {
      item.quantity = 0;
    }
    item.lineTotal = item.quantity * item.unitCost;
    this.calculateAmounts();
  }

  onRestockingFeeChange() {
    if (this.restockingFeePercent < 0) this.restockingFeePercent = 0;
    if (this.restockingFeePercent > 100) this.restockingFeePercent = 100;
    this.calculateAmounts();
  }

  onTransportChargesChange() {
    if (this.transportCharges < 0) this.transportCharges = 0;
    this.calculateAmounts();
  }

  calculateAmounts() {
    const selectedItems = this.returnItems.filter(item => item.selected && item.quantity > 0);
    
    if (selectedItems.length === 0) {
      this.calculation = null;
      return;
    }

    this.calculation = this.purchaseReturnService.calculatePurchaseReturnAmounts(
      selectedItems,
      this.purchase,
      this.restockingFeePercent,
      this.transportCharges
    );
  }

  async submitReturn() {
    const selectedItems = this.returnItems.filter(item => item.selected && item.quantity > 0);

    if (selectedItems.length === 0) {
      this.toast.show('Please select at least one item to return', 'info');
      return;
    }

    // Validate reasons
    for (const item of selectedItems) {
      if (!item.reason || item.reason.trim() === '') {
        this.toast.show(`Please provide a reason for returning ${item.productName} (${item.size})`, 'info');
        return;
      }
    }

    // Calculate if not already done
    if (!this.calculation) {
      this.calculateAmounts();
      if (!this.calculation) {
        this.toast.show('Unable to calculate return amounts', 'error');
        return;
      }
    }

    this.submitting = true;

    try {
      const returnEntry: Partial<PurchaseReturnEntry> = {
        purchaseId: this.purchaseId,
        vendorId: this.purchase.vendorId,
        vendorName: this.purchase.vendorName,
        agentId: this.purchase.agentId,
        agentName: this.purchase.agentName,
        items: selectedItems.map(item => ({
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          size: item.size,
          quantity: item.quantity,
          unitCost: item.unitCost,
          lineTotal: item.lineTotal,
          reason: item.reason,
          condition: item.condition
        })),
        subtotal: this.calculation.subtotal,
        tax: this.calculation.tax,
        total: this.calculation.total,
        restockingFee: this.calculation.restockingFee,
        transportCharges: this.calculation.transportCharges,
        netRefundAmount: this.calculation.netRefundAmount,
        notes: this.notes,
        internalNotes: this.internalNotes,
        refundMethod: this.refundMethod,
        status: 'pending'
      };

      const returnId = await this.purchaseReturnService.createPurchaseReturn(
        this.storeId,
        returnEntry
      );

      this.toast.show('✅ Purchase return created successfully!', 'success');
      this.router.navigate([`/stores/${this.storeId}/purchase/returns`]);
    } catch (error: any) {
      console.error('Error creating purchase return:', error);
      this.toast.show('Failed to create purchase return: ' + (error.message || 'Unknown error'), 'error');
    } finally {
      this.submitting = false;
    }
  }

  goBack() {
    this.router.navigate([`/stores/${this.storeId}/purchase`]);
  }
}
