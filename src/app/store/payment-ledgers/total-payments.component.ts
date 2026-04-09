import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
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
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './total-payments.component.html',
  styleUrls: ['./total-payments.component.scss']
})
export class TotalPaymentsComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = true;
  dateFrom = '';
  dateTo = '';

  private allOrders: any[] = [];
  tableRows: Array<TotalPaymentsCustomerRow & {
    cashDisplay: string;
    onlineDisplay: string;
    creditNoteDisplay: string;
    otherDisplay: string;
    totalDisplay: string;
  }> = [];

  totalCash = 0;
  totalOnline = 0;
  totalCreditNote = 0;
  totalOther = 0;
  grandTotal = 0;
  customersWithPayments = 0;
  contributingOrderCount = 0;

  tableColumns = [
    { label: 'Customer', field: 'customerName' },
    { label: 'Phone', field: 'phone' },
    { label: 'Cash', field: 'cashDisplay' },
    { label: 'Online', field: 'onlineDisplay' },
    { label: 'Credit note', field: 'creditNoteDisplay' },
    { label: 'Other', field: 'otherDisplay' },
    { label: 'Total', field: 'totalDisplay' },
    { label: 'Orders', field: 'orderLineCount' }
  ];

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

    const list: Array<TotalPaymentsCustomerRow & {
      cashDisplay: string;
      onlineDisplay: string;
      creditNoteDisplay: string;
      otherDisplay: string;
      totalDisplay: string;
    }> = [];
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
        orderLineCount: v.orderLineCount,
        cashDisplay: this.formatMoney(v.cash),
        onlineDisplay: this.formatMoney(v.online),
        creditNoteDisplay: this.formatMoney(v.creditNote),
        otherDisplay: this.formatMoney(v.other),
        totalDisplay: this.formatMoney(v.total)
      });
    }

    list.sort((a, b) => b.total - a.total);
    this.tableRows = list;
    this.totalCash = money(tc);
    this.totalOnline = money(to);
    this.totalCreditNote = money(tn);
    this.totalOther = money(tu);
    this.grandTotal = money(tg);
    this.customersWithPayments = list.length;
  }

  onDateChange(): void {
    this.rebuild();
  }

  clearFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.rebuild();
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
