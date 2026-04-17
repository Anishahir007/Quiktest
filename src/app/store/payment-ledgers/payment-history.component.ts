import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import {
  isAbandonedOrder,
  isConvertedDraftForLedger,
  isDraftLikeOrder,
  isPoSalesDraftForLedger,
  mergeCreditNotePayments,
  money
} from './ledger-helpers';
import { isDateInYmdRange } from './ledger-filters.util';

export interface PaymentHistoryRow {
  rowTrackId: string;
  paymentDate: Date | null;
  /** Localised date + time for “which day / when” */
  dateTimeDisplay: string;
  source: 'order' | 'draft_po';
  sourceLabel: string;
  documentLabel: string;
  documentId: string;
  customerName: string;
  customerPhone: string;
  customerId: string;
  modeDisplay: string;
  amount: number;
  amountDisplay: string;
  reference: string;
  /** Hidden token used to collapse mirror rows (same payment posted on order + converted draft). */
  mirrorDedupKey: string;
  /** Lowercase concatenation for search (customer, phone, order ref, ids, mode, reference). */
  searchBlob: string;
}

export interface PaymentHistoryDayGroup {
  ymd: string;
  heading: string;
  rowCount: number;
  dayTotal: number;
  rows: PaymentHistoryRow[];
}

@Component({
  standalone: true,
  selector: 'app-payment-history',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './payment-history.component.html',
  styleUrls: ['./payment-history.component.scss']
})
export class PaymentHistoryComponent implements OnInit {
  storeId = '';
  loading = true;
  /** Free text: customer name, phone, order / draft id, reference #, SO #, mode */
  searchQuery = '';
  dateFrom = '';
  dateTo = '';
  sourceFilter: '' | 'order' | 'draft_po' = '';

  allRows: PaymentHistoryRow[] = [];
  dayGroups: PaymentHistoryDayGroup[] = [];
  filteredCount = 0;
  filteredTotal = 0;

