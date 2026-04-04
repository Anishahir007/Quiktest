import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, doc, getDoc, writeBatch } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { totalInventoryFromColorVariants } from '../../products-wholesaler/product-color-variant.util';

type GrnRow = {
  lineIndex: number;
  productId: string;
  /** When purchase line is for a color variant */
  variantId?: string;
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

  /** GRN-specific invoice number (can differ from vendor invoice) */
  grnInvoiceNo = '';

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
      // Always start with a blank GRN invoice no so each GRN receive
      // gets its own unique number (or a fresh auto-generated one).
      this.grnInvoiceNo = '';
      const invDate = (data.invoiceDate?.toDate?.() ?? (data.invoiceDate ? new Date(data.invoiceDate) : new Date()));
      this.invoiceDateStr = invDate.toLocaleDateString('en-IN');

      const existingGrn = data.grn;
      const grnItemsByKey = new Map<string, { receivedQty: number; rejectedQty: number }>();
      if (existingGrn?.items?.length) {
        (existingGrn.items as any[]).forEach((gi: any) => {
          const key = `${gi.productId}|${gi.variantId || ''}|${gi.sizeLabel || ''}`;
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
          const variantId = it.variantId || '';
          const key = `${it.productId}|${variantId}|${sq.label || ''}`;
          const existing = grnItemsByKey.get(key);
          const receivedSoFar = existing ? existing.receivedQty : 0;
          const rejectedQty = existing ? existing.rejectedQty : 0;
          const pending = Math.max(0, ordered - receivedSoFar);
          rows.push({
            lineIndex,
            productId: it.productId,
            variantId: variantId || undefined,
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
        variantId: r.variantId || '',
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

      // Ensure we have a GRN invoice number (user-entered or auto-generated)
      let grnInvoiceNo = (this.grnInvoiceNo || '').trim();
      if (!grnInvoiceNo) {
        grnInvoiceNo = this.generateGrnInvoiceNo();
        this.grnInvoiceNo = grnInvoiceNo;
      }

      // Build GRN batch for this receiveNow (for future per-GRN invoices)
      const existingGrn = this.purchaseData?.grn || {};
      const existingBatches: any[] = Array.isArray(existingGrn.batches) ? existingGrn.batches : [];
      const batchItems = this.rows
        .filter(r => r.receiveNow > 0)
        .map(r => ({
          productId: r.productId,
          variantId: r.variantId || '',
          productName: r.productName,
          sku: r.sku,
          sizeLabel: r.sizeLabel,
          receivedQty: r.receiveNow,
          unitCost: r.unitCost,
          lineTotal: r.receiveNow * r.unitCost
        }));
      const batchSubtotal = batchItems.reduce((s, it) => s + Number(it.lineTotal || 0), 0);
      // Approximate tax for this batch based on original purchase tax rate, if available
      const originalSubtotal = Number(this.purchaseData?.subtotal || 0);
      const originalTaxTotal = Number(this.purchaseData?.tax?.total || 0);
      let batchTaxTotal = 0;
      if (originalSubtotal > 0 && originalTaxTotal > 0) {
        const rate = originalTaxTotal / originalSubtotal;
        batchTaxTotal = Math.round(batchSubtotal * rate * 100) / 100;
      }
      const batchTotal = batchSubtotal + batchTaxTotal;
      const newBatch = {
        id: `B${Date.now()}`,
        invoiceNo: grnInvoiceNo,
        createdAt: new Date(),
        subtotal: batchSubtotal,
        taxTotal: batchTaxTotal,
        total: batchTotal,
        items: batchItems
      };
      const newBatches = [...existingBatches, newBatch];

      batch.update(pref, {
        status: isComplete ? 'received' : 'partial',
        grn: {
          invoiceNo: grnInvoiceNo,
          createdAt: existingGrn.createdAt || new Date(),
          totalOrdered: this.totalOrdered,
          totalReceived: newTotalReceived,
          totalRejected: this.totalRejected,
          items: receivedItems,
          batches: newBatches
        }
      });

      // 2) Update product inventory based only on THIS BATCH (receiveNow)
      type RecvBucket = {
        variantId?: string;
        totalReceived: number;
        sizes: { label: string; qty: number }[];
        unitCost: number;
      };
      const byProductRecv: Record<string, RecvBucket[]> = {};
      for (const r of this.rows) {
        if (r.receiveNow <= 0) continue;
        if (!byProductRecv[r.productId]) byProductRecv[r.productId] = [];
        const list = byProductRecv[r.productId];
        const vid = r.variantId || '';
        let b = list.find((x) => (x.variantId || '') === vid);
        if (!b) {
          b = { variantId: r.variantId, totalReceived: 0, sizes: [], unitCost: r.unitCost };
          list.push(b);
        }
        b.totalReceived += r.receiveNow;
        const exSz = b.sizes.find((s) => s.label === r.sizeLabel);
        if (exSz) exSz.qty += r.receiveNow;
        else b.sizes.push({ label: r.sizeLabel, qty: r.receiveNow });
      }

      type RejBucket = {
        variantId?: string;
        totalRejected: number;
        sizes: { label: string; qty: number }[];
      };
      const byProductRejected: Record<string, RejBucket[]> = {};

      for (const r of this.rows) {
        if (r.rejectedQty <= 0 || r.receivedSoFar <= 0) continue;
        const deductQty = Math.min(r.rejectedQty, r.receivedSoFar);
        if (!byProductRejected[r.productId]) byProductRejected[r.productId] = [];
        const list = byProductRejected[r.productId];
        const vid = r.variantId || '';
        let b = list.find((x) => (x.variantId || '') === vid);
        if (!b) {
          b = { variantId: r.variantId, totalRejected: 0, sizes: [] };
          list.push(b);
        }
        b.totalRejected += deductQty;
        const ex = b.sizes.find((s) => s.label === r.sizeLabel);
        if (ex) ex.qty += deductQty;
        else b.sizes.push({ label: r.sizeLabel, qty: deductQty });
      }

      const costingMethod: 'average' | 'replace' =
        this.purchaseData?.costingMethod === 'replace' ? 'replace' : 'average';

      for (const productId of Object.keys(byProductRecv)) {
        const buckets = byProductRecv[productId];
        const pRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
        const pSnap = await getDoc(pRef);
        if (!pSnap.exists()) continue;

        const prod = pSnap.data() as any;
        const addedQtyTotal = buckets.reduce((s, b) => s + b.totalReceived, 0);
        const currentTotalInventory = Number(prod.totalInventory || 0);
        const currentCost = Number(prod.costPerItem || 0);
        const aggUnitCost = Number(buckets[0]?.unitCost || 0);
        const newCost =
          costingMethod === 'average'
            ? (currentCost * currentTotalInventory + aggUnitCost * addedQtyTotal) /
              Math.max(currentTotalInventory + addedQtyTotal, 1)
            : aggUnitCost;

        const useColorVariants =
          !!prod.useColorVariants &&
          Array.isArray(prod.colorVariants) &&
          prod.colorVariants.length > 0 &&
          buckets.every((b) => !!b.variantId);

        if (useColorVariants) {
          const colorVariants = prod.colorVariants.map((v: any) => ({
            ...v,
            sizes: Array.isArray(v.sizes) ? v.sizes.map((s: any) => ({ ...s })) : []
          }));
          for (const bucket of buckets) {
            const vidx = colorVariants.findIndex((v: any) => v.id === bucket.variantId);
            if (vidx < 0) continue;
            for (const sq of bucket.sizes) {
              const sizes = colorVariants[vidx].sizes;
              const si = sizes.findIndex((s: any) => s.label === sq.label);
              if (si >= 0) {
                sizes[si].inventory = Number(sizes[si].inventory || 0) + sq.qty;
              } else {
                sizes.push({
                  label: sq.label,
                  inventory: sq.qty,
                  price: prod.price,
                  moq: 1
                });
              }
            }
          }
          const newTotalInventory = totalInventoryFromColorVariants(colorVariants);
          batch.update(pRef, {
            colorVariants,
            totalInventory: newTotalInventory,
            costPerItem: Number(newCost.toFixed(2))
          });
        } else {
          const aggSizes: { label: string; qty: number }[] = [];
          for (const bucket of buckets) {
            for (const sq of bucket.sizes) {
              const ex = aggSizes.find((s) => s.label === sq.label);
              if (ex) ex.qty += sq.qty;
              else aggSizes.push({ ...sq });
            }
          }
          const currentSizes = Array.isArray(prod.sizes) ? [...prod.sizes] : [];
          let updatedSizes: { label: string; inventory: number; price?: number }[] = [];
          if (currentSizes.length > 0 || aggSizes.some((s) => s.qty > 0)) {
            updatedSizes = currentSizes.map((s) => ({ ...s }));
            aggSizes.forEach((sq) => {
              const existingIndex = updatedSizes.findIndex((s) => s.label === sq.label);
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
      }

      for (const productId of Object.keys(byProductRejected)) {
        const buckets = byProductRejected[productId];
        const pRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
        const pSnap = await getDoc(pRef);
        if (!pSnap.exists()) continue;

        const prod = pSnap.data() as any;
        const useColorVariants =
          !!prod.useColorVariants &&
          Array.isArray(prod.colorVariants) &&
          prod.colorVariants.length > 0 &&
          buckets.every((b) => !!b.variantId);

        if (useColorVariants) {
          const colorVariants = prod.colorVariants.map((v: any) => ({
            ...v,
            sizes: Array.isArray(v.sizes) ? v.sizes.map((s: any) => ({ ...s })) : []
          }));
          for (const bucket of buckets) {
            const vidx = colorVariants.findIndex((v: any) => v.id === bucket.variantId);
            if (vidx < 0) continue;
            for (const sq of bucket.sizes) {
              const sizes = colorVariants[vidx].sizes;
              const si = sizes.findIndex((s: any) => s.label === sq.label);
              if (si >= 0) {
                sizes[si].inventory = Math.max(
                  0,
                  Number(sizes[si].inventory || 0) - sq.qty
                );
              }
            }
          }
          const newTotal = totalInventoryFromColorVariants(colorVariants);
          batch.update(pRef, {
            colorVariants,
            totalInventory: newTotal
          });
        } else {
          const currentSizes = Array.isArray(prod.sizes) ? [...prod.sizes] : [];
          const currentTotal = Number(prod.totalInventory || 0);
          const aggSizes: { label: string; qty: number }[] = [];
          for (const bucket of buckets) {
            for (const sq of bucket.sizes) {
              const ex = aggSizes.find((s) => s.label === sq.label);
              if (ex) ex.qty += sq.qty;
              else aggSizes.push({ ...sq });
            }
          }
          let updatedSizes = currentSizes.map((s: any) => ({ ...s }));
          aggSizes.forEach((sq) => {
            const idx = updatedSizes.findIndex((s: any) => s.label === sq.label);
            if (idx !== -1) {
              updatedSizes[idx].inventory = Math.max(
                0,
                Number(updatedSizes[idx].inventory || 0) - sq.qty
              );
            }
          });
          const totalRej = buckets.reduce((s, b) => s + b.totalRejected, 0);
          const newTotal = updatedSizes.length > 0
            ? updatedSizes.reduce((s: any, sz: any) => s + (Number(sz.inventory) || 0), 0)
            : Math.max(0, currentTotal - totalRej);
          batch.update(pRef, {
            totalInventory: newTotal,
            ...(updatedSizes.length > 0 ? { sizes: updatedSizes } : {})
          });
        }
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

  /** Simple auto-generated GRN invoice number when user doesn't provide one. */
  private generateGrnInvoiceNo(): string {
    // Use purchaseId + short random suffix so format looks
    // similar to auto-generated IDs used elsewhere.
    const base = this.purchaseId || this.invoiceNo || 'INV';
    const rand = Math.random().toString(36).slice(-6).toUpperCase();
    return `${base}-${rand}`;
  }
}

