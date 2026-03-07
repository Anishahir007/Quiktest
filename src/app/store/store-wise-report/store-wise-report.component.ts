import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, getDoc, doc, query, orderBy, limit } from '@angular/fire/firestore';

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
      const snap = await getDocs(collection(this.firestore, `stores/${this.storeId}/locations`));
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
      this.paymentBreakdown = Array.from(payMap.entries())
        .map(([method, v]) => ({ method: method.charAt(0).toUpperCase() + method.slice(1), count: v.count, total: Math.round(v.total * 100) / 100 }))
        .sort((a, b) => b.total - a.total);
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
      `Total Orders,${this.orderCount},,Revenue,₹${this.revenue.toFixed(2)}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `store_wise_report_${this.selectedLocationId || 'all'}_${this.startDate}_${this.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
