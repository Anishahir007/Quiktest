import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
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

export interface ApBillLine {
  purchaseId: string;
  invoiceNo: string;
  invoiceDate: Date | null;
  total: number;
  paid: number;
  pending: number;
  receiveStatus: string;
}

export interface ApVendorRow {
  key: string;
  vendorId: string;
  vendorName: string;
  lines: ApBillLine[];
  billCount: number;
  totalPayable: number;
  totalPaid: number;
  totalPending: number;
}

@Component({
  standalone: true,
  selector: 'app-accounts-payable',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './accounts-payable.component.html',
  styleUrls: ['./accounts-payable.component.scss']
})
export class AccountsPayableComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: ApVendorRow[] = [];
  filteredRows: Array<
    ApVendorRow & {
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
    { label: 'Billed', field: 'totalPayableDisplay' },
    { label: 'Paid', field: 'totalPaidDisplay' },
    { label: 'Due (A/P)', field: 'totalPendingDisplay' }
  ];
  tableFilters = [
    { field: 'invoiceDate', label: 'Invoice date', type: 'dateRange' as const },
    { field: 'payStatus', label: 'Status', type: 'select' as const, options: ['Pending', 'Clear'] }
  ];

  totalApOutstanding = 0;
  vendorsWithBalance = 0;
  sumBilled = 0;
  sumPaid = 0;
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

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const purchases = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases');
      this.rows = this.buildRows(purchases);
      this.applyFilterFromTable();
    } catch (e) {
      console.error('accounts-payable load', e);
    } finally {
      this.loading = false;
    }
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

  private buildRows(purchases: any[]): ApVendorRow[] {
    const map = new Map<string, ApVendorRow>();

    for (const raw of purchases) {
      if (isPurchaseCancelled(raw)) continue;
      const total = purchaseGrandTotal(raw);
      const paid = purchasePaidAmount(raw);
      const pending = purchaseBalancePending(raw);
      if (total <= 0 && paid <= 0) continue;

      const vid = String(raw.vendorId || '').trim();
      const vname = String(raw.vendorName || '').trim() || '—';
      const key = vid || `vn:${vname.toLowerCase()}`;

      const line: ApBillLine = {
        purchaseId: raw.id,
        invoiceNo: String(raw.invoiceNo || '').trim() || raw.id,
        invoiceDate: this.toDate(raw.invoiceDate) || this.toDate(raw.createdAt),
        total,
        paid,
        pending,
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
    const status = String(query?.columnFilters?.['payStatus'] || '')
      .trim()
      .toLowerCase();
    const searchText = String(query?.searchText || '')
      .trim()
      .toLowerCase();

    let list: ApVendorRow[] = this.rows
      .map((r) => this.rowForDateRange(r, fromDate, toDate))
      .filter((x): x is ApVendorRow => x != null);

    if (status === 'pending') {
      list = list.filter((r) => r.totalPending > 0.01);
    } else if (status === 'clear') {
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

  private rowForDateRange(r: ApVendorRow, fromDate: string, toDate: string): ApVendorRow | null {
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

  private rowLatestInvoiceDate(r: ApVendorRow): Date | null {
    let latest: Date | null = null;
    for (const ln of r.lines || []) {
      const d = ln.invoiceDate;
      if (!d) continue;
      if (!latest || d.getTime() > latest.getTime()) latest = d;
    }
    return latest;
  }

  private rowSearchBlob(r: ApVendorRow): string {
    const lineTokens = (r.lines || [])
      .flatMap((ln) => [ln.invoiceNo, ln.purchaseId, ln.receiveStatus])
      .map((v) => String(v || '').trim())
      .join(' ');
    return [r.vendorName, r.vendorId, lineTokens].join(' ').toLowerCase();
  }

  private computeTotalsFrom(source: ApVendorRow[]): void {
    let due = 0;
    let cnt = 0;
    let bill = 0;
    let paid = 0;
    for (const r of source) {
      bill += r.totalPayable;
      paid += r.totalPaid;
      if (r.totalPending > 0.01) {
        due += r.totalPending;
        cnt++;
      }
    }
    this.totalApOutstanding = money(due);
    this.vendorsWithBalance = cnt;
    this.sumBilled = money(bill);
    this.sumPaid = money(paid);
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