  /** Paginate by calendar day sections (10 days per page). */
  historyDayPage = 1;
  readonly historyDayPageSize = LEDGER_PAGE_SIZE;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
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
      const [orders, drafts] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders'),
      ]);
      const rows: PaymentHistoryRow[] = [];
      for (const o of orders || []) {
        if (isAbandonedOrder(o) || isDraftLikeOrder(o)) continue;
        rows.push(...this.historyRowsFromDoc(o, 'order'));
      }
      for (const d of drafts || []) {
        if (!isPoSalesDraftForLedger(d)) continue;
        if (isConvertedDraftForLedger(d)) continue;
        rows.push(...this.historyRowsFromDoc(d, 'draft_po'));
      }
      const deduped = this.dedupeMirrorRows(rows);
      deduped.sort((a, b) => (b.paymentDate?.getTime() || 0) - (a.paymentDate?.getTime() || 0));
      this.allRows = deduped;
      this.applyFilters();
    } catch (e) {
      console.error('payment-history load', e);
    } finally {
      this.loading = false;
    }
  }

  get visibleDayGroups(): PaymentHistoryDayGroup[] {
    const start = (this.historyDayPage - 1) * this.historyDayPageSize;
    return this.dayGroups.slice(start, start + this.historyDayPageSize);
  }

  get totalHistoryDayPages(): number {
    return Math.max(1, Math.ceil(this.dayGroups.length / this.historyDayPageSize));
  }

  changeHistoryDayPage(delta: number): void {
    const next = this.historyDayPage + delta;
    if (next < 1 || next > this.totalHistoryDayPages) return;
    this.historyDayPage = next;
  }

  private historyRowsFromDoc(docData: any, source: 'order' | 'draft_po'): PaymentHistoryRow[] {
    const payments = mergeCreditNotePayments(docData);
    const out: PaymentHistoryRow[] = [];
    const party =
      `${docData?.firstName || ''} ${docData?.lastName || ''}`.trim() ||
      String(docData?.customerName || '').trim() ||
        '—';
    const phone = String(docData?.phone || '').trim();
    const cid = String(docData?.customerId || '').trim();
    const docId = String(docData?.id || '');
    const linkedDraftId =
      source === 'order'
        ? String(docData?.sourceDraftId || '').trim()
        : docId;
    const soNum = docData?.salesOrderNumber;
    const soStr = soNum != null && soNum !== '' ? String(soNum) : '';
    let documentLabel = '';
    if (source === 'draft_po') {
      const refNo = String(docData?.orderNumber || '').trim();
      documentLabel =
        soStr && Number(soNum) > 0
          ? `Draft SO #${soNum}${refNo ? ` · ${refNo}` : ''}`
          : refNo || docId;
    } else {
      documentLabel = String(docData?.orderNumber || docId).trim() || docId;
    }

    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const amount = money(p?.amount || 0);
      if (amount <= 0) continue;
      const paymentDate =
        this.toDate(p?.paidAt) ||
        this.toDate(p?.createdAt) ||
        this.toDate(docData?.updatedAt) ||
        this.toDate(docData?.createdAt);
      const mode = String(p?.mode || 'other').trim().toLowerCase() || 'other';
      const modeDisplay = this.paymentModeLabel(mode);
      const reference =
        String(p?.reference || p?.txnId || p?.transactionId || '').trim() || '—';
      const approvedFromPendingId = String(p?.approvedFromPendingId || '').trim();
      const paymentId = String(p?.id || '').trim();
      const sourceLabel = source === 'order' ? 'Order' : 'Draft PO';
      const ts = paymentDate?.getTime() || 0;
      const fallbackMirrorKey = [
        linkedDraftId || 'no-draft-link',
        amount.toFixed(2),
        mode,
        reference.toLowerCase(),
        ts,
      ].join('|');
      const mirrorDedupKey =
        approvedFromPendingId
          ? `pending:${approvedFromPendingId}`
          : paymentId
            ? `pid:${paymentId}`
            : `fallback:${fallbackMirrorKey}`;
      const row: PaymentHistoryRow = {
        rowTrackId: `${source}-${docId}-${i}-${paymentDate?.getTime() || 0}`,
        paymentDate,
        dateTimeDisplay: paymentDate
          ? paymentDate.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
          : '—',
        source,
        sourceLabel,
        documentLabel,
        documentId: docId,
        customerName: party,
        customerPhone: phone,
        customerId: cid,
        modeDisplay,
        amount,
        amountDisplay: this.formatMoney(amount),
        reference,
        mirrorDedupKey,
        searchBlob: ''
      };
      row.searchBlob = [
        party,
        phone,
        cid,
        docId,
        documentLabel,
        reference,
        mode,
        modeDisplay,
        sourceLabel,
        soStr,
        p?.creditNoteId ? String(p.creditNoteId) : ''
      ]
        .join(' ')
        .toLowerCase();
      out.push(row);
    }
    return out;
  }

  private dedupeMirrorRows(rows: PaymentHistoryRow[]): PaymentHistoryRow[] {
    const map = new Map<string, PaymentHistoryRow>();
    for (const r of rows) {
      const k = String(r?.mirrorDedupKey || '').trim();
      if (!k) {
        map.set(`row:${r.rowTrackId}`, r);
        continue;
      }
      const prev = map.get(k);
      if (!prev) {
        map.set(k, r);
        continue;
      }
      // Prefer order row over draft mirror row when both represent same payment.
      if (prev.source === 'draft_po' && r.source === 'order') {
        map.set(k, r);
      }
    }
    return Array.from(map.values());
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

  private paymentModeLabel(mode: string): string {
    const m = String(mode || '').toLowerCase().trim();
    if (!m) return 'Other';
    if (m === 'cash') return 'Cash';
    if (m === 'upi') return 'UPI';
    if (m === 'bank') return 'Bank';
    if (m === 'cheque') return 'Cheque';
    if (m === 'card') return 'Card';
    if (m === 'credit-note') return 'Credit note';
    return m.charAt(0).toUpperCase() + m.slice(1);
  }

  onFilterChange(): void {
    this.applyFilters();
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.sourceFilter = '';
    this.applyFilters();
  }

  private applyFilters(): void {
    this.historyDayPage = 1;
    let list = [...this.allRows];
    const q = this.searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => r.searchBlob.includes(q));
    }
    if (this.sourceFilter) {
      list = list.filter((r) => r.source === this.sourceFilter);
    }
    list = list.filter((r) => isDateInYmdRange(r.paymentDate, this.dateFrom, this.dateTo));
    this.filteredCount = list.length;
    this.filteredTotal = money(list.reduce((s, r) => s + r.amount, 0));
    this.dayGroups = this.groupByCalendarDay(list);
  }

  private groupByCalendarDay(rows: PaymentHistoryRow[]): PaymentHistoryDayGroup[] {
    if (rows.length === 0) return [];
    const groups: PaymentHistoryDayGroup[] = [];
    let currentYmd = '';
    let bucket: PaymentHistoryDayGroup | null = null;
    for (const r of rows) {
      const d = r.paymentDate;
      const ymd = d
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        : 'unknown';
      if (ymd !== currentYmd) {
        currentYmd = ymd;
        bucket = {
          ymd,
          heading: d
            ? d.toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric'
              })
            : 'Unknown date',
          rowCount: 0,
          dayTotal: 0,
          rows: []
        };
        groups.push(bucket);
      }
      bucket!.rows.push(r);
      bucket!.rowCount++;
      bucket!.dayTotal = money(bucket!.dayTotal + r.amount);
    }
    return groups;
  }

  formatMoney(n: number): string {
    return `\u20B9${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  openDocument(row: PaymentHistoryRow): void {
    if (!this.storeId || !row.documentId) return;
    if (row.source === 'draft_po') {
      void this.router.navigate(['/stores', this.storeId, 'pos'], {
        queryParams: { draftId: row.documentId }
      });
      return;
    }
    void this.router.navigate(['/stores', this.storeId, 'orders', 'view', row.documentId]);
  }
}
