import { Injectable } from '@angular/core';
import {
  Firestore,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  Timestamp,
  DocumentData
} from '@angular/fire/firestore';
import { totalInventoryFromColorVariants } from '../products/product-color-variant.util';
import type { ColorVariantDoc } from '../products/product-color-variant.util';
import type { StockChainSourceRow, StockMetric } from './stock-chain.models';

/** Per division+department bucket while aggregating Firestore data */
type Bucket = {
  division: string;
  department: string;
  currentQty: number;
  currentValue: number;
  salesQty: number;
  salesValue: number;
  salesReturnQty: number;
  salesReturnValue: number;
  purchaseReceiptQty: number;
  purchaseReceiptValue: number;
  purchaseReturnQty: number;
  purchaseReturnValue: number;
  /** Main store: stock sent to branch locations */
  transferOutQty: number;
  transferOutValue: number;
  /** Main store: stock received back from branches */
  transferInQty: number;
  transferInValue: number;
};

const EMPTY_METRIC = (): StockMetric => ({ qty: 0, value: 0 });

const CANCELLED_STATUSES = new Set([
  'draft',
  'cancelled',
  'canceled',
  'void',
  'quote',
  'on_hold',
  'blocked',
  'abandoned'
]);

@Injectable({ providedIn: 'root' })
export class StockChainDataService {
  constructor(private firestore: Firestore) {}

