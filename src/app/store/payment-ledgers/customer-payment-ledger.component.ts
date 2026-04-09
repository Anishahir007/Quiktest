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
  money,
  orderBalanceAmount,
  orderPaidAmount,
  orderPayableAmount
} from './ledger-helpers';
import { dateRangeActive, isDateInYmdRange } from './ledger-filters.util';

export interface CustomerLedgerLine {
  orderId: string;
  createdAt: Date | null;
  payable: number;
  paid: number;
  balance: number;
  status: string;
}

export interface CustomerLedgerRow {
  key: string;
  customerId: string;
  name: string;
  phone: string;
  lines: CustomerLedgerLine[];
  orderCount: number;
  totalPayable: number;
  totalPaid: number;
  /** Positive = customer owes (receivable); negative = advance / overpayment */
  netBalance: number;
}

@Component({
  standalone: true,
  selector: 'app-customer-payment-ledger',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './customer-payment-ledger.component.html',
  styleUrls: ['./customer-payment-ledger.component.scss', './ledger-page.styles.scss']
})
export class CustomerPaymentLedgerComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = true;
  rows: CustomerLedgerRow[] = [];
  filteredRows: Array<
    CustomerLedgerRow & {
      orderCountDisplay: string;
      totalPayableDisplay: string;
      totalPaidDisplay: string;
      netBalanceDisplay: string;
      statusBucket: string;
    }
  > = [];
  dateFrom = '';
  dateTo = '';
  /** '' | 'due' | 'advance' | 'settled' */
  balanceFilter = '';
  tableColumns = [
    { label: 'Customer', field: 'name' },
    { label: 'Phone', field: 'phone' },
    { label: 'Customer ID', field: 'customerId' },
    { label: 'Orders', field: 'orderCountDisplay' },
    { label: 'Invoice / payable', field: 'totalPayableDisplay' },
    { label: 'Paid', field: 'totalPaidDisplay' },
    { label: 'Net balance', field: 'netBalanceDisplay' },
    { label: 'Status', field: 'statusBucket' }
  ];

  totalReceivable = 0;
  totalAdvance = 0;
  partiesWithDue = 0;

  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.load();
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

  private buildRows(orders: any[]): CustomerLedgerRow[] {
    const map = new Map<string, CustomerLedgerRow>();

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

      const line: CustomerLedgerLine = {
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

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v?.toDate?.()) return v.toDate();
    if (v instanceof Date) return v;
    return null;
  }

  onFilterChange(): void {
    this.applyFilter();
  }

  clearFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.balanceFilter = '';
    this.applyFilter();
  }

  private applyFilter(): void {
    let list: CustomerLedgerRow[] = this.rows.map((r) => this.rowForDateRange(r)).filter((x): x is CustomerLedgerRow => x != null);

    if (this.balanceFilter === 'due') {
      list = list.filter((r) => r.netBalance > 0.01);
    } else if (this.balanceFilter === 'advance') {
      list = list.filter((r) => r.netBalance < -0.01);
    } else if (this.balanceFilter === 'settled') {
      list = list.filter((r) => r.netBalance >= -0.01 && r.netBalance <= 0.01);
    }

    this.filteredRows = list.map((r) => ({
      ...r,
      orderCountDisplay: String(r.orderCount || 0),
      totalPayableDisplay: this.formatMoney(r.totalPayable),
      totalPaidDisplay: this.formatMoney(r.totalPaid),
      netBalanceDisplay: this.formatMoney(r.netBalance),
      statusBucket: this.balanceLabel(r.netBalance)
    }));
    this.computeTotalsFrom(list);
  }

  /** When date range set: only orders whose date falls in range; re-aggregate customer row. */
  private rowForDateRange(r: CustomerLedgerRow): CustomerLedgerRow | null {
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

  private computeTotalsFrom(source: CustomerLedgerRow[]): void {
    let recv = 0;
    let adv = 0;
    let dueParties = 0;
    for (const r of source) {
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
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  balanceLabel(net: number): string {
    if (net > 0.01) return 'Due';
    if (net < -0.01) return 'Advance';
    return 'Settled';
  }

}
