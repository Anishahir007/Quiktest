import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import {
  isAbandonedOrder,
  isConvertedDraftForLedger,
  isDraftLikeOrder,
  isPoSalesDraftForLedger,
  isPurchaseCancelled,
  money
} from './ledger-helpers';
import { paymentAmountBucket, type PaymentModeBucket } from './ledger-payment-modes.util';

type PaymentSource = 'orders' | 'purchases' | 'draft_po';

type PaymentTxnRow = {
  rowTrackId: string;
  paymentDate: Date | null;
  paymentDateDisplay: string;
  source: PaymentSource;
  sourceDisplay: string;
  docId: string;
  party: string;
  mode: string;
  modeDisplay: string;
  bucket: PaymentModeBucket;
  bank: string;
  amount: number;
  amountDisplay: string;
  reference: string;
};

type BankSummaryRow = {
  rowTrackId: string;
  bank: string;
  cash: number;
  online: number;
  other: number;
  total: number;
  txCount: number;
  cashDisplay: string;
  onlineDisplay: string;
  otherDisplay: string;
  totalDisplay: string;
};

@Component({
  standalone: true,
  selector: 'app-complete-payments',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './complete-payments.component.html',
  styleUrls: ['./complete-payments.component.scss']
})
export class CompletePaymentsComponent implements OnInit {
  storeId = '';
  loading = true;

  private allTxns: PaymentTxnRow[] = [];
  txnRows: PaymentTxnRow[] = [];
  bankRows: BankSummaryRow[] = [];

  totalCash = 0;
  totalOnline = 0;
  totalOther = 0;
  grandTotal = 0;

  txnColumns = [
    { label: 'Date', field: 'paymentDateDisplay' },
    { label: 'Source', field: 'sourceDisplay' },
    { label: 'Order / draft / purchase', field: 'docId' },
    { label: 'Party', field: 'party' },
    { label: 'Mode', field: 'modeDisplay' },
    { label: 'Bank', field: 'bank' },
    { label: 'Reference', field: 'reference' },
    { label: 'Amount', field: 'amountDisplay' }
  ];
  txnTableFilters = [
    { field: 'paymentDate', label: 'Date', type: 'dateRange' as const },
    { field: 'sourceDisplay', label: 'Source', type: 'select' as const, options: ['Order', 'Draft PO', 'Purchase'] }
  ];