  /**
   * Loads stock-chain buckets from store data:
   * - Products (current qty / cost) grouped by category → division / department
   * - Sales: `orders` + `boutiqueOrders` in date range (non-cancelled)
   * - Sales returns: `creditNotes` in range (line items)
   * - Purchase receipt: `purchases.grn.batches[].items` where batch date in range; if no batches,
   *   legacy `grn.items` + `grn.createdAt` / invoice date (same idea as GST purchase register).
   * - Purchase returns: `purchase-returns` in range (pending/approved/completed; rejected/cancelled skipped)
   * - Inter-location stock moves: `stockTransfers` (written when Products → stock transfer completes).
   *   `fromLocationId` / `toLocationId` use `primary` for main-store stock (`sizes`); branch → main = transfer in, main → branch = transfer out.
   * Opening qty/value ≈ closing − net movement in period including transfers (see UI hint).
   * Stock adjustment: still 0 (no ledger yet).
   */
  async loadRows(storeId: string, startStr: string, endStr: string): Promise<StockChainSourceRow[]> {
    const start = this.parseStart(startStr);
    const end = this.parseEnd(endStr);
    const startTs = Timestamp.fromDate(start);
    const endTs = Timestamp.fromDate(end);
    const inRange = (ts: any) => {
      const t = this.coerceToDate(ts);
      if (!t) return false;
      const ms = t.getTime();
      return ms >= start.getTime() && ms <= end.getTime();
    };

    const productsSnap = await getDocs(collection(this.firestore, `stores/${storeId}/products`));
    const productMeta = new Map<
      string,
      { division: string; department: string; cost: number; category: string }
    >();

    productsSnap.forEach((docSnap) => {
      const p = docSnap.data() as DocumentData;
      const { division, department } = this.splitCategory(String(p['category'] || 'Uncategorized'));
      const cost = Number(p['costPerItem'] ?? p['cost'] ?? 0) || 0;
      productMeta.set(docSnap.id, { division, department, cost, category: String(p['category'] || '') });
    });

    const bucketKey = (division: string, department: string) => `${division}|||${department}`;
    const buckets = new Map<string, Bucket>();

    const ensureBucket = (division: string, department: string): Bucket => {
      const k = bucketKey(division, department);
      let b = buckets.get(k);
      if (!b) {
        b = {
          division,
          department,
          currentQty: 0,
          currentValue: 0,
          salesQty: 0,
          salesValue: 0,
          salesReturnQty: 0,
          salesReturnValue: 0,
          purchaseReceiptQty: 0,
          purchaseReceiptValue: 0,
          purchaseReturnQty: 0,
          purchaseReturnValue: 0,
          transferOutQty: 0,
          transferOutValue: 0,
          transferInQty: 0,
          transferInValue: 0
        };
        buckets.set(k, b);
      }
      return b;
    };

    // —— Current stock from products ——
    productsSnap.forEach((docSnap) => {
      const p = docSnap.data() as DocumentData;
      const meta = productMeta.get(docSnap.id);
      if (!meta) return;
      const qty = this.productTotalQty(p);
      const lineVal = qty * meta.cost;
      const b = ensureBucket(meta.division, meta.department);
      b.currentQty += qty;
      b.currentValue += lineVal;
    });

    // —— Sales: orders ——
    try {
      const ordersQ = query(
        collection(this.firestore, `stores/${storeId}/orders`),
        where('createdAt', '>=', startTs),
        where('createdAt', '<=', endTs),
        orderBy('createdAt', 'asc')
      );
      const ordersSnap = await getDocs(ordersQ);
      ordersSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        if (this.isOrderExcluded(v['status'])) return;
        const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
        for (const it of items) {
          const pid = String(it.id || it.productId || '');
          if (!pid) continue;
          const qty = Number(it.quantity ?? it.qty ?? 0) || 0;
          if (qty <= 0) continue;
          const meta = productMeta.get(pid);
          if (!meta) continue;
          const unit =
            Number(it.unitPrice ?? it.price ?? 0) ||
            (Number(it.total) && qty ? Number(it.total) / qty : 0);
          const lineVal = Number(it.total) || unit * qty;
          const b = ensureBucket(meta.division, meta.department);
          b.salesQty += qty;
          b.salesValue += lineVal;
        }
      });
    } catch (e) {
      console.warn('Stock chain: orders query failed, trying fallback', e);
      await this.ordersFallback(storeId, start, end, productMeta, ensureBucket);
    }

    // —— Boutique orders (no composite index; filter in memory) ——
    try {
      const boutSnap = await getDocs(collection(this.firestore, `stores/${storeId}/boutiqueOrders`));
      boutSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        if (!inRange(v['createdAt'])) return;
        if (this.isOrderExcluded(v['status'])) return;
        const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
        for (const it of items) {
          const qty = Number(it.quantity ?? 1) || 0;
          if (qty <= 0) continue;
          const lineVal = Number(it.totalWithGst ?? it.total ?? 0) || 0;
          const b = ensureBucket('Boutique', 'Boutique POS');
          b.salesQty += qty;
          b.salesValue += lineVal;
        }
      });
    } catch {
      /* optional collection */
    }

    // —— Sales returns: order returnHistory first (canonical), then credit notes not already counted ——
    const returnsHandled = await this.salesReturnsFromOrderReturnHistory(
      storeId,
      start.getTime(),
      end.getTime(),
      productMeta,
      ensureBucket
    );

    try {
      const cnQ = query(
        collection(this.firestore, `stores/${storeId}/creditNotes`),
        where('createdAt', '>=', startTs),
        where('createdAt', '<=', endTs),
        orderBy('createdAt', 'asc')
      );
      const cnSnap = await getDocs(cnQ);
      cnSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        const oid = String(v['orderId'] || '');
        const rid = String(v['returnId'] || '');
        if (oid && rid && returnsHandled.has(`${oid}|${rid}`)) return;
        const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
        for (const it of items) {
          const pid = String(it.productId || '');
          const qty = Number(it.quantity ?? 0) || 0;
          if (qty <= 0) continue;
          const lineVal = Number(it.total) || Number(it.unitPrice || 0) * qty;
          const meta = pid ? productMeta.get(pid) : undefined;
          const division = meta?.division ?? 'Returns';
          const department = meta?.department ?? 'Unlinked products';
          const b = ensureBucket(division, department);
          b.salesReturnQty += qty;
          b.salesReturnValue += lineVal;
        }
      });
    } catch (e) {
      console.warn('Stock chain: creditNotes query — use fallback', e);
      await this.creditNotesFallback(
        storeId,
        start,
        end,
        productMeta,
        ensureBucket,
        returnsHandled
      );
    }

    // —— Purchase receipts (GRN batches; legacy GRN without batches uses grn.items) ——
    try {
      const purSnap = await getDocs(collection(this.firestore, `stores/${storeId}/purchases`));
      purSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        const grn = v['grn'];
        if (!grn) return;
        const receiptBatches = this.effectivePurchaseReceiptBatches(grn, v);
        for (const batch of receiptBatches) {
          if (!inRange(batch.createdAt)) continue;
          for (const it of batch.items) {
            const pid = String(it.productId || '');
            const qty =
              Number(it.receivedQty ?? it.quantity ?? it.acceptQty ?? 0) || 0;
            if (qty <= 0) continue;
            const lineVal = Number(it.lineTotal) || Number(it.unitCost || 0) * qty;
            const meta = productMeta.get(pid);
            if (!meta) continue;
            const b = ensureBucket(meta.division, meta.department);
            b.purchaseReceiptQty += qty;
            b.purchaseReceiptValue += lineVal;
          }
        }
      });
    } catch (e) {
      console.warn('Stock chain: purchases read failed', e);
    }

    // —— Purchase returns ——
    try {
      const prSnap = await getDocs(collection(this.firestore, `stores/${storeId}/purchase-returns`));
      prSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        const st = String(v['status'] || '').toLowerCase();
        if (st === 'rejected' || st === 'cancelled' || st === 'canceled' || st === 'draft') {
          return;
        }
        const ts =
          v['returnDate'] ||
          v['approvedAt'] ||
          v['createdAt'] ||
          v['updatedAt'];
        if (!inRange(ts)) return;
        const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
        for (const it of items) {
          const pid = String(it.productId ?? it.id ?? '').trim();
          const qty = Number(it.quantity ?? it.qty ?? 0) || 0;
          if (qty <= 0 || !pid) continue;
          const lineVal = Number(it.lineTotal) || Number(it.unitCost || 0) * qty;
          const meta = productMeta.get(pid);
          const division = meta?.division ?? 'General';
          const department = meta?.department ?? 'Unlinked products';
          const b = ensureBucket(division, department);
          b.purchaseReturnQty += qty;
          b.purchaseReturnValue += lineVal;
        }
      });
    } catch (e) {
      console.warn('Stock chain: purchase-returns read failed', e);
    }

    // —— Inter-location stock transfers (main ↔ branch, persisted under stockTransfers) ——
    const MAIN_LOC = 'primary';
    try {
      const stSnap = await getDocs(collection(this.firestore, `stores/${storeId}/stockTransfers`));
      stSnap.forEach((d) => {
        const v = d.data() as DocumentData;
        const ts = v['createdAt'] || v['transferredAt'];
        if (!inRange(ts)) return;
        const from = String(v['fromLocationId'] ?? MAIN_LOC).trim() || MAIN_LOC;
        const to = String(v['toLocationId'] ?? '').trim();
        const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
        for (const it of items) {
          const pid = String(it.productId ?? it.id ?? '').trim();
          const qty =
            Number(it.quantity ?? it.qty ?? 0) ||
            Number(it.sendQty ?? 0) ||
            0;
          if (qty <= 0 || !pid) continue;
          const meta = productMeta.get(pid);
          if (!meta) continue;
          const unitCost =
            Number(it.unitCost ?? it.costPerItem ?? 0) ||
            meta.cost ||
            0;
          const lineVal =
            Number(it.lineValue ?? it.value ?? 0) ||
            Math.round(qty * unitCost * 100) / 100;
          const b = ensureBucket(meta.division, meta.department);
          if (from === MAIN_LOC && to && to !== MAIN_LOC) {
            b.transferOutQty += qty;
            b.transferOutValue += lineVal;
          } else if (to === MAIN_LOC && from && from !== MAIN_LOC) {
            b.transferInQty += qty;
            b.transferInValue += lineVal;
          }
        }
      });
    } catch (e) {
      console.warn('Stock chain: stockTransfers read failed', e);
    }

    // —— Build source rows (drop buckets with absolutely no activity & no stock) ——
    const rows: StockChainSourceRow[] = [];
    for (const b of buckets.values()) {
      const openingQty = Math.max(
        0,
        b.currentQty +
          b.salesQty +
          b.purchaseReturnQty -
          b.purchaseReceiptQty -
          b.salesReturnQty +
          b.transferOutQty -
          b.transferInQty
      );
      const useCost =
        b.currentQty > 1e-6 ? b.currentValue / b.currentQty : this.avgCostForBucket(productMeta, b);
      const openingValue = openingQty * useCost;

      const hasMovement =
        b.salesQty > 0 ||
        b.salesReturnQty > 0 ||
        b.purchaseReceiptQty > 0 ||
        b.purchaseReturnQty > 0 ||
        b.transferOutQty > 0 ||
        b.transferInQty > 0;
      if (b.currentQty <= 0 && !hasMovement) continue;

      rows.push({
        division: b.division,
        department: b.department,
        opening: { qty: openingQty, value: openingValue },
        sales: { qty: b.salesQty, value: b.salesValue },
        salesReturn: { qty: b.salesReturnQty, value: b.salesReturnValue },
        purchaseReceipt: { qty: b.purchaseReceiptQty, value: b.purchaseReceiptValue },
        purchaseReturn: { qty: b.purchaseReturnQty, value: b.purchaseReturnValue },
        transferIn: { qty: b.transferInQty, value: b.transferInValue },
        transferOut: { qty: b.transferOutQty, value: b.transferOutValue },
        stockAdj: EMPTY_METRIC()
      });
    }

    rows.sort((a, b) =>
      a.division === b.division
        ? a.department.localeCompare(b.department)
        : a.division.localeCompare(b.division)
    );

    return rows;
  }

  /**
   * GRN lines grouped by receipt date. Uses `grn.batches` when present (incremental GRN).
   * If there are no batches, falls back to one logical batch from `grn.items` when
   * `totalReceived > 0` (legacy purchases). Aligns with gst-report purchase register.
   */
  private effectivePurchaseReceiptBatches(
    grn: any,
    purchase: DocumentData
  ): { createdAt: any; items: any[] }[] {
    const grnItems: any[] = Array.isArray(grn?.items) ? grn.items : [];
    const rawBatches: any[] = Array.isArray(grn?.batches) && grn.batches.length ? grn.batches : [];

    const fallbackDate =
      grn?.createdAt ?? purchase['invoiceDate'] ?? purchase['createdAt'];

    if (rawBatches.length > 0) {
      const out: { createdAt: any; items: any[] }[] = [];
      for (const batch of rawBatches) {
        let items: any[] =
          Array.isArray(batch.items) && batch.items.length ? batch.items : [];
        if (!items.length && rawBatches.length === 1 && grnItems.length) {
          items = grnItems;
        }
        if (!items.length) continue;
        out.push({
          createdAt: batch.createdAt ?? fallbackDate,
          items
        });
      }
      return out;
    }

    const totalReceived = Number(grn?.totalReceived ?? 0);
    const legacyLineQty = (it: any) =>
      Number(it.receivedQty ?? it.quantity ?? it.acceptQty ?? 0) || 0;
    const hasLegacyReceipt =
      totalReceived > 0 ||
      grnItems.some((it) => legacyLineQty(it) > 0);

    if (!grnItems.length || !hasLegacyReceipt) {
      return [];
    }

    return [{ createdAt: fallbackDate, items: grnItems }];
  }

  /**
   * Firestore Timestamp, plain { seconds, nanoseconds }, Date, millis, or ISO string.
   * Plain objects without `toDate()` often fail `new Date(obj)` and were dropped from the report.
   */
  private coerceToDate(value: any): Date | null {
    if (value == null) return null;
    if (value instanceof Date) {
      const ms = value.getTime();
      return isNaN(ms) ? null : value;
    }
    if (typeof (value as any)?.toDate === 'function') {
      try {
        const d = (value as any).toDate() as Date;
        return isNaN(d.getTime()) ? null : d;
      } catch {
        return null;
      }
    }
    const sec = (value as any)?.seconds;
    if (typeof sec === 'number') {
      const ns = Number((value as any)?.nanoseconds || 0);
      return new Date(sec * 1000 + ns / 1e6);
    }
    if (typeof value === 'number') {
      const d = new Date(value);
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(value as string);
    return isNaN(d.getTime()) ? null : d;
  }

  private avgCostForBucket(
    productMeta: Map<string, { division: string; department: string; cost: number; category: string }>,
    b: Bucket
  ): number {
    let sum = 0;
    let n = 0;
    for (const m of productMeta.values()) {
      if (m.division === b.division && m.department === b.department && m.cost > 0) {
        sum += m.cost;
        n++;
      }
    }
    return n > 0 ? sum / n : 0;
  }

  private async ordersFallback(
    storeId: string,
    start: Date,
    end: Date,
    productMeta: Map<string, { division: string; department: string; cost: number }>,
    ensureBucket: (d: string, dep: string) => Bucket
  ): Promise<void> {
    const snap = await getDocs(collection(this.firestore, `stores/${storeId}/orders`));
    snap.forEach((d) => {
      const v = d.data() as DocumentData;
      const ca = v['createdAt']?.toDate?.() ?? v['createdAt'];
      const t = ca instanceof Date ? ca.getTime() : new Date(ca).getTime();
      if (isNaN(t) || t < start.getTime() || t > end.getTime()) return;
      if (this.isOrderExcluded(v['status'])) return;
      const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
      for (const it of items) {
        const pid = String(it.id || it.productId || '');
        const qty = Number(it.quantity ?? it.qty ?? 0) || 0;
        if (qty <= 0) continue;
        const meta = productMeta.get(pid);
        if (!meta) continue;
        const unit =
          Number(it.unitPrice ?? it.price ?? 0) ||
          (Number(it.total) && qty ? Number(it.total) / qty : 0);
        const lineVal = Number(it.total) || unit * qty;
        const b = ensureBucket(meta.division, meta.department);
        b.salesQty += qty;
        b.salesValue += lineVal;
      }
    });
  }

  private async salesReturnsFromOrderReturnHistory(
    storeId: string,
    startMs: number,
    endMs: number,
    productMeta: Map<string, { division: string; department: string; cost: number; category: string }>,
    ensureBucket: (d: string, dep: string) => Bucket
  ): Promise<Set<string>> {
    const handled = new Set<string>();
    const snap = await getDocs(collection(this.firestore, `stores/${storeId}/orders`));
    snap.forEach((d) => {
      const orderDocId = d.id;
      const v = d.data() as DocumentData;
      const history: any[] = Array.isArray(v['returnHistory']) ? v['returnHistory'] : [];
      for (const entry of history) {
        const ca = entry?.createdAt?.toDate?.() ?? entry?.createdAt;
        const t = ca instanceof Date ? ca.getTime() : new Date(ca).getTime();
        if (isNaN(t) || t < startMs || t > endMs) continue;
        const entryId = String(entry?.id || '');
        if (entryId) handled.add(`${orderDocId}|${entryId}`);
        const returnItems: any[] = Array.isArray(entry.returnItems) ? entry.returnItems : [];
        for (const ri of returnItems) {
          const pid = String(ri.productId || '');
          const qty = Number(ri.quantity ?? 0) || 0;
          if (qty <= 0) continue;
          const lineVal =
            Number(ri.returnAmount) ||
            Number(ri.subtotal) ||
            Number(ri.unitPrice || 0) * qty;
          const meta = pid ? productMeta.get(pid) : undefined;
          const division = meta?.division ?? 'Returns';
          const department = meta?.department ?? 'Unlinked products';
          const b = ensureBucket(division, department);
          b.salesReturnQty += qty;
          b.salesReturnValue += lineVal;
        }
      }
    });
    return handled;
  }

  private async creditNotesFallback(
    storeId: string,
    start: Date,
    end: Date,
    productMeta: Map<string, { division: string; department: string; cost: number }>,
    ensureBucket: (d: string, dep: string) => Bucket,
    returnsHandled: Set<string>
  ): Promise<void> {
    const snap = await getDocs(collection(this.firestore, `stores/${storeId}/creditNotes`));
    snap.forEach((d) => {
      const v = d.data() as DocumentData;
      const ca = v['createdAt']?.toDate?.() ?? v['createdAt'];
      const t = ca instanceof Date ? ca.getTime() : new Date(ca).getTime();
      if (isNaN(t) || t < start.getTime() || t > end.getTime()) return;
      const oid = String(v['orderId'] || '');
      const rid = String(v['returnId'] || '');
      if (oid && rid && returnsHandled.has(`${oid}|${rid}`)) return;
      const items: any[] = Array.isArray(v['items']) ? v['items'] : [];
      for (const it of items) {
        const pid = String(it.productId || '');
        const qty = Number(it.quantity ?? 0) || 0;
        if (qty <= 0) continue;
        const lineVal = Number(it.total) || Number(it.unitPrice || 0) * qty;
        const meta = pid ? productMeta.get(pid) : undefined;
        const division = meta?.division ?? 'Returns';
        const department = meta?.department ?? 'Unlinked products';
        const b = ensureBucket(division, department);
        b.salesReturnQty += qty;
        b.salesReturnValue += lineVal;
      }
    });
  }

  private isOrderExcluded(status: unknown): boolean {
    const s = String(status || '').toLowerCase().trim();
    return CANCELLED_STATUSES.has(s);
  }

  private splitCategory(category: string): { division: string; department: string } {
    const raw = category.trim() || 'Uncategorized';
    const parts = raw
      .split(/>|\||\/|\\/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return { division: parts[0], department: parts.slice(1).join(' / ') };
    }
    return { division: 'General', department: raw };
  }

  private productTotalQty(p: DocumentData): number {
    const v = p['colorVariants'];
    if (Array.isArray(v) && v.length) {
      return totalInventoryFromColorVariants(v as ColorVariantDoc[]);
    }
    const sizes = p['sizes'];
    if (Array.isArray(sizes) && sizes.length) {
      return sizes.reduce((sum: number, s: any) => sum + (Number(s.inventory) || 0), 0);
    }
    return Math.max(0, Number(p['totalInventory']) || 0);
  }

  private parseStart(ymd: string): Date {
    const d = new Date(ymd + 'T00:00:00');
    return isNaN(d.getTime()) ? new Date() : d;
  }

  private parseEnd(ymd: string): Date {
    const d = new Date(ymd + 'T23:59:59.999');
    return isNaN(d.getTime()) ? new Date() : d;
  }
}
