import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import {
  isAbandonedOrder,
  isDraftLikeOrder,
  isPurchaseCancelled,
  money,
  orderPayableAmount,
  purchaseGrandTotal
} from './ledger-helpers';
import { dateRangeActive, isDateInYmdRange } from './ledger-filters.util';

export interface PlOrderLine {
  orderId: string;
  createdAt: Date | null;
  payable: number;
  status: string;
}

export interface PlPurchaseLine {
  purchaseId: string;
  invoiceNo: string;
  invoiceDate: Date | null;
  total: number;
}

export interface PlExpenseLine {
  expenseId: string;
  date: Date | null;
  label: string;
  totalAmount: number;
}

@Component({
  standalone: true,
  selector: 'app-profit-loss',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './profit-loss.component.html',
  styleUrls: ['./profit-loss.component.scss']
})
export class ProfitLossComponent implements OnInit {
  storeId = '';
  loading = true;
  dateFrom = '';
  dateTo = '';

  orderLines: PlOrderLine[] = [];
  purchaseLines: PlPurchaseLine[] = [];
  expenseLines: PlExpenseLine[] = [];

  revenueSales = 0;
  purchaseSpend = 0;
  operatingExpenses = 0;
  grossContribution = 0;
  netOperating = 0;

  orderCount = 0;
  purchaseCount = 0;
  expenseCount = 0;

  showRevenueDetail = false;
  showPurchaseDetail = false;
  showExpenseDetail = false;
  orderRows: Array<PlOrderLine & { createdAtDisplay: string; payableDisplay: string }> = [];
  purchaseRows: Array<PlPurchaseLine & { invoiceDateDisplay: string; totalDisplay: string }> = [];
  expenseRows: Array<PlExpenseLine & { dateDisplay: string; totalAmountDisplay: string }> = [];
  statementRows: Array<{ id: string; particular: string; amountDisplay: string }> = [];
  statementColumns = [
    { label: 'Particular', field: 'particular' },
    { label: 'Amount', field: 'amountDisplay' }
  ];
  statementFilters = [
    { field: 'periodDate', label: 'Period', type: 'dateRange' as const }
  ];
  orderTableColumns = [
    { label: 'Order', field: 'orderId' },
    { label: 'Date', field: 'createdAtDisplay' },
    { label: 'Status', field: 'status' },
    { label: 'Billed', field: 'payableDisplay' }
  ];
  purchaseTableColumns = [
    { label: 'Invoice / ref.', field: 'invoiceNo' },
    { label: 'Date', field: 'invoiceDateDisplay' },
    { label: 'Bill total', field: 'totalDisplay' },
    { label: 'Purchase ID', field: 'purchaseId' }
  ];
  expenseTableColumns = [
    { label: 'Expense', field: 'label' },
    { label: 'Date', field: 'dateDisplay' },
    { label: 'Total', field: 'totalAmountDisplay' },
    { label: 'Expense ID', field: 'expenseId' }
  ];

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;
  private lastOrders: any[] = [];
  private lastPurchases: any[] = [];
  private lastExpenses: any[] = [];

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
    this.applyDefaultMonthRange();
    void this.load();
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