  bankColumns = [
    { label: 'Bank account', field: 'bank' },
    { label: 'Cash', field: 'cashDisplay' },
    { label: 'Online', field: 'onlineDisplay' },
    { label: 'Other', field: 'otherDisplay' },
    { label: 'Total', field: 'totalDisplay' },
    { label: 'Payments', field: 'txCount' }
  ];

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;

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
      const [orders, purchases, drafts] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders'),
      ]);
      const fromOrders = this.extractOrderPayments(orders || []);
      const fromPurchases = this.extractPurchasePayments(purchases || []);
      const fromDraftPo = this.extractDraftPoPayments(drafts || []);
      this.allTxns = [...fromOrders, ...fromPurchases, ...fromDraftPo].sort(
        (a, b) => (b.paymentDate?.getTime() || 0) - (a.paymentDate?.getTime() || 0)
      );
      this.applyFilterFromTable();
    } catch (e) {
      console.error('complete-payments load', e);
    } finally {
      this.loading = false;
    }
  }

  private extractOrderPayments(orders: any[]): PaymentTxnRow[] {
    const rows: PaymentTxnRow[] = [];
    for (const o of orders) {
      if (isAbandonedOrder(o) || isDraftLikeOrder(o)) continue;
      const payments = Array.isArray(o?.payments) ? o.payments : [];
      const party =
        `${o?.firstName || ''} ${o?.lastName || ''}`.trim() ||
        String(o?.customerName || '').trim() ||
        'Customer';
      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        const amount = money(p?.amount || 0);
        if (amount <= 0) continue;
        const paymentDate = this.toDate(p?.paidAt) || this.toDate(p?.createdAt) || this.toDate(o?.createdAt);
        const bank = this.resolveBankLabel(p);
        const mode = String(p?.mode || 'other').trim().toLowerCase() || 'other';
        rows.push({
          rowTrackId: `o-${String(o?.id || '')}-${i}`,
          paymentDate,
          paymentDateDisplay: paymentDate ? paymentDate.toLocaleDateString('en-IN') : '—',
          source: 'orders',
          sourceDisplay: 'Order',
          docId: String(o?.id || ''),
          party,
          mode,
          modeDisplay: this.paymentModeLabel(mode),
          bucket: paymentAmountBucket(mode),
          bank,
          amount,
          amountDisplay: this.formatMoney(amount),
          reference: String(p?.reference || p?.txnId || p?.transactionId || '').trim() || '—'
        });
      }
    }
    return rows;
  }

  /** Approved payments on manufacturer draft POs (`draftOrders` with `posKind: po_sales_order`). */
  private extractDraftPoPayments(drafts: any[]): PaymentTxnRow[] {
    const rows: PaymentTxnRow[] = [];
    for (const o of drafts) {
      if (!isPoSalesDraftForLedger(o)) continue;
      if (isConvertedDraftForLedger(o)) continue;
      const payments = Array.isArray(o?.payments) ? o.payments : [];
      const party =
        `${o?.firstName || ''} ${o?.lastName || ''}`.trim() ||
        String(o?.customerName || '').trim() ||
        'Customer';
      const so = o?.salesOrderNumber;
      const docLabel =
        so != null && Number(so) > 0
          ? `Draft SO #${so}`
          : String(o?.orderNumber || o?.id || '');
      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        const amount = money(p?.amount || 0);
        if (amount <= 0) continue;
        const paymentDate = this.toDate(p?.paidAt) || this.toDate(p?.createdAt) || this.toDate(o?.createdAt);
        const bank = this.resolveBankLabel(p);
        const mode = String(p?.mode || 'other').trim().toLowerCase() || 'other';
        rows.push({
          rowTrackId: `d-${String(o?.id || '')}-${i}`,
          paymentDate,
          paymentDateDisplay: paymentDate ? paymentDate.toLocaleDateString('en-IN') : '—',
          source: 'draft_po',
          sourceDisplay: 'Draft PO',
          docId: docLabel,
          party,
          mode,
          modeDisplay: this.paymentModeLabel(mode),
          bucket: paymentAmountBucket(mode),
          bank,
          amount,
          amountDisplay: this.formatMoney(amount),
          reference: String(p?.reference || p?.txnId || p?.transactionId || '').trim() || '—'
        });
      }
    }
    return rows;
  }

  private extractPurchasePayments(purchases: any[]): PaymentTxnRow[] {
    const rows: PaymentTxnRow[] = [];
    for (const pDoc of purchases) {
      if (isPurchaseCancelled(pDoc)) continue;
      const payments = Array.isArray(pDoc?.payments) ? pDoc.payments : [];
      const party = String(pDoc?.vendorName || '').trim() || 'Vendor';
      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        const amount = money(p?.amount || 0);
        if (amount <= 0) continue;
        const paymentDate = this.toDate(p?.paidAt) || this.toDate(p?.createdAt) || this.toDate(pDoc?.createdAt);
        const bank = this.resolveBankLabel(p);
        const mode = String(p?.mode || 'other').trim().toLowerCase() || 'other';
        rows.push({
          rowTrackId: `p-${String(pDoc?.id || '')}-${i}`,
          paymentDate,
          paymentDateDisplay: paymentDate ? paymentDate.toLocaleDateString('en-IN') : '—',
          source: 'purchases',
          sourceDisplay: 'Purchase',
          docId: String(pDoc?.invoiceNo || pDoc?.id || ''),
          party,
          mode,
          modeDisplay: this.paymentModeLabel(mode),
          bucket: paymentAmountBucket(mode),
          bank,
          amount,
          amountDisplay: this.formatMoney(amount),
          reference: String(p?.reference || '').trim() || '—'
        });
      }
    }
    return rows;
  }

  private resolveBankLabel(payment: any): string {
    const name = String(payment?.bankAccountName || payment?.bankName || '').trim();
    const masked = String(payment?.bankAccountMasked || '').trim();
    if (name && masked) return `${name} (${masked})`;
    if (name) return name;
    const mode = String(payment?.mode || '').toLowerCase().trim();
    const rawRef = String(
      payment?.reference || payment?.txnId || payment?.utr || payment?.upiId || payment?.vpa || ''
    ).trim();
    const upiId = this.extractUpiId(rawRef);
    if (mode === 'cash') return 'Cash Counter';
    if (mode.includes('upi') || !!upiId) {
      return upiId ? `UPI - ${upiId}` : 'UPI - Unspecified';
    }
    if (mode.includes('bank') || mode.includes('online') || mode.includes('card') || mode.includes('wallet')) {
      return rawRef ? `Online - ${rawRef}` : 'Online - Unspecified';
    }
    if (mode.includes('cheque') || mode.includes('check')) {
      return rawRef ? `Cheque - ${rawRef}` : 'Cheque - Unspecified';
    }
    return rawRef ? `Other - ${rawRef}` : 'Other - Unspecified';
  }

  private extractUpiId(text: string): string {
    const v = String(text || '').trim();
    if (!v) return '';
    const m = v.match(/[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}/);
    return m ? m[0] : '';
  }

  private paymentModeLabel(mode: string): string {
    const m = String(mode || '').toLowerCase().trim();
    if (!m) return 'Other';
    if (m === 'cash') return 'Cash';
    if (m === 'upi') return 'UPI';
    if (m === 'bank') return 'Bank';
    if (m === 'cheque') return 'Cheque';
    if (m === 'card') return 'Card';
    if (m === 'credit-note') return 'Credit Note';
    return m.charAt(0).toUpperCase() + m.slice(1);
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

  onTxnTableFilterChange(query: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string } | null): void {
    this.applyFilterFromTable(query || undefined);
  }

  private applyFilterFromTable(query?: {
    searchText?: string;
    columnFilters?: Record<string, any>;
    fromDate?: string;
    toDate?: string;
  }): void {
    let list = [...this.allTxns];
    const fromDate = String(query?.fromDate || '').trim();
    const toDate = String(query?.toDate || '').trim();
    const sourceFilter = String(query?.columnFilters?.['sourceDisplay'] || '')
      .trim()
      .toLowerCase();
    const searchText = String(query?.searchText || '')
      .trim()
      .toLowerCase();

    if (sourceFilter) {
      list = list.filter((r) => String(r.sourceDisplay || '').toLowerCase() === sourceFilter);
    }

    if (fromDate || toDate) {
      list = list.filter((r) => this.isInDateRange(r.paymentDate, fromDate, toDate));
    }

    if (searchText) {
      list = list.filter((row) => {
        const haystack = [
          row.paymentDateDisplay,
          row.sourceDisplay,
          row.docId,
          row.party,
          row.modeDisplay,
          row.bank,
          row.reference,
          row.amountDisplay
        ]
          .map((v) => String(v || '').toLowerCase())
          .join(' ');
        return haystack.includes(searchText);
      });
    }

    this.txnRows = list;
    this.computeTotals(list);
    this.bankRows = this.buildBankSummary(list);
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

  private computeTotals(list: PaymentTxnRow[]): void {
    let cash = 0;
    let online = 0;
    let other = 0;
    for (const r of list) {
      if (r.bucket === 'cash') cash += r.amount;
      else if (r.bucket === 'online') online += r.amount;
      else other += r.amount;
    }
    this.totalCash = money(cash);
    this.totalOnline = money(online);
    this.totalOther = money(other);
    this.grandTotal = money(cash + online + other);
  }

  private buildBankSummary(list: PaymentTxnRow[]): BankSummaryRow[] {
    const map = new Map<string, BankSummaryRow>();
    for (const r of list) {
      const key = r.bank || 'Other - Unspecified';
      if (!map.has(key)) {
        map.set(key, {
          rowTrackId: key.toLowerCase(),
          bank: key,
          cash: 0,
          online: 0,
          other: 0,
          total: 0,
          txCount: 0,
          cashDisplay: this.formatMoney(0),
          onlineDisplay: this.formatMoney(0),
          otherDisplay: this.formatMoney(0),
          totalDisplay: this.formatMoney(0)
        });
      }
      const row = map.get(key)!;
      row.txCount += 1;
      if (r.bucket === 'cash') row.cash = money(row.cash + r.amount);
      else if (r.bucket === 'online') row.online = money(row.online + r.amount);
      else row.other = money(row.other + r.amount);
      row.total = money(row.total + r.amount);
    }
    const rows = [...map.values()].sort((a, b) => b.total - a.total);
    return rows.map((r) => ({
      ...r,
      cashDisplay: this.formatMoney(r.cash),
      onlineDisplay: this.formatMoney(r.online),
      otherDisplay: this.formatMoney(r.other),
      totalDisplay: this.formatMoney(r.total)
    }));
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
