import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Firestore, arrayUnion, doc, getDoc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';

type AgentCommissionPayment = {
  amount: number;
  paymentDate: string;
  mode: 'cash' | 'bank' | 'upi' | 'cheque' | 'other';
  reference?: string;
  notes?: string;
  createdAt?: any;
};

@Component({
  selector: 'app-manufacture-agent-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './agent-view.component.html',
  styleUrls: ['./agent-view.component.css']
})
export class ManufactureAgentViewComponent implements OnInit {
  storeId = '';
  agentId = '';
  loading = false;
  paymentSaving = false;
  agent: any = null;

  newCommissionPayment: AgentCommissionPayment = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    reference: '',
    notes: ''
  };

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('id');
    if (!slug || !id) {
      this.toast.show('Invalid agent route', 'error');
      return;
    }
    this.storeId = slug;
    this.agentId = id;
    await this.loadAgent();
  }

  async loadAgent(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/agents/${this.agentId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Agent not found', 'error');
        return;
      }
      const d: any = snap.data() || {};
      const rows = Array.isArray(d.commissionPayments) ? d.commissionPayments : [];
      d.commissionPayments = [...rows]
        .map((p: any) => ({
          amount: Number(p?.amount || 0),
          paymentDate: String(p?.paymentDate || ''),
          mode: (String(p?.mode || 'other').toLowerCase() as AgentCommissionPayment['mode']),
          reference: String(p?.reference || ''),
          notes: String(p?.notes || ''),
          createdAt: p?.createdAt
        }))
        .sort((a, b) => new Date(b.paymentDate || 0).getTime() - new Date(a.paymentDate || 0).getTime());
      this.agent = d;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load agent', 'error');
    } finally {
      this.loading = false;
    }
  }

  get totalCommissionPending(): number {
    const earned = Number(this.agent?.totalCommissionEarned || 0);
    const paid = Number(this.agent?.totalCommissionPaid || 0);
    return Math.max(0, earned - paid);
  }

  get commissionPaymentRows(): AgentCommissionPayment[] {
    return Array.isArray(this.agent?.commissionPayments) ? this.agent.commissionPayments : [];
  }

  formatMoney(value: number): string {
    return `₹${(Number(value || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  async recordCommissionPayment(): Promise<void> {
    if (!this.agentId || !this.storeId || !this.agent) return;
    const amount = Number(this.newCommissionPayment.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      this.toast.show('Enter valid commission payment amount', 'error');
      return;
    }
    const paymentDate = String(this.newCommissionPayment.paymentDate || '').trim();
    if (!paymentDate) {
      this.toast.show('Select payment date', 'error');
      return;
    }
    const entry: AgentCommissionPayment = {
      amount,
      paymentDate,
      mode: this.newCommissionPayment.mode || 'other',
      reference: String(this.newCommissionPayment.reference || '').trim(),
      notes: String(this.newCommissionPayment.notes || '').trim(),
      createdAt: new Date()
    };

    this.paymentSaving = true;
    try {
      const nextTotalPaid = Number(this.agent.totalCommissionPaid || 0) + amount;
      const ref = doc(this.firestore, `stores/${this.storeId}/agents/${this.agentId}`);
      await updateDoc(ref, {
        commissionPayments: arrayUnion(entry as any),
        totalCommissionPaid: nextTotalPaid,
        updatedAt: new Date()
      } as any);
      this.agent.totalCommissionPaid = nextTotalPaid;
      this.agent.commissionPayments = [entry, ...(this.agent.commissionPayments || [])];
      this.newCommissionPayment = {
        amount: 0,
        paymentDate: new Date().toISOString().slice(0, 10),
        mode: 'bank',
        reference: '',
        notes: ''
      };
      this.toast.show('Commission payment recorded', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to record commission payment', 'error');
    } finally {
      this.paymentSaving = false;
    }
  }
}
