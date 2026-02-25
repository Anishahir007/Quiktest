import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, query, orderBy, limit } from '@angular/fire/firestore';

export interface OrderBySalesPerson {
  orderId: string;
  orderNumber: string;
  createdAt: Date;
  total: number;
  customerName?: string;
}

export interface SalesPersonRow {
  salesPersonId: string | null;
  salesPersonName: string;
  orderCount: number;
  totalAmount: number;
  totalCommission: number;
  orders: OrderBySalesPerson[];
}

@Component({
  selector: 'app-sales-person-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sales-person-report.component.html',
  styleUrls: ['./sales-person-report.component.css']
})
export class SalesPersonReportComponent implements OnInit {
  storeId = '';
  loading = false;
  startDate = '';
  endDate = '';
  rows: SalesPersonRow[] = [];
  grandTotalOrders = 0;
  grandTotalAmount = 0;
  expandedRowKey: string | null = null;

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
    this.loadReport();
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async loadReport(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const q = query(ordersRef, orderBy('createdAt', 'desc'), limit(3000));
      const snap = await getDocs(q);
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const map = new Map<string, { name: string; count: number; total: number; commission: number; orders: OrderBySalesPerson[] }>();
      snap.docs.forEach(d => {
        const data = d.data();
        const created = data['createdAt'];
        const createdMs = created?.toMillis?.() ?? (created?.seconds ? created.seconds * 1000 : 0);
        if (createdMs < startMs || createdMs > endMs) return;
        const total = Number(data['total']) || 0;
        const commission = Number(data['salesPersonCommissionAmount']) || 0;
        const id = data['salesPersonId'] ?? null;
        const name = (data['salesPersonName'] || '').trim() || (id ? 'Unknown' : 'Unassigned');
        const key = id ?? '__unassigned__';
        if (!map.has(key)) {
          map.set(key, { name: key === '__unassigned__' ? 'Unassigned' : name, count: 0, total: 0, commission: 0, orders: [] });
        }
        const row = map.get(key)!;
        row.count += 1;
        row.total += total;
        row.commission += commission;
        const orderNumber = data['orderNumber'] || d.id;
        const createdAt = created?.toDate?.() ?? new Date(createdMs);
        const customerName = [data['firstName'], data['lastName']].filter(Boolean).join(' ').trim() || undefined;
        row.orders.push({
          orderId: d.id,
          orderNumber: String(orderNumber),
          createdAt,
          total: Math.round(total * 100) / 100,
          customerName
        });
      });
      this.rows = Array.from(map.entries()).map(([id, r]) => ({
        salesPersonId: id === '__unassigned__' ? null : id,
        salesPersonName: r.name,
        orderCount: r.count,
        totalAmount: Math.round(r.total * 100) / 100,
        totalCommission: Math.round(r.commission * 100) / 100,
        orders: r.orders.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      })).sort((a, b) => b.totalAmount - a.totalAmount);
      this.grandTotalOrders = this.rows.reduce((s, r) => s + r.orderCount, 0);
      this.grandTotalAmount = this.rows.reduce((s, r) => s + r.totalAmount, 0);
    } catch (err) {
      console.error('Sales person report error', err);
      this.rows = [];
      this.grandTotalOrders = 0;
      this.grandTotalAmount = 0;
    } finally {
      this.loading = false;
    }
  }

  toggleOrders(row: SalesPersonRow): void {
    const key = row.salesPersonId ?? row.salesPersonName;
    this.expandedRowKey = this.expandedRowKey === key ? null : key;
  }

  isExpanded(row: SalesPersonRow): boolean {
    const key = row.salesPersonId ?? row.salesPersonName;
    return this.expandedRowKey === key;
  }

  get grandTotalCommission(): number {
    return this.rows.reduce((s, r) => s + r.totalCommission, 0);
  }

  exportCsv(): void {
    const lines: string[] = [
      'Sales Person,Order Count,Total Amount (₹),Total Commission (₹)',
      ...this.rows.map(r => `${r.salesPersonName},${r.orderCount},${r.totalAmount.toFixed(2)},${r.totalCommission.toFixed(2)}`),
      '',
      `Grand Total,${this.grandTotalOrders},${this.grandTotalAmount.toFixed(2)},${this.grandTotalCommission.toFixed(2)}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sales_person_report_${this.startDate}_${this.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
