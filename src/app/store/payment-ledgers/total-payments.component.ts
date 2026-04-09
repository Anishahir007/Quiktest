import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import {
  isAbandonedOrder,
  isDraftLikeOrder,
  mergeCreditNotePayments,
  money
} from './ledger-helpers';
import { isDateInYmdRange } from './ledger-filters.util';
import { paymentAmountBucket, type PaymentModeBucket } from './ledger-payment-modes.util';

export interface TotalPaymentsCustomerRow {
  rowTrackId: string;
  customerName: string;
  phone: string;
  cash: number;
  online: number;
  creditNote: number;
  other: number;
  total: number;
  orderLineCount: number;
}

@Component({
  standalone: true,
  selector: 'app-total-payments',
  imports: [CommonModule, FormsModule],
  templateUrl: './total-payments.component.html',
  styleUrls: ['./total-payments.component.scss']
})
export class TotalPaymentsComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = true;
  dateFrom = '';
  dateTo = '';
  search = '';

  private allOrders: any[] = [];
  private allCustomerRows: TotalPaymentsCustomerRow[] = [];
  tableRows: TotalPaymentsCustomerRow[] = [];

  totalCash = 0;
  totalOnline = 0;
  totalCreditNote = 0;
  totalOther = 0;
  grandTotal = 0;
  customersWithPayments = 0;
  contributingOrderCount = 0;

  pageSize = 25;
  currentPage = 0;

  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore
  ) {}

  ngOnInit(): void {
    const slug = this.resolveStoreSlug(this.route);
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.load();
  }

  private resolveStoreSlug(route: ActivatedRoute): string | null {
    let r: ActivatedRoute | null = route;
    while (r) {
      const s = r.snapshot.paramMap.get('slug');
      if (s) return s;
      r = r.parent;
    }
    return null;
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private load(): void {
    const ref = collection(this.firestore, `stores/${this.storeId}/orders`);
    this.sub = collectionData(ref, { idField: 'id' }).subscribe({
      next: (orders: any[]) => {
        this.allOrders = orders;
        this.rebuild();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  private toDate(v: any): Date | null {
    if (v == null) return null;
    if (typeof v === 'number' && !isNaN(v)) {
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v?.toDate === 'function') {
      try {
        const d = v.toDate();
        return d instanceof Date && !isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    const sec =
      typeof v?.seconds === 'number' ? v.seconds : typeof v?._seconds === 'number' ? v._seconds : null;
    if (sec != null) {
      const d = new Date(sec * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  private customerKey(o: any): { key: string; name: string; phone: string } {
    const name =
      `${o.firstName || ''} ${o.lastName || ''}`.trim() ||
      String(o.customerName || '').trim() ||
      '—';
    const phone = String(o.phone || '').trim();
    const cid = String(o.customerId || '').trim();
    const key = cid || (phone ? `ph:${phone}` : `nm:${name.toLowerCase()}`);
    return { key, name, phone };
  }

  private rebuild(): void {
    const orders = this.allOrders;
    type Agg = {
      customerName: string;
      phone: string;
      cash: number;
      online: number;
      creditNote: number;
      other: number;
      total: number;
      orderLineCount: number;
    };
    const map = new Map<string, Agg>();
    let contributingOrders = 0;

    for (const o of orders) {
      if (isAbandonedOrder(o) || isDraftLikeOrder(o)) continue;
      const created = this.toDate(o.createdAt);
      if (!isDateInYmdRange(created, this.dateFrom, this.dateTo)) continue;

      const payments = mergeCreditNotePayments(o);
      let orderPaidSum = 0;
      for (const p of payments) {
        orderPaidSum += money(p?.amount || 0);
      }
      if (orderPaidSum < 0.01) continue;

      contributingOrders++;
      const { key, name, phone } = this.customerKey(o);
      if (!map.has(key)) {
        map.set(key, {
          customerName: name,
          phone: phone || '—',
          cash: 0,
          online: 0,
          creditNote: 0,
          other: 0,
          total: 0,
          orderLineCount: 0
        });
      }
      const row = map.get(key)!;
      row.orderLineCount += 1;

      for (const p of payments) {
        const amt = money(Number(p?.amount || 0));
        if (amt < 0.01) continue;
        const b: PaymentModeBucket = paymentAmountBucket(p?.mode);
        if (b === 'cash') row.cash = money(row.cash + amt);
        else if (b === 'online') row.online = money(row.online + amt);
        else if (b === 'creditNote') row.creditNote = money(row.creditNote + amt);
        else row.other = money(row.other + amt);
        row.total = money(row.total + amt);
      }
    }

    this.contributingOrderCount = contributingOrders;

    const list: TotalPaymentsCustomerRow[] = [];
    let tc = 0,
      to = 0,
      tn = 0,
      tu = 0,
      tg = 0;

    for (const [k, v] of map) {
      if (v.total < 0.01) continue;
      tc += v.cash;
      to += v.online;
      tn += v.creditNote;
      tu += v.other;
      tg += v.total;
      list.push({
        rowTrackId: k,
        customerName: v.customerName,
        phone: v.phone,
        cash: v.cash,
        online: v.online,
        creditNote: v.creditNote,
        other: v.other,
        total: v.total,
        orderLineCount: v.orderLineCount
      });
    }

    list.sort((a, b) => b.total - a.total);
    this.allCustomerRows = list;
    this.totalCash = money(tc);
    this.totalOnline = money(to);
    this.totalCreditNote = money(tn);
    this.totalOther = money(tu);
    this.grandTotal = money(tg);
    this.customersWithPayments = list.length;
    this.currentPage = 0;
    this.applySearch();
  }

  onDateChange(): void {
    this.rebuild();
  }

  onSearchChange(): void {
    this.currentPage = 0;
    this.applySearch();
  }

  clearFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.search = '';
    this.rebuild();
  }

  private applySearch(): void {
    const q = this.search.trim().toLowerCase();
    this.tableRows = !q
      ? [...this.allCustomerRows]
      : this.allCustomerRows.filter(
          (r) =>
            r.customerName.toLowerCase().includes(q) ||
            r.phone.toLowerCase().includes(q) ||
            r.rowTrackId.toLowerCase().includes(q)
        );
  }

  get pagedRows(): TotalPaymentsCustomerRow[] {
    const start = this.currentPage * this.pageSize;
    return this.tableRows.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.tableRows.length / this.pageSize));
  }

  prevPage(): void {
    this.currentPage = Math.max(0, this.currentPage - 1);
  }

  nextPage(): void {
    this.currentPage = Math.min(this.totalPages - 1, this.currentPage + 1);
  }

  exportCsv(): void {
    if (!this.tableRows.length) return;
    const headers = [
      'Customer',
      'Phone',
      'Cash',
      'Online',
      'Credit_note',
      'Other',
      'Total',
      'Orders'
    ];
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [
      headers.join(','),
      ...this.tableRows.map((r) =>
        [
          esc(r.customerName),
          esc(r.phone),
          r.cash,
          r.online,
          r.creditNote,
          r.other,
          r.total,
          r.orderLineCount
        ].join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `total-payments_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
