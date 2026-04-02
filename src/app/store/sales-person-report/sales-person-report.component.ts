import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';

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
  paidCommission: number;
  pendingCommission: number;
  orders: OrderBySalesPerson[];
}

@Component({
  selector: 'app-sales-person-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sales-person-report.component.html',
  styleUrls: ['./sales-person-report.component.css']
})
export class SalesPersonReportComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = false;
  startDate = '';
  endDate = '';
  rows: SalesPersonRow[] = [];
  grandTotalOrders = 0;
  grandTotalAmount = 0;
  expandedRowKey: string | null = null;
  private ordersSub?: Subscription;
  private payoutsSub?: Subscription;
  private cachedOrders: any[] = [];
  private cachedPayouts: any[] = [];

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
    this.bindLiveData();
  }

  ngOnDestroy(): void {
    this.ordersSub?.unsubscribe();
    this.payoutsSub?.unsubscribe();
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private bindLiveData(): void {
    if (!this.storeId) return;
    this.ordersSub?.unsubscribe();
    this.payoutsSub?.unsubscribe();
    const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const payoutRef = collection(this.firestore, `stores/${this.storeId}/salesPersonCommissionPayments`);
    this.ordersSub = collectionData(ordersRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.cachedOrders = rows || [];
        this.loadReport();
      },
      error: (err) => {
        console.error('Sales person orders stream error', err);
        this.cachedOrders = [];
        this.loadReport();
      }
    });
    this.payoutsSub = collectionData(payoutRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.cachedPayouts = rows || [];
        this.loadReport();
      },
      error: (err) => {
        console.error('Sales person payouts stream error', err);
        this.cachedPayouts = [];
        this.loadReport();
      }
    });
  }

  loadReport(): void {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const map = new Map<string, {
        name: string;
        count: number;
        total: number;
        commission: number;
        paidCommission: number;
        orders: OrderBySalesPerson[];
      }>();
      (this.cachedOrders || []).forEach((order) => {
        const dId = String(order?.id || '');
        const data = order || {};
        const created = data['createdAt'];
        const createdMs = created?.toMillis?.() ?? (created?.seconds ? created.seconds * 1000 : 0);
        if (createdMs < startMs || createdMs > endMs) return;
        const total = Number(data['total']) || 0;
        const commission = Number(data['salesPersonCommissionAmount']) || 0;
        const id = data['salesPersonId'] ?? null;
        const name = (data['salesPersonName'] || '').trim() || (id ? 'Unknown' : 'Unassigned');
        const key = id ?? '__unassigned__';
        if (!map.has(key)) {
          map.set(key, {
            name: key === '__unassigned__' ? 'Unassigned' : name,
            count: 0,
            total: 0,
            commission: 0,
            paidCommission: 0,
            orders: []
          });
        }
        const row = map.get(key)!;
        row.count += 1;
        row.total += total;
        row.commission += commission;
        const orderNumber = data['orderNumber'] || dId;
        const createdAt = created?.toDate?.() ?? new Date(createdMs);
        const customerName = [data['firstName'], data['lastName']].filter(Boolean).join(' ').trim() || undefined;
        row.orders.push({
          orderId: dId,
          orderNumber: String(orderNumber),
          createdAt,
          total: Math.round(total * 100) / 100,
          customerName
        });
      });
      (this.cachedPayouts || []).forEach((data: any) => {
        const created = data['createdAt'];
        const createdMs = created?.toMillis?.() ?? (created?.seconds ? created.seconds * 1000 : 0);
        if (createdMs < startMs || createdMs > endMs) return;
        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const key = salesPersonId ?? '__unassigned__';
        if (!map.has(key)) {
          map.set(key, {
            name: key === '__unassigned__' ? 'Unassigned' : salesPersonName,
            count: 0,
            total: 0,
            commission: 0,
            paidCommission: 0,
            orders: []
          });
        }
        const row = map.get(key)!;
        row.paidCommission += Number(data['amount']) || 0;
      });

      this.rows = Array.from(map.entries()).map(([id, r]) => ({
        salesPersonId: id === '__unassigned__' ? null : id,
        salesPersonName: r.name,
        orderCount: r.count,
        totalAmount: Math.round(r.total * 100) / 100,
        totalCommission: Math.round(r.commission * 100) / 100,
        paidCommission: Math.round(r.paidCommission * 100) / 100,
        pendingCommission: Math.max(0, Math.round((r.commission - r.paidCommission) * 100) / 100),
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

  get grandTotalCommissionPaid(): number {
    return this.rows.reduce((s, r) => s + r.paidCommission, 0);
  }

  get grandTotalCommissionPending(): number {
    return this.rows.reduce((s, r) => s + r.pendingCommission, 0);
  }

  exportCsv(): void {
    const lines: string[] = [
      'Sales Person,Order Count,Total Amount (₹),Total Commission (₹),Commission Paid (₹),Commission Pending (₹)',
      ...this.rows.map(r => `${r.salesPersonName},${r.orderCount},${r.totalAmount.toFixed(2)},${r.totalCommission.toFixed(2)},${r.paidCommission.toFixed(2)},${r.pendingCommission.toFixed(2)}`),
      '',
      `Grand Total,${this.grandTotalOrders},${this.grandTotalAmount.toFixed(2)},${this.grandTotalCommission.toFixed(2)},${this.grandTotalCommissionPaid.toFixed(2)},${this.grandTotalCommissionPending.toFixed(2)}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sales_person_report_${this.startDate}_${this.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
