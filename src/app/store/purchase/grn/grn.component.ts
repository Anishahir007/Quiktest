import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, doc, getDoc, writeBatch } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';

type GrnRow = {
  lineIndex: number;
  productId: string;
  productName: string;
  sku: string;
  sizeLabel: string;
  orderedQty: number;
  /** Already received in previous GRN(s) */
  receivedSoFar: number;
  /** Quantity to receive in this batch (editable) */
  receiveNow: number;
  rejectedQty: number;
  unitCost: number;
};

@Component({
  selector: 'app-grn',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './grn.component.html',
  styleUrls: ['./grn.component.css']
})
export class GrnComponent implements OnInit {
  storeId = '';
  purchaseId = '';
  loading = false;
  saving = false;

  private purchaseData: any | null = null;

  vendorName = '';
  invoiceNo = '';
  invoiceDateStr = '';

  rows: GrnRow[] = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.purchaseId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.purchaseId) {
      this.toast.show('Invalid purchase', 'error');
      return;
    }
    await this.loadPurchase();
  }

  private async loadPurchase(): Promise<void> {
    this.loading = true;
    try {
      const pref = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      const snap = await getDoc(pref);
      if (!snap.exists()) {
        this.toast.show('Purchase not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/purchase`]);
        return;
      }
      const data = snap.data() as any;
      this.purchaseData = data;
      this.vendorName = data.vendorName || '';
      this.invoiceNo = data.invoiceNo || '';
      const invDate = (data.invoiceDate?.toDate?.() ?? (data.invoiceDate ? new Date(data.invoiceDate) : new Date()));
      this.invoiceDateStr = invDate.toLocaleDateString('en-IN');

      const existingGrn = data.grn;
      const grnItemsByKey = new Map<string, { receivedQty: number; rejectedQty: number }>();
      if (existingGrn?.items?.length) {
        (existingGrn.items as any[]).forEach((gi: any) => {
          const key = `${gi.productId}|${gi.sizeLabel || ''}`;
          grnItemsByKey.set(key, {
            receivedQty: Number(gi.receivedQty || 0),
            rejectedQty: Number(gi.rejectedQty || 0)
          });
        });
      }

      const rows: GrnRow[] = [];
      (data.items || []).forEach((it: any, lineIndex: number) => {
        (it.sizeQuantities || []).forEach((sq: any) => {
          const ordered = Number(sq.qty || 0);
          if (ordered <= 0) return;
          const key = `${it.productId}|${sq.label || ''}`;
          const existing = grnItemsByKey.get(key);
          const receivedSoFar = existing ? existing.receivedQty : 0;
          const rejectedQty = existing ? existing.rejectedQty : 0;
          const pending = Math.max(0, ordered - receivedSoFar);
          rows.push({
            lineIndex,
            productId: it.productId,
            productName: it.productName,
            sku: it.sku || '',
            sizeLabel: sq.label || '',
            orderedQty: ordered,
            receivedSoFar,
            receiveNow: existing ? 0 : ordered,
            rejectedQty,
            unitCost: Number(it.unitCost || 0)
          });
        });
      });
      this.rows = rows;
    } finally {
      this.loading = false;
    }
  }

  get totalOrdered(): number {
    return this.rows.reduce((s, r) => s + r.orderedQty, 0);
  }

  get totalReceivedSoFar(): number {
    return this.rows.reduce((s, r) => s + r.receivedSoFar, 0);
  }

  get totalReceiveNow(): number {
    return this.rows.reduce((s, r) => s + r.receiveNow, 0);
  }

  get totalReceived(): number {
    return this.totalReceivedSoFar + this.totalReceiveNow;
  }

  get totalRejected(): number {
    return this.rows.reduce((s, r) => s + r.rejectedQty, 0);
  }

  get hasExistingGrn(): boolean {
    return !!this.purchaseData?.grn?.items?.length;
  }

  goBack(): void {
    this.router.navigate([`/stores/${this.storeId}/purchase`]);
  }

  /** Pending to receive = Ordered - Received - Rejected (rejected are already gone) */
  getPending(row: GrnRow): number {
    return Math.max(0, row.orderedQty - row.receivedSoFar - row.rejectedQty);
  }

  get totalPendingToReceive(): number {
    return Math.max(0, this.totalOrdered - this.totalReceivedSoFar - this.totalRejected);
  }

  onReceiveNowChange(row: GrnRow): void {
    if (row.receiveNow < 0) row.receiveNow = 0;
    const pending = this.getPending(row);
    if (row.receiveNow > pending) row.receiveNow = pending;
  }

  onRejectedChange(row: GrnRow): void {
    if (row.rejectedQty < 0) row.rejectedQty = 0;
    if (row.rejectedQty > row.orderedQty) row.rejectedQty = row.orderedQty;
    const maxRejected = row.orderedQty - row.receivedSoFar;
    if (row.rejectedQty > maxRejected) row.rejectedQty = maxRejected;
    this.onReceiveNowChange(row);
  }

  async saveGrn(): Promise<void> {
    if (!this.rows.length) {
      this.toast.show('Nothing to receive', 'error');
      return;
    }
    const totalReceiveNow = this.totalReceiveNow;
    if (totalReceiveNow <= 0 && !this.hasExistingGrn) {
      this.toast.show('Enter quantity to receive', 'error');
      return;
    }
    if (totalReceiveNow <= 0 && this.hasExistingGrn) {
      this.toast.show('Enter quantity to receive in this batch', 'error');
      return;
    }
    this.saving = true;
    try {
      const pref = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      const receivedItems = this.rows.map(r => ({
        lineIndex: r.lineIndex,
        productId: r.productId,
        productName: r.productName,
        sku: r.sku,
        sizeLabel: r.sizeLabel,
        orderedQty: r.orderedQty,
        receivedQty: r.receivedSoFar + r.receiveNow,
        rejectedQty: r.rejectedQty,
        unitCost: r.unitCost
      }));
      const batch = writeBatch(this.firestore);

      const newTotalReceived = this.rows.reduce((s, r) => s + r.receivedSoFar + r.receiveNow, 0);
      const isComplete = newTotalReceived >= this.totalOrdered;

      batch.update(pref, {
        status: isComplete ? 'received' : 'partial',
        grn: {
          createdAt: this.purchaseData?.grn?.createdAt || new Date(),
          totalOrdered: this.totalOrdered,
          totalReceived: newTotalReceived,
          totalRejected: this.totalRejected,
          items: receivedItems
        }
      });

      // 2) Update product inventory based only on THIS BATCH (receiveNow)
      const perProduct: Record<string, { totalReceived: number; sizes: { label: string; qty: number }[]; unitCost: number }> = {};
      for (const r of this.rows) {
        if (r.receiveNow <= 0) continue;
        if (!perProduct[r.productId]) {
          perProduct[r.productId] = {
            totalReceived: 0,
            sizes: [],
            unitCost: r.unitCost
          };
        }
        const agg = perProduct[r.productId];
        agg.totalReceived += r.receiveNow;
        const existingSize = agg.sizes.find(s => s.label === r.sizeLabel);
        if (existingSize) {
          existingSize.qty += r.receiveNow;
        } else {
          agg.sizes.push({ label: r.sizeLabel, qty: r.receiveNow });
        }
      }

      const costingMethod: 'average' | 'replace' =
        (this.purchaseData?.costingMethod === 'replace' ? 'replace' : 'average');

      for (const productId of Object.keys(perProduct)) {
        const agg = perProduct[productId];
        const pRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
        const pSnap = await getDoc(pRef);
        if (!pSnap.exists()) continue;

        const prod = pSnap.data() as any;
        const currentTotalInventory = Number(prod.totalInventory || 0);
        const currentSizes = Array.isArray(prod.sizes) ? [...prod.sizes] : [];

        const addedQtyTotal = agg.totalReceived;
        const currentCost = Number(prod.costPerItem || 0);
        const newCost =
          costingMethod === 'average'
            ? ((currentCost * currentTotalInventory) + (agg.unitCost * addedQtyTotal)) /
              Math.max(currentTotalInventory + addedQtyTotal, 1)
            : agg.unitCost;

        let updatedSizes: { label: string; inventory: number; price?: number }[] = [];

        if (currentSizes.length > 0 || agg.sizes.some(s => s.qty > 0)) {
          updatedSizes = currentSizes.map(s => ({ ...s }));

          agg.sizes.forEach(sq => {
            const existingIndex = updatedSizes.findIndex(s => s.label === sq.label);
            if (existingIndex !== -1) {
              updatedSizes[existingIndex].inventory =
                Number(updatedSizes[existingIndex].inventory || 0) + sq.qty;
            } else if (sq.qty > 0) {
              updatedSizes.push({
                label: sq.label,
                inventory: sq.qty,
                price: prod.price
              });
            }
          });
        } else {
          updatedSizes = [];
        }

        const newTotalInventory =
          updatedSizes.length > 0
            ? updatedSizes.reduce((sum, s) => sum + (Number(s.inventory) || 0), 0)
            : currentTotalInventory + addedQtyTotal;

        const updatePayload: any = {
          totalInventory: newTotalInventory,
          costPerItem: Number(newCost.toFixed(2))
        };

        if (updatedSizes.length > 0) {
          updatePayload.sizes = updatedSizes;
        }

        batch.update(pRef, updatePayload);
      }

      await batch.commit();
      const msg = this.hasExistingGrn
        ? `Partial GRN saved. ${totalReceiveNow} more received. Inventory updated.`
        : 'GRN saved. Inventory updated with received quantity.';
      this.toast.show(msg, 'success');
      this.router.navigate([`/stores/${this.storeId}/purchase`]);
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save GRN', 'error');
    } finally {
      this.saving = false;
    }
  }
}

