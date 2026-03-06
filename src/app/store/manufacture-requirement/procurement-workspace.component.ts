import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, collection, addDoc, doc, updateDoc, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

export interface PoLineItem {
  material: string;
  color: string;
  category: string;
  agreedW: number;
  agreedL: number;
  unit: string;
  shortage: number;
  unitPrice: number;
  finalOrderQty: number;
}

export interface VendorGroup {
  vendorName: string;
  lines: PoLineItem[];
}

@Component({
  selector: 'app-procurement-workspace',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './procurement-workspace.component.html',
  styleUrls: ['./procurement-workspace.component.css'],
})
export class ProcurementWorkspaceComponent {
  @Input() styleNo = '';
  @Input() styleName = '';
  @Input() sheetId = '';
  @Input() storeId = '';
  @Input() salesOrderNumber = '';
  @Input() vendorGroups: VendorGroup[] = [];

  @Output() closeModal = new EventEmitter<void>();
  @Output() transmitted = new EventEmitter<void>();

  submitting = false;

  constructor(
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  get totalPoCount(): number {
    return this.vendorGroups.length;
  }

  get aggregatedTotal(): number {
    let sum = 0;
    for (const g of this.vendorGroups) {
      for (const line of g.lines) {
        sum += (line.unitPrice || 0) * (line.finalOrderQty || 0);
      }
    }
    return sum;
  }

  getExtTotal(line: PoLineItem): number {
    return (line.unitPrice || 0) * (line.finalOrderQty || 0);
  }

  getVendorTotal(lines: PoLineItem[]): number {
    return lines.reduce((s, l) => s + this.getExtTotal(l), 0);
  }

  discardDrafts(): void {
    this.closeModal.emit();
  }

  async confirmAndTransmit(): Promise<void> {
    if (!this.storeId || !this.sheetId) return;
    const hasInvalid = this.vendorGroups.some((g) =>
      g.lines.some((l) => (l.finalOrderQty || 0) <= 0)
    );
    if (hasInvalid) {
      this.toast.show('Set valid Final Order Qty for all lines', 'error');
      return;
    }
    this.submitting = true;
    try {
      const poRef = collection(this.firestore, `stores/${this.storeId}/purchaseOrders`);
      const baseId = Date.now().toString().slice(-4);
      for (const group of this.vendorGroups) {
        const abbrev = group.vendorName
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .toUpperCase()
          .slice(0, 3) || 'VND';
        const poNumber = `PO-${baseId}-${abbrev}`;
        const lineItems = group.lines.map((l) => ({
          material: l.material,
          color: l.color,
          category: l.category,
          unit: l.unit,
          shortage: l.shortage,
          unitPrice: l.unitPrice,
          finalOrderQty: l.finalOrderQty,
          receivedQty: 0,
          extTotal: this.getExtTotal(l),
          agreedW: l.agreedW,
          agreedL: l.agreedL,
        }));
        await addDoc(poRef, {
          poNumber,
          requirementSheetId: this.sheetId,
          salesOrderNumber: this.salesOrderNumber || '',
          styleNo: this.styleNo,
          styleName: this.styleName,
          vendorName: group.vendorName,
          lineItems,
          totalAmount: this.getVendorTotal(group.lines),
          status: 'TRANSMITTED',
          createdAt: Timestamp.now(),
        });
      }
      await updateDoc(
        doc(this.firestore, `stores/${this.storeId}/requirementSheets/${this.sheetId}`),
        { poStatus: 'PO_GENERATED', poGeneratedAt: Timestamp.now() }
      );
      this.toast.show(`${this.totalPoCount} PO(s) created successfully`, 'success');
      this.transmitted.emit();
      this.closeModal.emit();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to create POs', 'error');
    } finally {
      this.submitting = false;
    }
  }
}
