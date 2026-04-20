import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, arrayUnion, doc, updateDoc } from '@angular/fire/firestore';
import { fetchStoreSubcollectionOnce, LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { money } from './ledger-helpers';

type AgentRow = {
  id: string;
  name: string;
  phone: string;
  earned: number;
  paid: number;
  pending: number;
  paymentCount: number;
  status: string;
  pendingBucket: string;
  earnedDisplay: string;
  paidDisplay: string;
  pendingDisplay: string;
};

@Component({
  standalone: true,
  selector: 'app-agent-payment-ledger',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './agent-payment-ledger.component.html',
  styleUrls: ['./agent-payment-ledger.component.scss', './ledger-page.styles.scss']
})
export class AgentPaymentLedgerComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: AgentRow[] = [];
  tableColumns = [
    { label: 'Agent', field: 'name' },
    { label: 'Phone', field: 'phone' },
    { label: 'Earned', field: 'earnedDisplay' },
    { label: 'Paid', field: 'paidDisplay' },
    { label: 'Pending', field: 'pendingDisplay' },
    { label: 'Payments', field: 'paymentCount' },
    { label: 'Status', field: 'status' }
  ];
  tableFilters = [
    { field: 'status', label: 'Status', type: 'select' as const, options: ['active', 'inactive'] },
    { field: 'pendingBucket', label: 'Pending', type: 'select' as const, options: ['Has Pending', 'Clear'] }
  ];

  selectedAgentId = '';
  recording = false;
  form = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    reference: '',
    notes: ''
  };

  readonly ledgerPageSize = LEDGER_PAGE_SIZE;
  private agentById = new Map<string, any>();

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
      const [agents, draftOrders] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'agents'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders'),
      ]);
      const extraByAgent = new Map<string, number>();
      for (const d of draftOrders || []) {
        const isPoSalesDraft = String(d?.posKind || '').trim() === 'po_sales_order';
        const convertedOrderId = String(d?.convertedOrderId || '').trim();
        if (!isPoSalesDraft || convertedOrderId) continue;
        const aid = String(d?.agentId || '').trim();
        if (!aid) continue;
        const amt = money(Number(d?.agentCommissionAmount || 0));
        if (amt <= 0.009) continue;
        extraByAgent.set(aid, money((extraByAgent.get(aid) || 0) + amt));
      }
      this.agentById.clear();
      for (const a of agents || []) this.agentById.set(String(a?.id || ''), a);
      this.rows = (agents || []).map((a: any) => {
        const aid = String(a?.id || '');
        const draftExtra = money(extraByAgent.get(aid) || 0);
        const earned = money(Number(a?.totalCommissionEarned || 0) + draftExtra);
        const paid = money(Number(a?.totalCommissionPaid || 0));
        const pending = money(Math.max(0, earned - paid));
        const paymentCount = Array.isArray(a?.commissionPayments) ? a.commissionPayments.length : 0;
        return {
          id: aid,
          name: String(a?.name || '—'),
          phone: String(a?.phone || ''),
          earned,
          paid,
          pending,
          paymentCount,
          status: String(a?.status || 'active'),
          pendingBucket: pending > 0.01 ? 'Has Pending' : 'Clear',
          earnedDisplay: this.formatMoney(earned),
          paidDisplay: this.formatMoney(paid),
          pendingDisplay: this.formatMoney(pending)
        };
      }).sort((x, y) => y.pending - x.pending);
    } catch (e) {
      console.error('agent-payment-ledger load', e);
    } finally {
      this.loading = false;
    }
  }

  get selectedPending(): number {
    const row = this.rows.find((r) => r.id === this.selectedAgentId);
    return Number(row?.pending || 0);
  }

  async recordAgentPayment(): Promise<void> {
    const aid = String(this.selectedAgentId || '').trim();
    if (!aid) return;
    const amount = Number(this.form.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const pending = this.selectedPending;
    if (pending <= 0.01 || amount - pending > 0.01) return;
    const agent = this.agentById.get(aid);
    if (!agent) return;

    this.recording = true;
    try {
      const entry = {
        amount: money(amount),
        paymentDate: String(this.form.paymentDate || ''),
        mode: String(this.form.mode || 'bank'),
        reference: String(this.form.reference || '').trim(),
        notes: String(this.form.notes || '').trim(),
        createdAt: new Date(),
        source: 'agent-ledger'
      };
      const nextPaid = money(Number(agent?.totalCommissionPaid || 0) + amount);
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/agents/${aid}`), {
        commissionPayments: arrayUnion(entry as any),
        totalCommissionPaid: nextPaid,
        updatedAt: new Date()
      } as any);
      await this.load();
      this.form = {
        ...this.form,
        amount: 0,
        reference: '',
        notes: ''
      };
    } finally {
      this.recording = false;
    }
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
