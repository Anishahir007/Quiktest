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
  money,
  orderBalanceAmount,
  orderPaidAmount,
  orderPayableAmount
} from './ledger-helpers';
import { isDateInYmdRange } from './ledger-filters.util';

export interface OrderTaxInvoiceRow {
  /** Stable unique key for @for track (avoids getTime on Firestore Timestamp in template) */
  rowTrackId: string;
  orderId: string;
  customerName: string;
  invoiceNumber: string;
  invoiceDate: Date | null;
  /** Amount on this tax invoice (dispatch wave or full order) */
  invoiceTotal: number;
  /** Full order — payable after credit notes */
  orderPayable: number;
  orderPaid: number;
  orderBalance: number;
  paymentComplete: boolean;
  orderStatus: string;
  channel: string;
}

@Component({
  standalone: true,
  selector: 'app-order-tax-invoices',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './order-tax-invoices.component.html',
  styleUrls: ['./order-tax-invoices.component.scss']
})
export class OrderTaxInvoicesComponent implements OnInit {
  storeId = '';
  rowRouteBase = '';
  loading = true;
  /** All tax invoice rows from every order */
  rows: OrderTaxInvoiceRow[] = [];
  filteredRows: Array<
    OrderTaxInvoiceRow & {
      invoiceDateDisplay: string;
      invoiceTotalDisplay: string;
      orderPayableDisplay: string;
      orderPaidDisplay: string;
      orderBalanceDisplay: string;
      paymentStatus: string;
    }
  > = [];
  dateFrom = '';
  dateTo = '';
  /** '' | 'pending' | 'complete' */
  paymentFilter = '';
  tableColumns = [
    { label: 'Tax invoice #', field: 'invoiceNumber' },
    { label: 'Date', field: 'invoiceDateDisplay' },
    { label: 'Order', field: 'orderId' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Invoice total', field: 'invoiceTotalDisplay' },
    { label: 'Order payable', field: 'orderPayableDisplay' },
    { label: 'Paid', field: 'orderPaidDisplay' },
    { label: 'Balance due', field: 'orderBalanceDisplay' },
    { label: 'Payment', field: 'paymentStatus' },
    { label: 'Status', field: 'orderStatus' }
  ];
  taxInvoiceFilters = [
    { field: 'invoiceDate', label: 'Invoice date', type: 'dateRange' as const },
    { field: 'paymentStatus', label: 'Order payment', type: 'select' as const, options: ['Pending', 'Complete'] }
  ];

  /** KPIs (primary = distinct orders; invoiceLineCount = table rows incl. multi-dispatch) */
  invoiceLineCount = 0;
  sumInvoiceTotals = 0;
  distinctOrderCount = 0;
  /** Unique orders with balance &gt; 0 */
  ordersWithPendingCount = 0;
  totalPendingAcrossOrders = 0;
  /** Unique orders fully settled */
  ordersFullyPaidCount = 0;
  totalPaidAcrossOrders = 0;
  totalPayableAcrossOrders = 0;

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;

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
    this.rowRouteBase = `stores/${this.storeId}/orders/view`;
    void this.load();
  }

