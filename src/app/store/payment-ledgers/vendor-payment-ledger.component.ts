import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, doc, updateDoc } from '@angular/fire/firestore';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import {
  isPurchaseCancelled,
  money,
  purchaseBalancePending,
  purchaseGrandTotal,
  purchasePaidAmount
} from './ledger-helpers';
import { isDateInYmdRange } from './ledger-filters.util';

export interface VendorLedgerLine {
  purchaseId: string;
  invoiceNo: string;
  invoiceDate: Date | null;
  total: number;
  paid: number;
  pending: number;
  paymentCount: number;
  receiveStatus: string;
}

export interface VendorLedgerRow {
  key: string;
  vendorId: string;
  vendorName: string;
  lines: VendorLedgerLine[];
  billCount: number;
  totalPayable: number;
  totalPaid: number;
  /** Amount still to pay vendors (us → them) */
  totalPending: number;
}

@Component({
  standalone: true,
  selector: 'app-vendor-payment-ledger',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './vendor-payment-ledger.component.html',
  styleUrls: ['./vendor-payment-ledger.component.scss', './ledger-page.styles.scss']
})
export class VendorPaymentLedgerComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: VendorLedgerRow[] = [];
  filteredRows: Array<
    VendorLedgerRow & {
      billCountDisplay: string;
      totalPayableDisplay: string;
      totalPaidDisplay: string;
      totalPendingDisplay: string;
    }
  > = [];
  tableColumns = [
    { label: 'Vendor', field: 'vendorName' },
    { label: 'Vendor ID', field: 'vendorId' },
    { label: 'Bills', field: 'billCountDisplay' },
    { label: 'Billed total', field: 'totalPayableDisplay' },
    { label: 'Paid', field: 'totalPaidDisplay' },
    { label: 'Pending to pay', field: 'totalPendingDisplay' }
  ];
  tableFilters = [
    { field: 'invoiceDate', label: 'Bill date', type: 'dateRange' as const },
    { field: 'payStatus', label: 'Pay status', type: 'select' as const, options: ['Pending', 'Clear'] }
  ];

  /** Total we still owe all vendors */
  totalPayableToVendors = 0;
  vendorsWithPending = 0;
  selectedVendorKey = '';
  selectedPurchaseId = '';
  recordingPayment = false;
  paymentForm = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    reference: '',
    notes: ''
  };

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;
  private purchaseById = new Map<string, any>();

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
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const purchases = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases');
      this.purchaseById.clear();
      for (const p of purchases || []) this.purchaseById.set(String(p?.id || ''), p);
      this.rows = this.buildRows(purchases);
      if (this.selectedVendorKey && !this.rows.find((r) => r.key === this.selectedVendorKey)) {
        this.selectedVendorKey = '';
        this.selectedPurchaseId = '';
      }
      this.applyFilterFromTable();
    } catch (e) {
      console.error('vendor-payment-ledger load', e);
    } finally {
      this.loading = false;
    }
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v?.toDate?.()) return v.toDate();
    if (v instanceof Date) return v;
    return null;
  }

  private receiveStatus(p: any): string {
    const items = p.items || [];
    const totalOrdered = items.reduce(
      (sum: number, it: any) =>
        sum + (it.sizeQuantities || []).reduce((s: number, sq: any) => s + (Number(sq.qty) || 0), 0),
      0
    );
    const grn = p.grn || {};
    const received = typeof grn.totalReceived === 'number' ? grn.totalReceived : 0;
    const rejected = typeof grn.totalRejected === 'number' ? grn.totalRejected : 0;
    const pending = Math.max(0, totalOrdered - received - rejected);
    if (received <= 0 && rejected <= 0) return 'Pending';
    if (pending <= 0) return 'Complete';
    return 'Partial';
  }

  private buildRows(purchases: any[]): VendorLedgerRow[] {
    const map = new Map<string, VendorLedgerRow>();

    for (const raw of purchases) {
      if (isPurchaseCancelled(raw)) continue;
      const total = purchaseGrandTotal(raw);
      const paid = purchasePaidAmount(raw);
      const pending = purchaseBalancePending(raw);
      if (total <= 0 && paid <= 0) continue;

      const vid = String(raw.vendorId || '').trim();
      const vname = String(raw.vendorName || '').trim() || '—';
      const key = vid || `vn:${vname.toLowerCase()}`;

      const line: VendorLedgerLine = {
        purchaseId: raw.id,
        invoiceNo: String(raw.invoiceNo || '').trim() || raw.id,
        invoiceDate: this.toDate(raw.invoiceDate) || this.toDate(raw.createdAt),
        total,
        paid,
        pending,
        paymentCount: Array.isArray(raw?.payments) ? raw.payments.length : 0,
        receiveStatus: this.receiveStatus(raw)
      };

      const existing = map.get(key);
      if (existing) {
        existing.lines.push(line);
        existing.billCount = existing.lines.length;
        existing.totalPayable = money(existing.totalPayable + total);
        existing.totalPaid = money(existing.totalPaid + paid);
        existing.totalPending = money(existing.totalPending + pending);
      } else {
        map.set(key, {
          key,
          vendorId: vid,
          vendorName: vname,
          lines: [line],
          billCount: 1,
          totalPayable: total,
          totalPaid: paid,
          totalPending: pending
        });
      }
    }

    return [...map.values()].sort((a, b) => b.totalPending - a.totalPending);
  }

  onVendorChange(): void {
    const row = this.selectedVendorRow;
    if (!row) {
      this.selectedPurchaseId = '';
      return;
    }
    const firstPending = row.lines.find((x) => x.pending > 0.01);
    this.selectedPurchaseId = firstPending?.purchaseId || row.lines[0]?.purchaseId || '';
  }

  onTableFilterChange(query: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string } | null): void {
    this.applyFilterFromTable(query || undefined);
  }

  private applyFilterFromTable(query?: {
    searchText?: string;
    columnFilters?: Record<string, any>;
    fromDate?: string;
    toDate?: string;
  }): void {
    const fromDate = String(query?.fromDate || '').trim();
    const toDate = String(query?.toDate || '').trim();
    const payStatus = String(query?.columnFilters?.['payStatus'] || '')
      .trim()
      .toLowerCase();
    const searchText = String(query?.searchText || '')
      .trim()
      .toLowerCase();

    let list: VendorLedgerRow[] = this.rows
      .map((r) => this.rowForDateRange(r, fromDate, toDate))
      .filter((x): x is VendorLedgerRow => x != null);

    if (payStatus === 'pending') {
      list = list.filter((r) => r.totalPending > 0.01);
    } else if (payStatus === 'clear') {
      list = list.filter((r) => r.totalPending <= 0.01);
    }

    if (searchText) {
      list = list.filter((r) => this.rowSearchBlob(r).includes(searchText));
    }

    this.filteredRows = list.map((r) => ({
      ...r,
      billCountDisplay: String(r.billCount || 0),
      totalPayableDisplay: this.formatMoney(r.totalPayable),
      totalPaidDisplay: this.formatMoney(r.totalPaid),
      totalPendingDisplay: this.formatMoney(r.totalPending),
      invoiceDate: this.rowLatestInvoiceDate(r),
      payStatus: r.totalPending > 0.01 ? 'Pending' : 'Clear'
    }));
    this.computeTotalsFrom(list);
  }

  private rowForDateRange(r: VendorLedgerRow, fromDate: string, toDate: string): VendorLedgerRow | null {
    if (!fromDate && !toDate) {
      return r;
    }
    const lines = r.lines.filter((ln) => isDateInYmdRange(ln.invoiceDate, fromDate, toDate));
    if (lines.length === 0) return null;
    const totalPayable = money(lines.reduce((s, l) => s + l.total, 0));
    const totalPaid = money(lines.reduce((s, l) => s + l.paid, 0));
    const totalPending = money(lines.reduce((s, l) => s + l.pending, 0));
    return {
      ...r,
      lines,
      billCount: lines.length,
      totalPayable,
      totalPaid,
      totalPending
    };
  }

  private rowLatestInvoiceDate(r: VendorLedgerRow): Date | null {
    let latest: Date | null = null;
    for (const ln of r.lines || []) {
      const d = ln.invoiceDate;
      if (!d) continue;
      if (!latest || d.getTime() > latest.getTime()) latest = d;
    }
    return latest;
  }

  private rowSearchBlob(r: VendorLedgerRow): string {
    const lineTokens = (r.lines || [])
      .flatMap((ln) => [ln.invoiceNo, ln.purchaseId, ln.receiveStatus])
      .map((v) => String(v || '').trim())
      .join(' ');
    return [r.vendorName, r.vendorId, lineTokens].join(' ').toLowerCase();
  }

  private computeTotalsFrom(source: VendorLedgerRow[]): void {
    let due = 0;
    let cnt = 0;
    for (const r of source) {
      if (r.totalPending > 0.01) {
        due += r.totalPending;
        cnt++;
      }
    }
    this.totalPayableToVendors = money(due);
    this.vendorsWithPending = cnt;
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  get selectedVendorRow(): VendorLedgerRow | null {
    const key = String(this.selectedVendorKey || '').trim();
    if (!key) return null;
    return this.rows.find((r) => r.key === key) || null;
  }

  get selectedPurchasePending(): number {
    const row = this.selectedVendorRow;
    if (!row || !this.selectedPurchaseId) return 0;
    return Number(row.lines.find((x) => x.purchaseId === this.selectedPurchaseId)?.pending || 0);
  }

  async recordVendorPayment(): Promise<void> {
    const purchaseId = String(this.selectedPurchaseId || '').trim();
    if (!purchaseId) return;
    const amount = Number(this.paymentForm.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const pending = this.selectedPurchasePending;
    if (pending <= 0.01 || amount - pending > 0.01) return;
    const purchase = this.purchaseById.get(purchaseId);
    if (!purchase) return;

    const existingPayments = Array.isArray(purchase?.payments) ? [...purchase.payments] : [];
    const newEntry = {
      amount: money(amount),
      mode: String(this.paymentForm.mode || 'bank'),
      note: String(this.paymentForm.notes || '').trim(),
      reference: String(this.paymentForm.reference || '').trim(),
      paidAt: new Date(String(this.paymentForm.paymentDate || '')),
      createdAt: new Date(),
      source: 'vendor-ledger'
    };
    const nextPayments = [...existingPayments, newEntry];
    const nextPaid = money(nextPayments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0));

    this.recordingPayment = true;
    try {
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/purchases/${purchaseId}`), {
        payments: nextPayments,
        paidAmount: nextPaid,
        updatedAt: new Date()
      } as any);
      await this.load();
      this.paymentForm = {
        ...this.paymentForm,
        amount: 0,
        reference: '',
        notes: ''
      };
    } finally {
      this.recordingPayment = false;
    }
  }
}
