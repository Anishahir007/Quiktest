import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData, doc, updateDoc } from '@angular/fire/firestore';
import { Subscription, combineLatest } from 'rxjs';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import {
  isAbandonedOrder,
  isDraftLikeOrder,
  isPoSalesDraftForLedger,
  draftHasLedgerAmounts,
  money,
  orderBalanceAmount,
  orderPaidAmount,
  orderPayableAmount
} from './ledger-helpers';
import { dateRangeActive, isDateInYmdRange } from './ledger-filters.util';

export interface CustomerLedgerLine {
  orderId: string;
  /** `draft` = `draftOrders/{orderId}` (manufacturer PO); `order` = main orders */
  docType: 'order' | 'draft';
  /** Short label for UI (e.g. Draft SO #3) */
  lineLabel: string;
  createdAt: Date | null;
  discount: number;
  payable: number;
  paid: number;
  balance: number;
  paymentCount: number;
  status: string;
}

export interface CustomerLedgerRow {
  key: string;
  customerId: string;
  name: string;
  phone: string;
  lines: CustomerLedgerLine[];
  orderCount: number;
  totalDiscount: number;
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
      totalDiscountDisplay: string;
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
    { label: 'Discount', field: 'totalDiscountDisplay' },
    { label: 'Invoice / payable', field: 'totalPayableDisplay' },
    { label: 'Paid', field: 'totalPaidDisplay' },
    { label: 'Net balance', field: 'netBalanceDisplay' },
    { label: 'Status', field: 'statusBucket' }
  ];

  totalReceivable = 0;
  totalAdvance = 0;
  partiesWithDue = 0;
  selectedCustomerKey = '';
  selectedOrderId = '';
  recordingPayment = false;
  buyerPaymentForm = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'cash',
    reference: '',
    notes: ''
  };

  private sub?: Subscription;
  private docById = new Map<string, { type: 'order' | 'draft'; data: any }>();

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
    const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const draftsRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
    this.sub = combineLatest([
      collectionData(ordersRef, { idField: 'id' }),
      collectionData(draftsRef, { idField: 'id' })
    ]).subscribe({
      next: ([orders, drafts]) => {
        this.docById.clear();
        for (const o of orders || []) {
          this.docById.set(String(o?.id || ''), { type: 'order', data: o });
        }
        for (const d of drafts || []) {
          this.docById.set(String(d?.id || ''), { type: 'draft', data: d });
        }
        this.rows = this.buildRows(orders || [], drafts || []);
        if (this.selectedCustomerKey && !this.rows.find((r) => r.key === this.selectedCustomerKey)) {
          this.selectedCustomerKey = '';
          this.selectedOrderId = '';
        }
        this.applyFilter();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  private buildRows(orders: any[], drafts: any[]): CustomerLedgerRow[] {
    const map = new Map<string, CustomerLedgerRow>();

    const pushLine = (raw: any, docType: 'order' | 'draft') => {
      const payable = orderPayableAmount(raw);
      const discount = money(Number(raw?.discount ?? raw?.discounts ?? 0));
      const paid = orderPaidAmount(raw);
      const balance = orderBalanceAmount(raw);
      if (payable <= 0 && paid <= 0) return;

      const name =
        `${raw.firstName || ''} ${raw.lastName || ''}`.trim() ||
        String(raw.customerName || '').trim() ||
        '—';
      const phone = String(raw.phone || '').trim();
      const cid = String(raw.customerId || '').trim();
      const key = cid || (phone ? `ph:${phone}` : `nm:${name.toLowerCase()}`);

      const so = raw.salesOrderNumber;
      const refNo = String(raw.orderNumber || '').trim();
      const lineLabel =
        docType === 'draft'
          ? so != null && Number(so) > 0
            ? `Draft SO #${so}${refNo ? ` · ${refNo}` : ''}`
            : `Draft PO${refNo ? ` · ${refNo}` : ''} · ${raw.id}`
          : String(refNo || raw.id);

      const line: CustomerLedgerLine = {
        orderId: raw.id,
        docType,
        lineLabel,
        createdAt: this.toDate(raw.createdAt),
        discount,
        payable,
        paid,
        balance,
        paymentCount: Array.isArray(raw?.payments) ? raw.payments.length : 0,
        status: docType === 'draft' ? `Draft PO` : String(raw.status || '—')
      };

      const existing = map.get(key);
      if (existing) {
        existing.lines.push(line);
        existing.orderCount = existing.lines.length;
        existing.totalDiscount = money(existing.totalDiscount + discount);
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
          totalDiscount: discount,
          totalPayable: payable,
          totalPaid: paid,
          netBalance: balance
        });
      }
    };

    for (const raw of orders) {
      if (isAbandonedOrder(raw) || isDraftLikeOrder(raw)) continue;
      pushLine(raw, 'order');
    }

    for (const raw of drafts) {
      if (isAbandonedOrder(raw)) continue;
      if (!isPoSalesDraftForLedger(raw) || !draftHasLedgerAmounts(raw)) continue;
      pushLine(raw, 'draft');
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

  onCustomerChange(): void {
    const row = this.selectedCustomerRow;
    if (!row) {
      this.selectedOrderId = '';
      return;
    }
    const firstDue = row.lines.find((x) => x.balance > 0.01);
    this.selectedOrderId = firstDue?.orderId || row.lines[0]?.orderId || '';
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
      totalDiscountDisplay: this.formatMoney(r.totalDiscount),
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
    const totalDiscount = money(lines.reduce((s, l) => s + l.discount, 0));
    const totalPaid = money(lines.reduce((s, l) => s + l.paid, 0));
    const netBalance = money(lines.reduce((s, l) => s + l.balance, 0));
    return {
      ...r,
      lines,
      orderCount: lines.length,
      totalDiscount,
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

  get selectedCustomerRow(): CustomerLedgerRow | null {
    const key = String(this.selectedCustomerKey || '').trim();
    if (!key) return null;
    return this.rows.find((r) => r.key === key) || null;
  }

  get selectedOrderPending(): number {
    const row = this.selectedCustomerRow;
    if (!row || !this.selectedOrderId) return 0;
    const ln = row.lines.find((x) => x.orderId === this.selectedOrderId);
    return Number(ln?.balance || 0);
  }

  async recordBuyerPayment(): Promise<void> {
    const row = this.selectedCustomerRow;
    const orderId = String(this.selectedOrderId || '').trim();
    if (!row) return;
    if (!orderId) return;
    const amount = Number(this.buyerPaymentForm.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const pending = this.selectedOrderPending;
    if (pending <= 0.01 || amount - pending > 0.01) return;
    const ln = row.lines.find((x) => x.orderId === orderId);
    const wrapped = this.docById.get(orderId);
    const raw = wrapped?.data;
    if (!raw || !ln) return;

    const payments = Array.isArray(raw?.payments) ? [...raw.payments] : [];
    const entry = {
      amount: money(amount),
      mode: String(this.buyerPaymentForm.mode || 'cash'),
      reference: String(this.buyerPaymentForm.reference || '').trim(),
      note: String(this.buyerPaymentForm.notes || '').trim(),
      paidAt: new Date(String(this.buyerPaymentForm.paymentDate || '')),
      createdAt: new Date(),
      source: 'customer-ledger'
    };
    const nextPayments = [...payments, entry];
    const nextPaid = money(nextPayments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0));
    const payable = orderPayableAmount(raw);
    const nextBalance = money(payable - nextPaid);
    this.recordingPayment = true;
    try {
      const path =
        ln.docType === 'draft'
          ? `stores/${this.storeId}/draftOrders/${orderId}`
          : `stores/${this.storeId}/orders/${orderId}`;
      await updateDoc(doc(this.firestore, path), {
        payments: nextPayments,
        paidAmount: nextPaid,
        balance: nextBalance,
        updatedAt: new Date()
      } as any);
      this.buyerPaymentForm = {
        ...this.buyerPaymentForm,
        amount: 0,
        reference: '',
        notes: ''
      };
    } finally {
      this.recordingPayment = false;
    }
  }

}
