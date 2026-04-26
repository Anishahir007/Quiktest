import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, addDoc, collection, getDocs, limit, orderBy, query } from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { WithholdingTaxService } from '../payment-ledgers/withholding-tax.service';

interface CommissionOrderRow {
  orderId: string;
  orderNumber: string;
  createdAt: Date;
  commissionAmount: number;
}

interface CommissionTrackerRow {
  salesPersonId: string | null;
  salesPersonName: string;
  totalCommission: number;
  paidCommission: number;
  pendingCommission: number;
  orders: CommissionOrderRow[];
}

@Component({
  selector: 'app-sales-person-commission-tracker',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './sales-person-commission-tracker.component.html',
  styleUrls: ['./sales-person-commission-tracker.component.css']
})
export class SalesPersonCommissionTrackerComponent implements OnInit, OnChanges {
  @Input() storeId = '';
  @Input() startDate = '';
  @Input() endDate = '';
  @Output() commissionUpdated = new EventEmitter<void>();

  loading = false;
  rows: CommissionTrackerRow[] = [];
  tableRows: Array<{
    salesPersonKey: string;
    salesPersonName: string;
    rangeDate: Date | null;
    earnedDisplay: string;
    paidDisplay: string;
    pendingDisplay: string;
    payoutStatus: string;
    pendingBucket: string;
  }> = [];
  tableColumns = [
    { label: 'Sales Person', field: 'salesPersonName' },
    { label: 'Earned (₹)', field: 'earnedDisplay' },
    { label: 'Paid (₹)', field: 'paidDisplay' },
    { label: 'Pending (₹)', field: 'pendingDisplay' },
    { label: 'Payout', field: 'payoutStatus' }
  ];
  tableFilters = [
    { field: 'rangeDate', label: 'Date range', type: 'dateRange' as const },
    { field: 'pendingBucket', label: 'Pending', type: 'select' as const, options: ['Has Pending', 'Settled'] }
  ];
  expandedKey: string | null = null;
  detailPage = 1;
  readonly detailPageSize = 10;
  savingSalesPersonKey: string | null = null;
  payoutDraft: Record<string, {
    amount: number | null;
    note: string;
    tdsEnabled: boolean;
    tdsInputMode: 'percent' | 'amount';
    tdsRatePercent: number | null;
    tdsAmount: number | null;
  }> = {};

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private withholdingTaxService: WithholdingTaxService
  ) {}

  ngOnInit(): void {
    this.storeId = this.resolveStoreId();
    if (!this.startDate || !this.endDate) {
      const end = new Date();
      const start = new Date();
      start.setDate(start.getDate() - 30);
      this.startDate = this.toYmd(start);
      this.endDate = this.toYmd(end);
    }
    if (this.storeId) {
      void this.loadTracker();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['storeId'] || changes['startDate'] || changes['endDate']) && this.storeId && this.startDate && this.endDate) {
      void this.loadTracker();
    }
  }

  private money(v: any): number {
    return Math.round(Number(v || 0) * 100) / 100;
  }

  private earnedCommissionFromPayment(data: any, commissionField: 'salesPersonCommissionAmount'): number {
    const total = Math.max(0, Number(data?.['total'] || 0));
    const baseCommission = Math.max(0, Number(data?.[commissionField] || 0));
    const paidFromField = Math.max(0, Number(data?.['paidAmount'] || 0));
    const paidFromRows = Array.isArray(data?.['payments'])
      ? data['payments'].reduce((s: number, p: any) => s + Math.max(0, Number(p?.amount || 0)), 0)
      : 0;
    const paid = Math.max(paidFromField, paidFromRows);
    if (total <= 0.009 || baseCommission <= 0.009 || paid <= 0.009) return 0;
    const ratio = Math.min(1, paid / total);
    return this.money(baseCommission * ratio);
  }

  private resolveStoreId(): string {
    const fromRoute =
      this.storeId ||
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug') ||
      this.route.snapshot.pathFromRoot.map((r) => r.paramMap.get('slug')).find(Boolean) ||
      '';

    const fromStorage = localStorage.getItem('storeSlug') || '';
    const fromPath = (typeof window !== 'undefined'
      ? (window.location.pathname.match(/\/stores\/([^/]+)/)?.[1] || '')
      : '');

    return String(fromRoute || fromStorage || fromPath || '').trim();
  }

  private extractMs(raw: any): number {
    const ms = raw?.toMillis?.() ?? (raw?.seconds ? raw.seconds * 1000 : 0);
    return Number(ms || 0);
  }

  private inDateRange(ms: number, startMs: number, endMs: number): boolean {
    return ms >= startMs && ms <= endMs;
  }

  private keyOf(id: string | null, name: string): string {
    return id || `__${name || 'unassigned'}__`;
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  rowKey(row: CommissionTrackerRow): string {
    return this.keyOf(row.salesPersonId, row.salesPersonName);
  }

  get selectedRow(): CommissionTrackerRow | null {
    if (!this.expandedKey) return null;
    return this.rows.find((r) => this.rowKey(r) === this.expandedKey) || null;
  }

  get paginatedSelectedOrders(): CommissionOrderRow[] {
    const row = this.selectedRow;
    if (!row) return [];
    const start = (this.detailPage - 1) * this.detailPageSize;
    return row.orders.slice(start, start + this.detailPageSize);
  }

  get detailTotalPages(): number {
    const row = this.selectedRow;
    if (!row) return 1;
    return Math.max(1, Math.ceil(row.orders.length / this.detailPageSize));
  }

  prevDetailPage(): void {
    if (this.detailPage > 1) this.detailPage--;
  }

  nextDetailPage(): void {
    if (this.detailPage < this.detailTotalPages) this.detailPage++;
  }

  getPayoutDraft(key: string): {
    amount: number | null;
    note: string;
    tdsEnabled: boolean;
    tdsInputMode: 'percent' | 'amount';
    tdsRatePercent: number | null;
    tdsAmount: number | null;
  } {
    if (!this.payoutDraft[key]) {
      this.payoutDraft[key] = {
        amount: null,
        note: '',
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: null,
        tdsAmount: null
      };
    }
    return this.payoutDraft[key];
  }

  getPayoutTdsPreview(row: CommissionTrackerRow): { tdsAmount: number; netPayable: number } {
    const draft = this.getPayoutDraft(this.rowKey(row));
    const mode = draft.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const computed = this.withholdingTaxService.compute({
      partyType: 'salesPerson',
      grossAmount: draft.amount || 0,
      enabled: draft.tdsEnabled === true,
      ratePercent: mode === 'percent' ? draft.tdsRatePercent : 0,
      amount: mode === 'amount' ? draft.tdsAmount : 0,
      note: draft.note,
      referenceId: row.salesPersonId || '',
      referenceType: 'sales-person-commission-payout'
    });
    return { tdsAmount: computed.taxAmount, netPayable: computed.netPayable };
  }

  async loadTracker(): Promise<void> {
    if (!this.storeId) {
      this.storeId = this.resolveStoreId();
    }
    if (!this.storeId) return;
    this.loading = true;
    try {
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const hasValidDates = Number.isFinite(startMs) && Number.isFinite(endMs);

      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const draftsRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      let ordersSnap;
      try {
        ordersSnap = await getDocs(query(ordersRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        // Fallback: if ordered query fails for any reason, still load raw orders.
        ordersSnap = await getDocs(ordersRef);
      }
      let draftsSnap;
      try {
        draftsSnap = await getDocs(query(draftsRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        draftsSnap = await getDocs(draftsRef);
      }

      const map = new Map<string, CommissionTrackerRow>();
      ordersSnap.docs.forEach((d) => {
        const data = d.data();
        const created = data['createdAt'] || data['updatedAt'] || data['orderDate'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        const commissionAmount = this.earnedCommissionFromPayment(data, 'salesPersonCommissionAmount');
        const orderNumber = String(data['orderNumber'] || d.id);
        const createdAt = created?.toDate?.() ?? new Date(createdMs);

        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber,
          createdAt,
          commissionAmount
        });
      });
      draftsSnap.docs.forEach((d) => {
        const data = d.data();
        const isPoSalesDraft = String(data['posKind'] || '').trim() === 'po_sales_order';
        const convertedOrderId = String(data['convertedOrderId'] || '').trim();
        if (!isPoSalesDraft || convertedOrderId) return;
        const created = data['createdAt'] || data['updatedAt'] || data['orderDate'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        const commissionAmount = this.earnedCommissionFromPayment(data, 'salesPersonCommissionAmount');
        const orderNumber = String(data['orderNumber'] || d.id);
        const createdAt = created?.toDate?.() ?? new Date(createdMs);

        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber,
          createdAt,
          commissionAmount
        });
      });

      const payoutRef = collection(this.firestore, `stores/${this.storeId}/salesPersonCommissionPayments`);
      let payoutSnap;
      try {
        payoutSnap = await getDocs(query(payoutRef, orderBy('createdAt', 'desc'), limit(5000)));
      } catch {
        payoutSnap = await getDocs(payoutRef);
      }
      payoutSnap.docs.forEach((d) => {
        const data = d.data();
        const created = data['createdAt'] || data['updatedAt'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.paidCommission = this.money(row.paidCommission + Number(data['amount'] || 0));
      });

      this.rows = Array.from(map.values())
        .map((r) => ({
          ...r,
          pendingCommission: this.money(Math.max(0, r.totalCommission - r.paidCommission)),
          orders: r.orders.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        }))
        .sort((a, b) => b.totalCommission - a.totalCommission);
      this.tableRows = this.rows.map((r) => ({
        salesPersonKey: this.rowKey(r),
        salesPersonName: r.salesPersonName,
        rangeDate: null,
        earnedDisplay: `₹${r.totalCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        paidDisplay: `₹${r.paidCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        pendingDisplay: `₹${r.pendingCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        payoutStatus: r.pendingCommission > 0.01 ? 'Pending payout' : 'Settled',
        pendingBucket: r.pendingCommission > 0.01 ? 'Has Pending' : 'Settled'
      }));
    } catch (err) {
      console.error('Commission tracker load error', err);
      this.rows = [];
      this.tableRows = [];
    } finally {
      this.loading = false;
    }
  }

  async saveCommissionPayout(row: CommissionTrackerRow): Promise<void> {
    const key = this.keyOf(row.salesPersonId, row.salesPersonName);
    const draft = this.getPayoutDraft(key);
    const amount = this.money(draft.amount || 0);
    const note = String(draft.note || '').trim();

    if (!amount || amount <= 0) {
      alert('Commission payout amount enter karein.');
      return;
    }
    if (amount > row.pendingCommission + 0.01) {
      alert(`Amount pending commission se zyada hai. Max: ₹${row.pendingCommission.toFixed(2)}`);
      return;
    }

    const tdsMode = draft.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const tdsComputed = this.withholdingTaxService.compute({
      partyType: 'salesPerson',
      grossAmount: amount,
      enabled: draft.tdsEnabled === true,
      ratePercent: tdsMode === 'percent' ? draft.tdsRatePercent : 0,
      amount: tdsMode === 'amount' ? draft.tdsAmount : 0,
      note,
      referenceId: row.salesPersonId || '',
      referenceType: 'sales-person-commission-payout'
    });

    this.savingSalesPersonKey = key;
    try {
      const approvalRef = collection(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals`);
      await addDoc(approvalRef, {
        type: 'sales-person-commission',
        salesPersonId: row.salesPersonId,
        salesPersonName: row.salesPersonName,
        amount: tdsComputed.grossAmount,
        grossAmount: tdsComputed.grossAmount,
        netPayable: tdsComputed.netPayable,
        tdsEnabled: tdsComputed.enabled,
        tdsInputMode: tdsMode,
        tdsRatePercent: tdsMode === 'percent' ? tdsComputed.effectiveRatePercent : this.withholdingTaxService.percent(draft.tdsRatePercent),
        tdsAmount: tdsComputed.taxAmount,
        withholdingTax: tdsComputed,
        note,
        status: 'pending',
        createdAt: Timestamp.now()
      });
      this.payoutDraft[key] = {
        amount: null,
        note: '',
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: null,
        tdsAmount: null
      };
      alert('Commission payout request sent for approval.');
      this.commissionUpdated.emit();
    } catch (err) {
      console.error('Commission payout save failed', err);
      alert('Commission payout save nahi ho paya. Please try again.');
    } finally {
      this.savingSalesPersonKey = null;
    }
  }

  onRowClick(row: any): void {
    const key = String(row?.salesPersonKey || '').trim();
    if (!key) return;
    this.expandedKey = key;
    this.detailPage = 1;
  }

  onTableFilterChange(query: { fromDate?: string; toDate?: string } | null): void {
    const nextFrom = String(query?.fromDate || '').trim();
    const nextTo = String(query?.toDate || '').trim();
    if (nextFrom === this.startDate && nextTo === this.endDate) return;
    this.startDate = nextFrom;
    this.endDate = nextTo;
    void this.loadTracker();
  }
}
