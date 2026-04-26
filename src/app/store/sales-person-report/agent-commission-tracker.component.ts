import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, addDoc, getDocs, limit, orderBy, query } from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { WithholdingTaxService } from '../payment-ledgers/withholding-tax.service';

interface CommissionOrderRow {
  orderId: string;
  orderNumber: string;
  createdAt: Date;
  commissionAmount: number;
}

interface AgentTrackerRow {
  agentId: string | null;
  agentName: string;
  totalCommission: number;
  paidCommission: number;
  pendingCommission: number;
  orders: CommissionOrderRow[];
}

@Component({
  selector: 'app-agent-commission-tracker',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './agent-commission-tracker.component.html',
  styleUrls: ['./agent-commission-tracker.component.css'],
})
export class AgentCommissionTrackerComponent implements OnInit {
  storeId = '';
  startDate = '';
  endDate = '';
  loading = false;
  rows: AgentTrackerRow[] = [];
  tableRows: Array<{
    agentKey: string;
    agentName: string;
    rangeDate: Date | null;
    earnedDisplay: string;
    paidDisplay: string;
    pendingDisplay: string;
    payoutStatus: string;
    pendingBucket: string;
  }> = [];
  tableColumns = [
    { label: 'Agent', field: 'agentName' },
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
  savingAgentKey: string | null = null;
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
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 30);
    this.startDate = this.toYmd(start);
    this.endDate = this.toYmd(end);
    if (this.storeId) void this.loadTracker();
  }

  private money(v: any): number {
    return Math.round(Number(v || 0) * 100) / 100;
  }

  private earnedCommissionFromPayment(data: any, commissionField: 'agentCommissionAmount'): number {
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

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private resolveStoreId(): string {
    const fromRoute =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug') ||
      this.route.snapshot.pathFromRoot.map((r) => r.paramMap.get('slug')).find(Boolean) ||
      '';
    const fromStorage = localStorage.getItem('storeSlug') || '';
    const fromPath =
      typeof window !== 'undefined' ? window.location.pathname.match(/\/stores\/([^/]+)/)?.[1] || '' : '';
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

  rowKey(row: AgentTrackerRow): string {
    return this.keyOf(row.agentId, row.agentName);
  }

  get selectedRow(): AgentTrackerRow | null {
    if (!this.expandedKey) return null;
    return this.rows.find((r) => this.rowKey(r) === this.expandedKey) || null;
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

  getPayoutTdsPreview(row: AgentTrackerRow): { tdsAmount: number; netPayable: number } {
    const draft = this.getPayoutDraft(this.rowKey(row));
    const mode = draft.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const computed = this.withholdingTaxService.compute({
      partyType: 'agent',
      grossAmount: draft.amount || 0,
      enabled: draft.tdsEnabled === true,
      ratePercent: mode === 'percent' ? draft.tdsRatePercent : 0,
      amount: mode === 'amount' ? draft.tdsAmount : 0,
      note: draft.note,
      referenceId: row.agentId || '',
      referenceType: 'agent-commission-payout'
    });
    return { tdsAmount: computed.taxAmount, netPayable: computed.netPayable };
  }

  toggleRow(row: AgentTrackerRow): void {
    const key = this.rowKey(row);
    this.expandedKey = this.expandedKey === key ? null : key;
  }

  isExpanded(row: AgentTrackerRow): boolean {
    return this.expandedKey === this.rowKey(row);
  }

  async loadTracker(): Promise<void> {
    if (!this.storeId) this.storeId = this.resolveStoreId();
    if (!this.storeId) return;
    this.loading = true;
    try {
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const hasValidDates = Number.isFinite(startMs) && Number.isFinite(endMs);

      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const draftsRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);

      let ordersSnap;
      try {
        ordersSnap = await getDocs(query(ordersRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        ordersSnap = await getDocs(ordersRef);
      }
      let draftsSnap;
      try {
        draftsSnap = await getDocs(query(draftsRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        draftsSnap = await getDocs(draftsRef);
      }

      const map = new Map<string, AgentTrackerRow>();

      const upsertRow = (idRaw: any, nameRaw: any): AgentTrackerRow => {
        const id = String(idRaw || '').trim() || null;
        const name = String(nameRaw || '').trim() || (id ? 'Unknown' : 'Unassigned');
        const key = this.keyOf(id, name);
        if (!map.has(key)) {
          map.set(key, {
            agentId: id,
            agentName: name,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: [],
          });
        }
        return map.get(key)!;
      };

      ordersSnap.docs.forEach((d) => {
        const data = d.data();
        const created = data['createdAt'] || data['updatedAt'] || data['orderDate'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;
        const commissionAmount = this.earnedCommissionFromPayment(data, 'agentCommissionAmount');
        if (commissionAmount <= 0.009) return;
        const row = upsertRow(data['agentId'], data['agentName']);
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber: String(data['orderNumber'] || d.id),
          createdAt: created?.toDate?.() ?? new Date(createdMs),
          commissionAmount,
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
        const commissionAmount = this.earnedCommissionFromPayment(data, 'agentCommissionAmount');
        if (commissionAmount <= 0.009) return;
        const row = upsertRow(data['agentId'], data['agentName']);
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber: String(data['orderNumber'] || d.id),
          createdAt: created?.toDate?.() ?? new Date(createdMs),
          commissionAmount,
        });
      });

      let agentsSnap;
      try {
        agentsSnap = await getDocs(query(agentsRef, orderBy('updatedAt', 'desc'), limit(3000)));
      } catch {
        agentsSnap = await getDocs(agentsRef);
      }
      agentsSnap.docs.forEach((d) => {
        const data: any = d.data() || {};
        const id = String(d.id || data?.id || '').trim() || null;
        const name = String(data?.name || '').trim() || (id ? 'Unknown' : 'Unassigned');
        const row = upsertRow(id, name);
        const payments = Array.isArray(data?.commissionPayments) ? data.commissionPayments : [];
        let paidSum = 0;
        for (const p of payments) {
          const created = p?.createdAt || p?.updatedAt;
          const createdMs = this.extractMs(created);
          if (hasValidDates && created && !this.inDateRange(createdMs, startMs, endMs)) continue;
          paidSum += Number(p?.amount || 0);
        }
        if (!hasValidDates) {
          paidSum = Number(data?.totalCommissionPaid || paidSum || 0);
        }
        row.paidCommission = this.money(row.paidCommission + paidSum);
      });

      this.rows = Array.from(map.values())
        .map((r) => ({
          ...r,
          pendingCommission: this.money(Math.max(0, r.totalCommission - r.paidCommission)),
          orders: r.orders.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        }))
        .sort((a, b) => b.totalCommission - a.totalCommission);
      this.tableRows = this.rows.map((r) => ({
        agentKey: this.rowKey(r),
        agentName: r.agentName,
        rangeDate: null,
        earnedDisplay: `₹${r.totalCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        paidDisplay: `₹${r.paidCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        pendingDisplay: `₹${r.pendingCommission.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        payoutStatus: r.pendingCommission > 0.01 ? 'Pending payout' : 'Settled',
        pendingBucket: r.pendingCommission > 0.01 ? 'Has Pending' : 'Settled'
      }));
    } catch (err) {
      console.error('Agent commission tracker load error', err);
      this.rows = [];
      this.tableRows = [];
    } finally {
      this.loading = false;
    }
  }

  async saveCommissionPayout(row: AgentTrackerRow): Promise<void> {
    const aid = String(row.agentId || '').trim();
    if (!aid) {
      alert('Agent id missing. Please open valid agent row.');
      return;
    }
    const key = this.rowKey(row);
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
      partyType: 'agent',
      grossAmount: amount,
      enabled: draft.tdsEnabled === true,
      ratePercent: tdsMode === 'percent' ? draft.tdsRatePercent : 0,
      amount: tdsMode === 'amount' ? draft.tdsAmount : 0,
      note,
      referenceId: aid,
      referenceType: 'agent-commission-payout'
    });

    this.savingAgentKey = key;
    try {
      const approvalRef = collection(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals`);
      await addDoc(approvalRef, {
        type: 'agent-commission',
        agentId: aid,
        agentName: row.agentName,
        amount: tdsComputed.grossAmount,
        grossAmount: tdsComputed.grossAmount,
        netPayable: tdsComputed.netPayable,
        tdsEnabled: tdsComputed.enabled,
        tdsInputMode: tdsMode,
        tdsRatePercent:
          tdsMode === 'percent'
            ? tdsComputed.effectiveRatePercent
            : this.withholdingTaxService.percent(draft.tdsRatePercent),
        tdsAmount: tdsComputed.taxAmount,
        withholdingTax: tdsComputed,
        note,
        status: 'pending',
        createdAt: Timestamp.now(),
      });
      this.payoutDraft[key] = {
        amount: null,
        note: '',
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: null,
        tdsAmount: null
      };
      alert('Agent commission payout request sent for approval.');
    } catch (err) {
      console.error('Agent commission payout save failed', err);
      alert('Agent commission payout save nahi ho paya. Please try again.');
    } finally {
      this.savingAgentKey = null;
    }
  }

  onRowClick(row: any): void {
    const key = String(row?.agentKey || '').trim();
    if (!key) return;
    this.expandedKey = key;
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

