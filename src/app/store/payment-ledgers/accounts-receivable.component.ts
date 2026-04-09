import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import {
  isAbandonedOrder,
  isDraftLikeOrder,
  money,
  orderBalanceAmount,
  orderPaidAmount,
  orderPayableAmount
} from './ledger-helpers';
import { dateRangeActive, isDateInYmdRange } from './ledger-filters.util';

export interface ArOrderLine {
  orderId: string;
  createdAt: Date | null;
  payable: number;
  paid: number;
  balance: number;
  status: string;
}

export interface ArCustomerRow {
  key: string;
  customerId: string;
  name: string;
  phone: string;
  lines: ArOrderLine[];
  orderCount: number;
  totalPayable: number;
  totalPaid: number;
  netBalance: number;
}

@Component({
  standalone: true,
  selector: 'app-accounts-receivable',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './accounts-receivable.component.html',
  styleUrls: ['./accounts-receivable.component.scss']
})
export class AccountsReceivableComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = true;
  rows: ArCustomerRow[] = [];
  filteredRows: ArCustomerRow[] = [];
  search = '';
  dateFrom = '';
  dateTo = '';
  balanceFilter = '';
  expandedKey: string | null = null;

  /** KPIs — outstanding amounts customers owe you */
  totalReceivable = 0;
  totalAdvance = 0;
  partiesWithDue = 0;
  /** Gross for current filter */
  sumPayable = 0;
  sumPaid = 0;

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
        this.rows = this.buildRows(orders);
        this.applyFilter();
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

  private buildRows(orders: any[]): ArCustomerRow[] {
    const map = new Map<string, ArCustomerRow>();

    for (const raw of orders) {
      if (isAbandonedOrder(raw) || isDraftLikeOrder(raw)) continue;
      const payable = orderPayableAmount(raw);
      const paid = orderPaidAmount(raw);
      const balance = orderBalanceAmount(raw);
      if (payable <= 0 && paid <= 0) continue;

      const name =
        `${raw.firstName || ''} ${raw.lastName || ''}`.trim() ||
        String(raw.customerName || '').trim() ||
        '—';
      const phone = String(raw.phone || '').trim();
      const cid = String(raw.customerId || '').trim();
      const key = cid || (phone ? `ph:${phone}` : `nm:${name.toLowerCase()}`);

      const line: ArOrderLine = {
        orderId: raw.id,
        createdAt: this.toDate(raw.createdAt),
        payable,
        paid,
        balance,
        status: String(raw.status || '—')
      };

      const existing = map.get(key);
      if (existing) {
        existing.lines.push(line);
        existing.orderCount = existing.lines.length;
        existing.totalPayable = money(existing.totalPayable + payable);
        existing.totalPaid = money(existing.totalPaid + paid);
        existing.netBalance = money(existing.netBalance + balance);
      } else {
        map.set(key, {
          key,
          customerId: cid,
          name,
          phone,
          lines: [line],
          orderCount: 1,
          totalPayable: payable,
          totalPaid: paid,
          netBalance: balance
        });
      }
    }

    return [...map.values()].sort(
      (a, b) => Math.max(0, b.netBalance) - Math.max(0, a.netBalance)
    );
  }

  onSearchChange(): void {
    this.applyFilter();
  }

  onFilterChange(): void {
    this.applyFilter();
  }

  clearFilters(): void {
    this.search = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.balanceFilter = '';
    this.applyFilter();
  }

  private applyFilter(): void {
    let list: ArCustomerRow[] = this.rows
      .map((r) => this.rowForDateRange(r))
      .filter((x): x is ArCustomerRow => x != null);

    if (this.balanceFilter === 'due') {
      list = list.filter((r) => r.netBalance > 0.01);
    } else if (this.balanceFilter === 'advance') {
      list = list.filter((r) => r.netBalance < -0.01);
    } else if (this.balanceFilter === 'settled') {
      list = list.filter((r) => r.netBalance >= -0.01 && r.netBalance <= 0.01);
    }

    const q = this.search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          r.customerId.toLowerCase().includes(q)
      );
    }

    this.filteredRows = list;
    this.computeTotalsFrom(list);
  }

  private rowForDateRange(r: ArCustomerRow): ArCustomerRow | null {
    if (!dateRangeActive(this.dateFrom, this.dateTo)) {
      return r;
    }
    const lines = r.lines.filter((ln) => isDateInYmdRange(ln.createdAt, this.dateFrom, this.dateTo));
    if (lines.length === 0) return null;
    const totalPayable = money(lines.reduce((s, l) => s + l.payable, 0));
    const totalPaid = money(lines.reduce((s, l) => s + l.paid, 0));
    const netBalance = money(lines.reduce((s, l) => s + l.balance, 0));
    return {
      ...r,
      lines,
      orderCount: lines.length,
      totalPayable,
      totalPaid,
      netBalance
    };
  }

  private computeTotalsFrom(source: ArCustomerRow[]): void {
    let recv = 0;
    let adv = 0;
    let dueParties = 0;
    let sp = 0;
    let spd = 0;
    for (const r of source) {
      sp += r.totalPayable;
      spd += r.totalPaid;
      if (r.netBalance > 0.01) {
        recv += r.netBalance;
        dueParties++;
      } else if (r.netBalance < -0.01) {
        adv += Math.abs(r.netBalance);
      }
    }
    this.totalReceivable = money(recv);
    this.totalAdvance = money(adv);
    this.partiesWithDue = dueParties;
    this.sumPayable = money(sp);
    this.sumPaid = money(spd);
  }

  toggleExpand(key: string): void {
    this.expandedKey = this.expandedKey === key ? null : key;
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  balanceLabel(net: number): string {
    if (net > 0.01) return 'Due';
    if (net < -0.01) return 'Advance';
    return 'Settled';
  }

  balanceClass(net: number): string {
    if (net > 0.01) return 'badge-due';
    if (net < -0.01) return 'badge-adv';
    return 'badge-ok';
  }

  exportCsv(): void {
    if (!this.filteredRows.length) return;
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const hdr = ['Customer', 'Phone', 'CustomerId', 'Orders', 'Payable', 'Paid', 'Net_balance', 'Status_bucket'];
    const lines = [
      hdr.join(','),
      ...this.filteredRows.map((r) =>
        [
          esc(r.name),
          esc(r.phone),
          esc(r.customerId),
          r.orderCount,
          r.totalPayable,
          r.totalPaid,
          r.netBalance,
          esc(this.balanceLabel(r.netBalance))
        ].join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `accounts-receivable_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