  private applyDefaultMonthRange(): void {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');
    this.dateFrom = `${y}-${pad(m + 1)}-01`;
    this.dateTo = `${y}-${pad(m + 1)}-${pad(now.getDate())}`;
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const [orders, purchases, expenses] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'expenses'),
      ]);
      this.lastOrders = orders || [];
      this.lastPurchases = purchases || [];
      this.lastExpenses = expenses || [];
      this.recomputeFromCache();
    } catch (e) {
      console.error('profit-loss load', e);
    } finally {
      this.loading = false;
    }
  }

  onFilterChange(): void {
    this.recomputeFromCache();
  }

  clearDateFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.recomputeFromCache();
  }

  useThisMonth(): void {
    this.applyDefaultMonthRange();
    this.recomputeFromCache();
  }

  onStatementFilterChange(query: { fromDate?: string; toDate?: string } | null): void {
    const fromDate = String(query?.fromDate || '').trim();
    const toDate = String(query?.toDate || '').trim();
    if (fromDate === this.dateFrom && toDate === this.dateTo) return;
    this.dateFrom = fromDate;
    this.dateTo = toDate;
    this.recomputeFromCache();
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

  private expenseTotalAmount(e: any): number {
    const gstRate = typeof e?.gstRate === 'number' ? e.gstRate : 0;
    const amount = Number(e?.amount || 0);
    const gstAmount =
      typeof e?.gstAmount === 'number' ? e.gstAmount : (amount * gstRate) / 100;
    if (typeof e?.totalAmount === 'number') return money(e.totalAmount);
    return money(e?.gstCategory === 'GST' ? amount + gstAmount : amount);
  }

  private recomputeFromCache(): void {
    const orders = this.lastOrders;
    const purchases = this.lastPurchases;
    const expenses = this.lastExpenses;
    const rangeActive = dateRangeActive(this.dateFrom, this.dateTo);

    const ol: PlOrderLine[] = [];
    for (const raw of orders || []) {
      if (isAbandonedOrder(raw) || isDraftLikeOrder(raw)) continue;
      const payable = orderPayableAmount(raw);
      if (payable <= 0) continue;
      const createdAt = this.toDate(raw.createdAt);
      if (!rangeActive || isDateInYmdRange(createdAt, this.dateFrom, this.dateTo)) {
        ol.push({
          orderId: raw.id,
          createdAt,
          payable,
          status: String(raw.status || '—')
        });
      }
    }

    const pl: PlPurchaseLine[] = [];
    for (const raw of purchases || []) {
      if (isPurchaseCancelled(raw)) continue;
      const total = purchaseGrandTotal(raw);
      if (total <= 0) continue;
      const invoiceDate = this.toDate(raw.invoiceDate) || this.toDate(raw.createdAt);
      if (!rangeActive || isDateInYmdRange(invoiceDate, this.dateFrom, this.dateTo)) {
        pl.push({
          purchaseId: raw.id,
          invoiceNo: String(raw.invoiceNo || '').trim() || raw.id,
          invoiceDate,
          total
        });
      }
    }

    const el: PlExpenseLine[] = [];
    for (const raw of expenses || []) {
      const total = this.expenseTotalAmount(raw);
      if (total <= 0) continue;
      const d = this.toDate(raw.date) || this.toDate(raw.createdAt);
      if (!rangeActive || isDateInYmdRange(d, this.dateFrom, this.dateTo)) {
        const typeLabel = String(raw.customType || raw.type || '').trim();
        const name = String(raw.name || '').trim();
        el.push({
          expenseId: raw.id,
          date: d,
          label: [typeLabel, name].filter(Boolean).join(' — ') || 'Expense',
          totalAmount: total
        });
      }
    }

    ol.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    pl.sort((a, b) => (b.invoiceDate?.getTime() || 0) - (a.invoiceDate?.getTime() || 0));
    el.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));

    this.orderLines = ol;
    this.purchaseLines = pl;
    this.expenseLines = el;
    this.orderRows = ol.map((o) => ({
      ...o,
      createdAtDisplay: o.createdAt ? o.createdAt.toLocaleDateString('en-IN') : '—',
      payableDisplay: this.formatMoney(o.payable)
    }));
    this.purchaseRows = pl.map((p) => ({
      ...p,
      invoiceDateDisplay: p.invoiceDate ? p.invoiceDate.toLocaleDateString('en-IN') : '—',
      totalDisplay: this.formatMoney(p.total)
    }));
    this.expenseRows = el.map((e) => ({
      ...e,
      dateDisplay: e.date ? e.date.toLocaleDateString('en-IN') : '—',
      totalAmountDisplay: this.formatMoney(e.totalAmount)
    }));

    this.orderCount = ol.length;
    this.purchaseCount = pl.length;
    this.expenseCount = el.length;

    this.revenueSales = money(ol.reduce((s, x) => s + x.payable, 0));
    this.purchaseSpend = money(pl.reduce((s, x) => s + x.total, 0));
    this.operatingExpenses = money(el.reduce((s, x) => s + x.totalAmount, 0));
    this.grossContribution = money(this.revenueSales - this.purchaseSpend);
    this.netOperating = money(this.grossContribution - this.operatingExpenses);
    this.statementRows = [
      {
        id: 'revenue',
        particular: 'Revenue — order billed value',
        amountDisplay: this.formatMoney(this.revenueSales)
      },
      {
        id: 'purchase-less',
        particular: 'Less: purchase bills (inventory inward)',
        amountDisplay: `(${this.formatMoney(this.purchaseSpend)})`
      },
      {
        id: 'gross',
        particular: 'Gross contribution',
        amountDisplay: this.formatMoney(this.grossContribution)
      },
      {
        id: 'expense-less',
        particular: 'Less: operating expenses',
        amountDisplay: `(${this.formatMoney(this.operatingExpenses)})`
      },
      {
        id: 'net',
        particular: 'Net operating result',
        amountDisplay: this.formatMoney(this.netOperating)
      }
    ];
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  netClass(): string {
    if (this.netOperating > 0.01) return 'text-success';
    if (this.netOperating < -0.01) return 'text-danger';
    return 'text-muted';
  }

  exportCsv(): void {
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines: string[] = [];
    lines.push(['Section', 'Key', 'Date', 'Amount'].join(','));
    lines.push(['STATEMENT', 'Revenue_sales', '', this.revenueSales].join(','));
    lines.push(['STATEMENT', 'Purchase_bills', '', -this.purchaseSpend].join(','));
    lines.push(['STATEMENT', 'Gross_contribution', '', this.grossContribution].join(','));
    lines.push(['STATEMENT', 'Operating_expenses', '', -this.operatingExpenses].join(','));
    lines.push(['STATEMENT', 'Net_operating', '', this.netOperating].join(','));
    lines.push('');
    for (const o of this.orderLines) {
      const ds = o.createdAt ? o.createdAt.toISOString().slice(0, 10) : '';
      lines.push(['ORDER', esc(o.orderId), ds, o.payable].join(','));
    }
    for (const p of this.purchaseLines) {
      const ds = p.invoiceDate ? p.invoiceDate.toISOString().slice(0, 10) : '';
      lines.push(['PURCHASE', esc(p.invoiceNo), ds, p.total].join(','));
    }
    for (const e of this.expenseLines) {
      const ds = e.date ? e.date.toISOString().slice(0, 10) : '';
      lines.push(['EXPENSE', esc(e.label), ds, e.totalAmount].join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit-loss_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
