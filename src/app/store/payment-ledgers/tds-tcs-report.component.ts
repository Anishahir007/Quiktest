import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { money } from './ledger-helpers';

type TaxType = 'TDS' | 'TCS';

type TaxReportRow = {
  rowTrackId: string;
  taxType: TaxType;
  taxTypeDisplay: string;
  source: string;
  status: string;
  partyName: string;
  documentRef: string;
  date: Date | null;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  ratePercent: number;
  dateDisplay: string;
  grossDisplay: string;
  taxDisplay: string;
  netDisplay: string;
  rateDisplay: string;
  searchBlob: string;
};

@Component({
  standalone: true,
  selector: 'app-tds-tcs-report',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './tds-tcs-report.component.html',
  styleUrls: ['./tds-tcs-report.component.scss']
})
export class TdsTcsReportComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: TaxReportRow[] = [];
  filteredRows: TaxReportRow[] = [];

  tdsTotal = 0;
  tcsTotal = 0;
  grossTotal = 0;
  netTotal = 0;
  entryCount = 0;

  filteredTdsTotal = 0;
  filteredTcsTotal = 0;
  filteredGrossTotal = 0;
  filteredNetTotal = 0;
  filteredEntryCount = 0;

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;

  tableColumns = [
    { label: 'Date', field: 'dateDisplay' },
    { label: 'Tax', field: 'taxTypeDisplay' },
    { label: 'Source', field: 'source' },
    { label: 'Party', field: 'partyName' },
    { label: 'Reference', field: 'documentRef' },
    { label: 'Gross', field: 'grossDisplay' },
    { label: 'Rate', field: 'rateDisplay' },
    { label: 'Tax Amount', field: 'taxDisplay' },
    { label: 'Net', field: 'netDisplay' },
    { label: 'Status', field: 'status' }
  ];

  tableFilters = [
    { field: 'date', label: 'Date range', type: 'dateRange' as const },
    { field: 'taxTypeDisplay', label: 'Tax type', type: 'select' as const, options: ['TDS', 'TCS'] },
    { field: 'status', label: 'Status', type: 'select' as const, options: ['Posted', 'Pending', 'Recorded'] }
  ];

  constructor(private route: ActivatedRoute, private firestore: Firestore) {}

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
      const [orders, purchases, agents, salesPayouts, commissionApprovals] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'agents'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'salesPersonCommissionPayments'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'commissionPaymentApprovals')
      ]);

      const allRows: TaxReportRow[] = [];
      allRows.push(...this.rowsFromPurchases(purchases || []));
      allRows.push(...this.rowsFromAgentPayments(agents || []));
      allRows.push(...this.rowsFromSalesPersonPayouts(salesPayouts || []));
      allRows.push(...this.rowsFromCommissionApprovals(commissionApprovals || []));
      allRows.push(...this.rowsFromOrderTcs(orders || []));

      allRows.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
      this.rows = allRows;
      this.recomputeTotals(this.rows, false);
      this.applyFiltersFromTable();
    } catch (e) {
      console.error('tds-tcs-report load failed', e);
      this.rows = [];
      this.filteredRows = [];
      this.recomputeTotals([], false);
      this.recomputeTotals([], true);
    } finally {
      this.loading = false;
    }
  }

  onTableFilterChange(query: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string } | null): void {
    this.applyFiltersFromTable(query || undefined);
  }

  private applyFiltersFromTable(query?: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string }): void {
    let list = [...this.rows];
    const search = String(query?.searchText || '').trim().toLowerCase();
    if (search) {
      list = list.filter((r) => r.searchBlob.includes(search));
    }
    const taxType = String(query?.columnFilters?.['taxTypeDisplay'] || '').trim().toLowerCase();
    if (taxType) {
      list = list.filter((r) => String(r.taxTypeDisplay).toLowerCase() === taxType);
    }
    const status = String(query?.columnFilters?.['status'] || '').trim().toLowerCase();
    if (status) {
      list = list.filter((r) => String(r.status).toLowerCase() === status);
    }
    list = list.filter((r) => this.isInDateRange(r.date, String(query?.fromDate || ''), String(query?.toDate || '')));

    this.filteredRows = list;
    this.recomputeTotals(list, true);
  }

  private recomputeTotals(list: TaxReportRow[], filtered: boolean): void {
    const tds = money(list.filter((r) => r.taxType === 'TDS').reduce((s, r) => s + r.taxAmount, 0));
    const tcs = money(list.filter((r) => r.taxType === 'TCS').reduce((s, r) => s + r.taxAmount, 0));
    const gross = money(list.reduce((s, r) => s + r.grossAmount, 0));
    const net = money(list.reduce((s, r) => s + r.netAmount, 0));
    const count = list.length;

    if (filtered) {
      this.filteredTdsTotal = tds;
      this.filteredTcsTotal = tcs;
      this.filteredGrossTotal = gross;
      this.filteredNetTotal = net;
      this.filteredEntryCount = count;
      return;
    }
    this.tdsTotal = tds;
    this.tcsTotal = tcs;
    this.grossTotal = gross;
    this.netTotal = net;
    this.entryCount = count;
  }

  private rowsFromPurchases(purchases: any[]): TaxReportRow[] {
    const out: TaxReportRow[] = [];
    for (const p of purchases) {
      const payments = Array.isArray(p?.payments) ? p.payments : [];
      for (let idx = 0; idx < payments.length; idx++) {
        const pay = payments[idx];
        const taxAmount = this.readTaxAmount(pay);
        const enabled = this.readTaxEnabled(pay);
        if (!enabled && taxAmount <= 0.009) continue;
        const gross = money(Number(pay?.grossAmount ?? pay?.amount ?? 0));
        const rate = this.readRatePercent(pay, gross, taxAmount);
        const date = this.toDate(pay?.paidAt) || this.toDate(pay?.createdAt) || this.toDate(p?.updatedAt) || this.toDate(p?.createdAt);
        out.push(
          this.makeRow({
            rowTrackId: `purchase-${String(p?.id || '')}-${idx}`,
            taxType: 'TDS',
            source: 'Purchase payment',
            status: 'Posted',
            partyName: String(p?.vendorName || '—'),
            documentRef: String(p?.invoiceNo || p?.id || '—'),
            date,
            grossAmount: gross,
            taxAmount: taxAmount,
            netAmount: money(Number(pay?.netPayable ?? gross - taxAmount)),
            ratePercent: rate
          })
        );
      }
    }
    return out;
  }

  private rowsFromAgentPayments(agents: any[]): TaxReportRow[] {
    const out: TaxReportRow[] = [];
    for (const a of agents) {
      const payments = Array.isArray(a?.commissionPayments) ? a.commissionPayments : [];
      for (let idx = 0; idx < payments.length; idx++) {
        const pay = payments[idx];
        const taxAmount = this.readTaxAmount(pay);
        const enabled = this.readTaxEnabled(pay);
        if (!enabled && taxAmount <= 0.009) continue;
        const gross = money(Number(pay?.grossAmount ?? pay?.amount ?? 0));
        const rate = this.readRatePercent(pay, gross, taxAmount);
        const date = this.toDate(pay?.paidAt) || this.toDate(pay?.createdAt);
        out.push(
          this.makeRow({
            rowTrackId: `agent-${String(a?.id || '')}-${idx}`,
            taxType: 'TDS',
            source: 'Agent commission payment',
            status: 'Posted',
            partyName: String(a?.name || '—'),
            documentRef: String(pay?.reference || a?.id || '—'),
            date,
            grossAmount: gross,
            taxAmount,
            netAmount: money(Number(pay?.netPayable ?? gross - taxAmount)),
            ratePercent: rate
          })
        );
      }
    }
    return out;
  }

  private rowsFromSalesPersonPayouts(payouts: any[]): TaxReportRow[] {
    const out: TaxReportRow[] = [];
    for (let idx = 0; idx < payouts.length; idx++) {
      const pay = payouts[idx];
      const taxAmount = this.readTaxAmount(pay);
      const enabled = this.readTaxEnabled(pay);
      if (!enabled && taxAmount <= 0.009) continue;
      const gross = money(Number(pay?.grossAmount ?? pay?.amount ?? 0));
      const rate = this.readRatePercent(pay, gross, taxAmount);
      const date = this.toDate(pay?.createdAt) || this.toDate(pay?.updatedAt);
      out.push(
        this.makeRow({
          rowTrackId: `sales-paid-${idx}-${String(pay?.id || '')}`,
          taxType: 'TDS',
          source: 'Sales commission payment',
          status: 'Posted',
          partyName: String(pay?.salesPersonName || '—'),
          documentRef: String(pay?.salesPersonId || pay?.id || '—'),
          date,
          grossAmount: gross,
          taxAmount,
          netAmount: money(Number(pay?.netPayable ?? gross - taxAmount)),
          ratePercent: rate
        })
      );
    }
    return out;
  }

  private rowsFromCommissionApprovals(approvals: any[]): TaxReportRow[] {
    const out: TaxReportRow[] = [];
    for (let idx = 0; idx < approvals.length; idx++) {
      const a = approvals[idx];
      if (String(a?.type || '') !== 'sales-person-commission') continue;
      const taxAmount = this.readTaxAmount(a);
      const enabled = this.readTaxEnabled(a);
      if (!enabled && taxAmount <= 0.009) continue;
      const gross = money(Number(a?.grossAmount ?? a?.amount ?? 0));
      const rate = this.readRatePercent(a, gross, taxAmount);
      const date = this.toDate(a?.createdAt) || this.toDate(a?.updatedAt);
      out.push(
        this.makeRow({
          rowTrackId: `sales-approval-${idx}-${String(a?.id || '')}`,
          taxType: 'TDS',
          source: 'Sales commission approval',
          status: this.normalizeStatus(String(a?.status || 'pending')),
          partyName: String(a?.salesPersonName || '—'),
          documentRef: String(a?.salesPersonId || a?.id || '—'),
          date,
          grossAmount: gross,
          taxAmount,
          netAmount: money(Number(a?.netPayable ?? gross - taxAmount)),
          ratePercent: rate
        })
      );
    }
    return out;
  }

  private rowsFromOrderTcs(orders: any[]): TaxReportRow[] {
    const out: TaxReportRow[] = [];
    for (const o of orders) {
      const rec = o?.tcsRecord;
      if (!rec || typeof rec !== 'object') continue;
      const isCut = rec?.buyerTcsDeducted === true;
      const taxAmount = money(Number(rec?.amount || 0));
      const gross = money(Number(o?.total || 0));
      const date = this.toDate(rec?.createdAt) || this.toDate(o?.updatedAt) || this.toDate(o?.createdAt);
      if (!isCut && taxAmount <= 0.009) continue;
      const party =
        `${o?.firstName || ''} ${o?.lastName || ''}`.trim() ||
        String(o?.customerName || '—');
      out.push(
        this.makeRow({
          rowTrackId: `order-tcs-${String(o?.id || '')}`,
          taxType: 'TCS',
          source: 'Order TCS record',
          status: 'Recorded',
          partyName: party || '—',
          documentRef: String(o?.orderNumber || o?.id || '—'),
          date,
          grossAmount: gross,
          taxAmount,
          netAmount: money(Math.max(0, gross - taxAmount)),
          ratePercent: gross > 0 ? money((taxAmount / gross) * 100) : 0
        })
      );
    }
    return out;
  }

  private makeRow(input: {
    rowTrackId: string;
    taxType: TaxType;
    source: string;
    status: string;
    partyName: string;
    documentRef: string;
    date: Date | null;
    grossAmount: number;
    taxAmount: number;
    netAmount: number;
    ratePercent: number;
  }): TaxReportRow {
    const dateDisplay = input.date
      ? input.date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
      : '—';
    const taxTypeDisplay = input.taxType;
    const grossDisplay = this.formatMoney(input.grossAmount);
    const taxDisplay = this.formatMoney(input.taxAmount);
    const netDisplay = this.formatMoney(input.netAmount);
    const rateDisplay = `${money(input.ratePercent).toFixed(2)}%`;
    const searchBlob = [
      input.taxType,
      input.source,
      input.status,
      input.partyName,
      input.documentRef
    ]
      .join(' ')
      .toLowerCase();
    return {
      rowTrackId: input.rowTrackId,
      taxType: input.taxType,
      taxTypeDisplay,
      source: input.source,
      status: input.status,
      partyName: input.partyName,
      documentRef: input.documentRef,
      date: input.date,
      grossAmount: money(input.grossAmount),
      taxAmount: money(input.taxAmount),
      netAmount: money(input.netAmount),
      ratePercent: money(input.ratePercent),
      dateDisplay,
      grossDisplay,
      taxDisplay,
      netDisplay,
      rateDisplay,
      searchBlob
    };
  }

  private readTaxAmount(entry: any): number {
    return money(Number(entry?.tdsAmount ?? entry?.withholdingTax?.taxAmount ?? 0));
  }

  private readTaxEnabled(entry: any): boolean {
    return entry?.tdsEnabled === true || entry?.withholdingTax?.enabled === true;
  }

  private readRatePercent(entry: any, gross: number, tax: number): number {
    const direct = Number(entry?.tdsRatePercent ?? entry?.withholdingTax?.effectiveRatePercent ?? NaN);
    if (Number.isFinite(direct) && direct >= 0) return money(direct);
    if (gross <= 0) return 0;
    return money((tax / gross) * 100);
  }

  private normalizeStatus(status: string): string {
    const s = status.trim().toLowerCase();
    if (!s) return 'Pending';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v?.toDate === 'function') {
      try {
        const d = v.toDate();
        return d instanceof Date && !isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    if (typeof v?.seconds === 'number') {
      const d = new Date(v.seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  private isInDateRange(date: Date | null, fromYmd: string, toYmd: string): boolean {
    if (!date) return false;
    const t = date.getTime();
    if (fromYmd) {
      const from = new Date(fromYmd);
      if (!isNaN(from.getTime()) && t < from.getTime()) return false;
    }
    if (toYmd) {
      const to = new Date(toYmd);
      if (!isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        if (t > to.getTime()) return false;
      }
    }
    return true;
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
