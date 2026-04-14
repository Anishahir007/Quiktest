import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, getDoc, doc, query, orderBy, limit } from '@angular/fire/firestore';
import { totalInventoryFromColorVariants } from '../products/product-color-variant.util';

export interface LocationOption {
  id: string;
  name: string;
}

export interface OrderRow {
  orderId: string;
  orderNumber: string;
  createdAt: Date;
  total: number;
  discount?: number;
  customerName: string;
  status?: string;
  paymentMethod?: string;
  itemCount?: number;
}

export interface StockDetailRow {
  productId: string;
  productName: string;
  sku: string;
  sizeLabel: string;
  openingQty: number;
  soldQty: number;
  balanceQty: number;
}

export interface ProductStockGroup {
  productId: string;
  productName: string;
  sku: string;
  openingQty: number;
  soldQty: number;
  balanceQty: number;
  sizes: StockDetailRow[];
}

@Component({
  selector: 'app-store-wise-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './store-wise-report.component.html',
  styleUrls: ['./store-wise-report.component.css']
})
export class StoreWiseReportComponent implements OnInit {
  storeId = '';
  loading = false;
  startDate = '';
  endDate = '';
  locationsList: LocationOption[] = [];
  selectedLocationId: string | null = null;

  revenue = 0;
  orderCount = 0;
  aov = 0;
  openingStock = 0;
  balanceStock = 0;
  soldQtyInPeriod = 0;
  stockDetails: StockDetailRow[] = [];
  productStockGroups: ProductStockGroup[] = [];
  expandedProductIds = new Set<string>();
  orderSearch = '';
  stockSearch = '';
  orders: OrderRow[] = [];
  selectedLocationName = '';
  paymentBreakdown: { method: string; count: number; total: number }[] = [];

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug')
      || this.route.parent?.snapshot.paramMap.get('slug')
      || this.route.snapshot.paramMap.get('slug');
    if (!slug) return;
    this.storeId = slug;
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 30);
    this.startDate = this.toYmd(start);
    this.endDate = this.toYmd(end);
    this.loadLocations().then(() => this.loadReport());
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async loadLocations(): Promise<void> {
    try {
      let mainName = 'Primary / Main Store';
      const storeSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}`));
      const profileSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/profile`));
      const storeData = storeSnap.exists() ? storeSnap.data() : {};
      const profileData = profileSnap.exists() ? profileSnap.data() : {};
      mainName = (profileData as any)?.brandName || (storeData as any)?.name || mainName;
      const snap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/locations`), limit(50)));
      const sub = snap.docs.map(d => {
        const data = d.data();
        return { id: d.id, name: (data['name'] || '').trim() || d.id };
      });
      this.locationsList = [{ id: 'primary', name: mainName }, ...sub];
      if (!this.selectedLocationId && this.locationsList.length > 0) {
        this.selectedLocationId = this.locationsList[0].id;
        this.selectedLocationName = this.locationsList[0].name;
      }
    } catch (e) {
      this.locationsList = [{ id: 'primary', name: 'Primary / Main Store' }];
    }
  }

  async loadReport(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    this.revenue = 0;
    this.orderCount = 0;
    this.aov = 0;
    this.openingStock = 0;
    this.balanceStock = 0;
    this.soldQtyInPeriod = 0;
    this.stockDetails = [];
    this.productStockGroups = [];
    this.expandedProductIds.clear();
    this.orders = [];
    this.paymentBreakdown = [];
    const loc = this.locationsList.find(l => l.id === this.selectedLocationId);
    this.selectedLocationName = loc?.name || 'Store';
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const q = query(ordersRef, orderBy('createdAt', 'desc'), limit(3000));
      const snap = await getDocs(q);
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const list: OrderRow[] = [];
      let totalRev = 0;
      let soldQty = 0;
      const soldByProductSize = new Map<string, number>();
      const payMap = new Map<string, { count: number; total: number }>();
      snap.docs.forEach(d => {
        const data = d.data();
        const locData = data['location'];
        const locId = locData && (typeof locData === 'object') ? (locData['id'] ?? locData['name']) : null;
        const match = this.selectedLocationId
          ? (locId === this.selectedLocationId || (locData && locData['id'] === this.selectedLocationId))
          : true;
        if (!match) return;
        const created = data['createdAt'];
        const createdMs = created?.toMillis?.() ?? (created?.seconds ? created.seconds * 1000 : 0);
        if (createdMs < startMs || createdMs > endMs) return;
        const total = Number(data['total']) || 0;
        const discount = Math.round((Number(data['discount']) || 0) * 100) / 100;
        totalRev += total;
        const orderNumber = data['orderNumber'] || d.id;
        const createdAt = created?.toDate?.() ?? new Date(createdMs);
        const customerName = [data['firstName'], data['lastName']].filter(Boolean).join(' ').trim() || '—';
        const paymentMethod = data['paymentMethod'] || 'cash';
        const items = Array.isArray(data['items']) ? data['items'] : [];
        soldQty += items.reduce((sum: number, it: any) => sum + (Number(it?.qty) || 0), 0);
        for (const it of items) {
          const pid = String(it?.productId || it?.id || '').trim();
          if (!pid) continue;
          const qty = Math.max(0, Number(it?.qty) || 0);
          const sizeLabel = String(it?.size || it?.sizeLabel || it?.selectedSize || 'NA').trim() || 'NA';
          const key = `${pid}__${sizeLabel.toUpperCase()}`;
          soldByProductSize.set(key, (soldByProductSize.get(key) || 0) + qty);
        }
        if (!payMap.has(paymentMethod)) payMap.set(paymentMethod, { count: 0, total: 0 });
        const pm = payMap.get(paymentMethod)!;
        pm.count += 1;
        pm.total += total;
        list.push({
          orderId: d.id,
          orderNumber: String(orderNumber),
          createdAt,
          total: Math.round(total * 100) / 100,
          discount: discount > 0 ? discount : undefined,
          customerName,
          status: data['status'],
          paymentMethod,
          itemCount: items.length
        });
      });
      this.orders = list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      this.orderCount = this.orders.length;
      this.revenue = Math.round(totalRev * 100) / 100;
      this.aov = this.orderCount > 0 ? Math.round((this.revenue / this.orderCount) * 100) / 100 : 0;
      this.soldQtyInPeriod = soldQty;
      this.paymentBreakdown = Array.from(payMap.entries())
        .map(([method, v]) => ({ method: method.charAt(0).toUpperCase() + method.slice(1), count: v.count, total: Math.round(v.total * 100) / 100 }))
        .sort((a, b) => b.total - a.total);

      // Stock metrics + detail rows
      const stock = await this.loadCurrentStockForLocation(this.selectedLocationId || 'primary', soldByProductSize);
      this.balanceStock = stock.totalBalance;
      this.stockDetails = stock.details;
      this.productStockGroups = this.buildProductStockGroups(stock.details);
      // Opening stock for selected range (approx): current balance + sold in selected period.
      this.openingStock = Math.max(0, this.balanceStock + this.soldQtyInPeriod);
    } catch (err) {
      console.error('Store wise report error', err);
    } finally {
      this.loading = false;
    }
  }

  exportCsv(): void {
    const lines: string[] = [
      'Order #,Date,Customer,Discount (₹),Total (₹)',
      ...this.orders.map(o => `${o.orderNumber},${o.createdAt.toISOString().slice(0, 10)},${(o.customerName || '').replace(/,/g, ' ')},${(o.discount ?? 0).toFixed(2)},${o.total.toFixed(2)}`),
      '',
      `Opening Stock (Qty),${this.openingStock}`,
      `Sold Qty in Period,${this.soldQtyInPeriod}`,
      `Balance Stock (Qty),${this.balanceStock}`,
      '',
      'Product,SKU,Size,Opening Qty,Sold Qty,Balance Qty',
      ...this.stockDetails.map(s =>
        `${(s.productName || '').replace(/,/g, ' ')},${(s.sku || '').replace(/,/g, ' ')},${(s.sizeLabel || '').replace(/,/g, ' ')},${s.openingQty},${s.soldQty},${s.balanceQty}`
      ),
      '',
      `Total Orders,${this.orderCount},,Revenue,₹${this.revenue.toFixed(2)}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `store_wise_report_${this.selectedLocationId || 'all'}_${this.startDate}_${this.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  get filteredOrders(): OrderRow[] {
    const q = (this.orderSearch || '').trim().toLowerCase();
    if (!q) return this.orders;
    return this.orders.filter((o) =>
      String(o.orderNumber || '').toLowerCase().includes(q) ||
      String(o.customerName || '').toLowerCase().includes(q) ||
      String(o.paymentMethod || '').toLowerCase().includes(q) ||
      String(o.status || '').toLowerCase().includes(q)
    );
  }

  get filteredProductStockGroups(): ProductStockGroup[] {
    const q = (this.stockSearch || '').trim().toLowerCase();
    if (!q) return this.productStockGroups;
    return this.productStockGroups.filter((g) =>
      String(g.productName || '').toLowerCase().includes(q) ||
      String(g.sku || '').toLowerCase().includes(q) ||
      g.sizes.some((s) => String(s.sizeLabel || '').toLowerCase().includes(q))
    );
  }

  toggleProductSizes(productId: string): void {
    if (!productId) return;
    if (this.expandedProductIds.has(productId)) this.expandedProductIds.delete(productId);
    else this.expandedProductIds.add(productId);
  }

  isProductExpanded(productId: string): boolean {
    return this.expandedProductIds.has(productId);
  }

  private buildProductStockGroups(details: StockDetailRow[]): ProductStockGroup[] {
    const map = new Map<string, ProductStockGroup>();
    for (const r of details || []) {
      if (!map.has(r.productId)) {
        map.set(r.productId, {
          productId: r.productId,
          productName: r.productName,
          sku: r.sku,
          openingQty: 0,
          soldQty: 0,
          balanceQty: 0,
          sizes: []
        });
      }
      const g = map.get(r.productId)!;
      g.openingQty += Number(r.openingQty) || 0;
      g.soldQty += Number(r.soldQty) || 0;
      g.balanceQty += Number(r.balanceQty) || 0;
      g.sizes.push(r);
    }
    const groups = Array.from(map.values());
    groups.forEach((g) => g.sizes.sort((a, b) => a.sizeLabel.localeCompare(b.sizeLabel)));
    groups.sort((a, b) => a.productName.localeCompare(b.productName));
    return groups;
  }

  private async loadCurrentStockForLocation(
    locationId: string,
    soldByProductSize: Map<string, number>
  ): Promise<{ totalBalance: number; details: StockDetailRow[] }> {
    try {
      const productsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/products`), limit(500)));
      const details: StockDetailRow[] = [];
      let total = 0;
      productsSnap.docs.forEach((d) => {
        const p = d.data() as any;
        const pid = d.id;
        const productName = String(p?.name || '—');
        const sku = String(p?.sku || '—');

        const pushDetail = (sizeLabel: string, balanceQty: number) => {
          const key = `${pid}__${String(sizeLabel || 'NA').toUpperCase()}`;
          const sold = Math.max(0, Number(soldByProductSize.get(key) || 0));
          const opening = Math.max(0, Number(balanceQty || 0) + sold);
          details.push({
            productId: pid,
            productName,
            sku,
            sizeLabel: String(sizeLabel || 'NA'),
            openingQty: Math.round(opening),
            soldQty: Math.round(sold),
            balanceQty: Math.round(Math.max(0, Number(balanceQty) || 0))
          });
        };

        if (locationId === 'primary') {
          if (p?.useColorVariants && Array.isArray(p?.colorVariants)) {
            total += totalInventoryFromColorVariants(p.colorVariants);
            for (const cv of p.colorVariants || []) {
              for (const sz of cv?.sizes || []) {
                const lbl = String(sz?.label || 'NA').toUpperCase();
                const bal = Math.max(0, Number(sz?.inventory) || 0);
                pushDetail(lbl, bal);
              }
            }
            return;
          }
          const sizes = Array.isArray(p?.sizes) ? p.sizes : [];
          if (sizes.length) {
            for (const sz of sizes) {
              const lbl = String(sz?.label || 'NA').toUpperCase();
              const bal = Math.max(0, Number(sz?.inventory) || 0);
              pushDetail(lbl, bal);
              total += bal;
            }
            return;
          }
          // Fallback when only totalInventory exists without size rows.
          if (typeof p?.totalInventory === 'number') {
            const bal = Math.max(0, Number(p.totalInventory) || 0);
            total += bal;
            pushDetail('NA', bal);
            return;
          }
          return;
        }

        const locationStock = (p?.locationStock && typeof p.locationStock === 'object')
          ? p.locationStock[locationId]
          : null;
        if (!locationStock || typeof locationStock !== 'object') return;
        Object.entries(locationStock).forEach(([label, qty]) => {
          const bal = Math.max(0, Number(qty) || 0);
          total += bal;
          pushDetail(String(label || 'NA').toUpperCase(), bal);
        });
      });
      details.sort((a, b) =>
        a.productName.localeCompare(b.productName) || a.sizeLabel.localeCompare(b.sizeLabel)
      );
      return { totalBalance: Math.max(0, Math.round(total)), details };
    } catch (e) {
      console.error('Failed to load current stock for location', e);
      return { totalBalance: 0, details: [] };
    }
  }
}