  /** Walk ancestors so slug resolves regardless of lazy-route nesting (accounts/tax-invoices vs orders). */
  private resolveStoreSlug(route: ActivatedRoute): string | null {
    let r: ActivatedRoute | null = route;
    while (r) {
      const s = r.snapshot.paramMap.get('slug');
      if (s) return s;
      r = r.parent;
    }
    return null;
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const orders = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders');
      this.rows = this.buildRows(orders);
      this.applyFilter();
    } catch (e) {
      console.error('order-tax-invoices load', e);
    } finally {
      this.loading = false;
    }
  }

  private customerName(o: any): string {
    const n = String(o?.customerName || '').trim();
    if (n) return n;
    return `${o?.firstName || ''} ${o?.lastName || ''}`.trim() || '—';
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
    const sec = typeof v?.seconds === 'number' ? v.seconds : typeof v?._seconds === 'number' ? v._seconds : null;
    if (sec != null) {
      const d = new Date(sec * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  /**
   * Same supply cut-off as gst-report.service (deferred manufacturer path): tax invoice / GST applies
   * only after dispatch or delivery — not at Fulfilled / Processed (prep stages in orders/view-order).
   */
  private isOrderSupplyReleasedForTax(o: any): boolean {
    const st = String(o?.status || '')
      .trim()
      .toLowerCase();
    return (
      st === 'dispatched' ||
      st === 'partially dispatched' ||
      st === 'delivered' ||
      st === 'partially returned' ||
      st === 'fully returned' ||
      st === 'shipped' ||
      st === 'complete' ||
      st === 'completed'
    );
  }

  /** Include any tax-invoice row for this order (whole-order or per-dispatch wave). */
  private canListTaxInvoicesForOrder(o: any): boolean {
    if (o?.gstReportEligible === true) return true;
    return this.isOrderSupplyReleasedForTax(o);
  }

  /**
   * Single full-order tax row when there are no eligible dispatch waves.
   * POS: gstReportEligible true at checkout. Otherwise only after supply is released (Dispatched+).
   */
  private shouldListWholeOrderTaxInvoice(o: any): boolean {
    return this.canListTaxInvoicesForOrder(o);
  }

  private buildRows(orders: any[]): OrderTaxInvoiceRow[] {
    const out: OrderTaxInvoiceRow[] = [];

    for (const o of orders) {
      if (isAbandonedOrder(o) || isDraftLikeOrder(o)) continue;

      const orderPayable = orderPayableAmount(o);
      const orderPaid = orderPaidAmount(o);
      const orderBalance = orderBalanceAmount(o);
      const paymentComplete = orderBalance <= 0.01;
      const customerName = this.customerName(o);
      const orderStatus = String(o?.status || '—');
      const channel = String(o?.channel || '—');
      const oid = String(o.id);

      const dispatches = Array.isArray(o.dispatches) ? o.dispatches : [];
      let dispatchRowsAdded = 0;
      const orderCanListTax = this.canListTaxInvoicesForOrder(o);
      if (dispatches.length > 0 && orderCanListTax) {
        for (let i = 0; i < dispatches.length; i++) {
          const d = dispatches[i];
          if (d?.gstReportEligible === false) continue;
          const invoiceTotal = money(Number(d?.total ?? 0));
          const invoiceNumber = String(d?.invoiceNumber || `${o.orderNumber || oid}-W${i + 1}`);
          const invoiceDate = this.toDate(d?.dispatchedAt) || this.toDate(d?.createdAt);
          const dispatchKey = String(d?.dispatchId ?? d?.invoiceNumber ?? i);
          dispatchRowsAdded++;
          out.push({
            rowTrackId: `${oid}::${invoiceNumber}::${dispatchKey}::${i}`,
            orderId: oid,
            customerName,
            invoiceNumber,
            invoiceDate,
            invoiceTotal,
            orderPayable,
            orderPaid,
            orderBalance,
            paymentComplete,
            orderStatus,
            channel
          });
        }
      }

      if (dispatchRowsAdded > 0) {
        continue;
      }

      if (this.shouldListWholeOrderTaxInvoice(o)) {
        const invoiceTotal = money(Number(o?.total ?? orderPayable));
        const invoiceNumber = String(o?.orderNumber || o?.invoiceNumber || oid);
        const invoiceDate =
          this.toDate(o?.taxInvoiceIssuedAt) ||
          this.toDate(o?.lastDispatchAt) ||
          this.toDate(o?.dispatchedAt) ||
          this.toDate(o?.updatedAt) ||
          this.toDate(o?.createdAt);
        out.push({
          rowTrackId: `${oid}::${invoiceNumber}::gst`,
          orderId: oid,
          customerName,
          invoiceNumber,
          invoiceDate,
          invoiceTotal,
          orderPayable,
          orderPaid,
          orderBalance,
          paymentComplete,
          orderStatus,
          channel
        });
      }
    }

    return out.sort((a, b) => {
      const ta = a.invoiceDate ? a.invoiceDate.getTime() : 0;
      const tb = b.invoiceDate ? b.invoiceDate.getTime() : 0;
      return tb - ta;
    });
  }

  onDateOrPaymentChange(): void {
    this.applyFilter();
  }

  clearFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.paymentFilter = '';
    this.applyFilter();
  }

  private applyFilter(): void {
    let list = this.rows.filter((r) => isDateInYmdRange(r.invoiceDate, this.dateFrom, this.dateTo));
    if (this.paymentFilter === 'pending') {
      list = list.filter((r) => !r.paymentComplete);
    } else if (this.paymentFilter === 'complete') {
      list = list.filter((r) => r.paymentComplete);
    }
    this.computeKpisFrom(list);
    this.filteredRows = list.map((r) => ({
      ...r,
      invoiceDateDisplay: r.invoiceDate ? r.invoiceDate.toLocaleDateString('en-IN') : '—',
      invoiceTotalDisplay: this.formatMoney(r.invoiceTotal),
      orderPayableDisplay: this.formatMoney(r.orderPayable),
      orderPaidDisplay: this.formatMoney(r.orderPaid),
      orderBalanceDisplay: this.formatMoney(r.orderBalance),
      paymentStatus: r.paymentComplete ? 'Complete' : 'Pending'
    }));
  }

  private computeKpisFrom(source: OrderTaxInvoiceRow[]): void {
    this.invoiceLineCount = source.length;
    this.sumInvoiceTotals = money(source.reduce((s, r) => s + r.invoiceTotal, 0));

    const byOrder = new Map<
      string,
      { payable: number; paid: number; balance: number; complete: boolean }
    >();
    for (const r of source) {
      if (!byOrder.has(r.orderId)) {
        byOrder.set(r.orderId, {
          payable: r.orderPayable,
          paid: r.orderPaid,
          balance: r.orderBalance,
          complete: r.paymentComplete
        });
      }
    }

    this.distinctOrderCount = byOrder.size;
    let pendingOrders = 0;
    let pendingSum = 0;
    let paidOrders = 0;
    let sumPayable = 0;
    let sumPaid = 0;

    for (const [, v] of byOrder) {
      sumPayable += v.payable;
      sumPaid += v.paid;
      if (v.balance > 0.01) {
        pendingOrders++;
        pendingSum += v.balance;
      } else {
        paidOrders++;
      }
    }

    this.ordersWithPendingCount = pendingOrders;
    this.totalPendingAcrossOrders = money(pendingSum);
    this.ordersFullyPaidCount = paidOrders;
    this.totalPaidAcrossOrders = money(sumPaid);
    this.totalPayableAcrossOrders = money(sumPayable);
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
