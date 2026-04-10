import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, arrayUnion, collection, collectionData, doc, updateDoc } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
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
export class AgentPaymentLedgerComponent implements OnInit, OnDestroy {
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

  selectedAgentId = '';
  recording = false;
  form = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    reference: '',
    notes: ''
  };

  private sub?: Subscription;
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
    this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private load(): void {
    this.sub = collectionData(collection(this.firestore, `stores/${this.storeId}/agents`), { idField: 'id' }).subscribe({
      next: (agents: any[]) => {
        this.agentById.clear();
        for (const a of agents || []) this.agentById.set(String(a?.id || ''), a);
        this.rows = (agents || []).map((a: any) => {
          const earned = money(Number(a?.totalCommissionEarned || 0));
          const paid = money(Number(a?.totalCommissionPaid || 0));
          const pending = money(Math.max(0, earned - paid));
          const paymentCount = Array.isArray(a?.commissionPayments) ? a.commissionPayments.length : 0;
          return {
            id: String(a?.id || ''),
            name: String(a?.name || '—'),
            phone: String(a?.phone || ''),
            earned,
            paid,
            pending,
            paymentCount,
            status: String(a?.status || 'active'),
            earnedDisplay: this.formatMoney(earned),
            paidDisplay: this.formatMoney(paid),
            pendingDisplay: this.formatMoney(pending)
          };
        }).sort((x, y) => y.pending - x.pending);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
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
