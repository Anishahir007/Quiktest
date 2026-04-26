import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Firestore, arrayUnion, collection, doc, getDoc, getDocs, orderBy, query, updateDoc, where } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { RoleService } from '../../../services/role.service';
import { WithholdingTaxService } from '../../payment-ledgers/withholding-tax.service';

type AgentCommissionPayment = {
  amount: number;
  grossAmount?: number;
  netPayable?: number;
  paymentDate: string;
  mode: 'cash' | 'bank' | 'upi' | 'cheque' | 'other';
  reference?: string;
  notes?: string;
  tdsEnabled?: boolean;
  tdsInputMode?: 'percent' | 'amount';
  tdsRatePercent?: number;
  tdsAmount?: number;
  withholdingTax?: any;
  bankAccountId?: string;
  bankAccountName?: string;
  bankName?: string;
  bankAccountMasked?: string;
  bankIfsc?: string;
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
  agentCreditAccounts: Array<{
    id: string;
    customerName: string;
    customerIdDisplay: string;
    limitInr: number;
    outstandingAmount: number;
    availableInr: number;
  }> = [];
  bankAccounts: Array<{ id: string; accountName: string; bankName: string; accountNumber: string; ifscCode: string }> = [];

  newCommissionPayment: AgentCommissionPayment = {
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    tdsEnabled: false,
    tdsInputMode: 'percent',
    tdsRatePercent: 0,
    tdsAmount: 0,
    bankAccountId: '',
    reference: '',
    notes: ''
  };

  /** Dynamic role: edit agent + record commission payments. */
  canEditAgentProfile = true;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private roleService: RoleService,
    private withholdingTaxService: WithholdingTaxService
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
    const mod = await this.roleService.getExpandedModulesForStoreUser(this.storeId);
    this.canEditAgentProfile =
      mod === null || mod.has('manufacture-purchase.agents.edit');
    await this.loadBankAccounts();
    await this.loadAgent();
    await this.loadAgentCreditAccounts();
  }

  private async loadBankAccounts(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/bankMasters`);
      const snap = await getDocs(query(ref, orderBy('accountName')));
      this.bankAccounts = snap.docs.map((d) => {
        const data: any = d.data() || {};
        return {
          id: d.id,
          accountName: String(data?.accountName || ''),
          bankName: String(data?.bankName || ''),
          accountNumber: String(data?.accountNumber || ''),
          ifscCode: String(data?.ifscCode || '')
        };
      });
      if (!this.newCommissionPayment.bankAccountId && this.bankAccounts.length > 0) {
        this.newCommissionPayment.bankAccountId = this.bankAccounts[0].id;
      }
    } catch (e) {
      console.error(e);
      this.bankAccounts = [];
    }
  }

  private maskAccountNumber(value: string): string {
    const v = String(value || '').trim();
    if (!v) return '—';
    if (v.length <= 4) return v;
    return `${'*'.repeat(Math.max(0, v.length - 4))}${v.slice(-4)}`;
  }

  bankLabelById(bankId: string): string {
    const id = String(bankId || '').trim();
    if (!id) return '—';
    const b = this.bankAccounts.find((x) => x.id === id);
    if (!b) return '—';
    return `${b.accountName} - ${b.bankName} (${this.maskAccountNumber(b.accountNumber)})`;
  }

  private requiresBankForMode(mode: string): boolean {
    const m = String(mode || '').toLowerCase().trim();
    return m === 'bank' || m === 'upi' || m === 'cheque';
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

  async loadAgentCreditAccounts(): Promise<void> {
    if (!this.storeId || !this.agentId) return;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/creditAccounts`);
      const snap = await getDocs(query(ref, where('agentId', '==', this.agentId), orderBy('customerName')));
      this.agentCreditAccounts = snap.docs.map((d) => {
        const data: any = d.data() || {};
        const limitInr = Number(data.limitInr || 0);
        const outstandingAmount = Number(data.outstandingAmount || 0);
        return {
          id: d.id,
          customerName: String(data.customerName || '—'),
          customerIdDisplay: String(data.customerIdDisplay || data.customerId || '—'),
          limitInr,
          outstandingAmount,
          availableInr: Math.max(0, limitInr - outstandingAmount),
        };
      });
    } catch (e) {
      console.error(e);
      this.agentCreditAccounts = [];
      this.toast.show('Failed to load agent credit allocations', 'error');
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

  get totalCustomerCreditAssigned(): number {
    return this.agentCreditAccounts.reduce((sum, row) => sum + Number(row.limitInr || 0), 0);
  }

  get totalCustomerCreditAvailable(): number {
    return this.agentCreditAccounts.reduce((sum, row) => sum + Number(row.availableInr || 0), 0);
  }

  formatMoney(value: number): string {
    return `₹${(Number(value || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  formatDateValue(value: any): string {
    const s = String(value || '').trim();
    if (!s) return '—';
    const d = new Date(`${s}T00:00:00`);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleDateString('en-IN');
  }

  get newCommissionTdsPreview(): { tdsAmount: number; netPayable: number } {
    const mode = this.newCommissionPayment.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const c = this.withholdingTaxService.compute({
      partyType: 'agent',
      grossAmount: this.newCommissionPayment.amount,
      enabled: this.newCommissionPayment.tdsEnabled === true,
      ratePercent: mode === 'percent' ? this.newCommissionPayment.tdsRatePercent : 0,
      amount: mode === 'amount' ? this.newCommissionPayment.tdsAmount : 0,
      note: this.newCommissionPayment.notes,
      referenceId: this.agentId,
      referenceType: 'agent-commission-payment'
    });
    return { tdsAmount: c.taxAmount, netPayable: c.netPayable };
  }

  async recordCommissionPayment(): Promise<void> {
    if (!this.canEditAgentProfile) {
      this.toast.show('You do not have permission to record commission payments.', 'error');
      return;
    }
    if (!this.agentId || !this.storeId || !this.agent) return;
    const grossAmount = Number(this.newCommissionPayment.amount || 0);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      this.toast.show('Enter valid commission payment amount', 'error');
      return;
    }
    const pendingBeforePayment = Number(this.totalCommissionPending || 0);
    if (grossAmount - pendingBeforePayment > 0.01) {
      this.toast.show(`Amount exceeds pending commission (${this.formatMoney(pendingBeforePayment)})`, 'error');
      return;
    }
    const paymentDate = String(this.newCommissionPayment.paymentDate || '').trim();
    if (!paymentDate) {
      this.toast.show('Select payment date', 'error');
      return;
    }
    const paymentMode = String(this.newCommissionPayment.mode || 'other').toLowerCase().trim();
    const bankAccountId = String(this.newCommissionPayment.bankAccountId || '').trim();
    const bankRequired = this.requiresBankForMode(paymentMode);
    const bank = bankAccountId ? this.bankAccounts.find((b) => b.id === bankAccountId) : undefined;
    if (bankRequired && !bankAccountId) {
      this.toast.show('Bank/UPI/Cheque payment ke liye bank account select karo', 'error');
      return;
    }
    if (bankRequired && !bank) {
      this.toast.show('Selected bank account not found', 'error');
      return;
    }
    const tdsMode = this.newCommissionPayment.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const tdsComputed = this.withholdingTaxService.compute({
      partyType: 'agent',
      grossAmount,
      enabled: this.newCommissionPayment.tdsEnabled === true,
      ratePercent: tdsMode === 'percent' ? this.newCommissionPayment.tdsRatePercent : 0,
      amount: tdsMode === 'amount' ? this.newCommissionPayment.tdsAmount : 0,
      note: this.newCommissionPayment.notes,
      referenceId: this.agentId,
      referenceType: 'agent-commission-payment'
    });
    const entry: AgentCommissionPayment = {
      amount: tdsComputed.grossAmount,
      grossAmount: tdsComputed.grossAmount,
      netPayable: tdsComputed.netPayable,
      paymentDate,
      mode: (paymentMode as AgentCommissionPayment['mode']) || 'other',
      reference: String(this.newCommissionPayment.reference || '').trim(),
      notes: String(this.newCommissionPayment.notes || '').trim(),
      tdsEnabled: tdsComputed.enabled,
      tdsInputMode: tdsMode,
      tdsRatePercent: tdsMode === 'percent' ? tdsComputed.effectiveRatePercent : this.withholdingTaxService.percent(this.newCommissionPayment.tdsRatePercent),
      tdsAmount: tdsComputed.taxAmount,
      withholdingTax: tdsComputed,
      bankAccountId: bank?.id || '',
      bankAccountName: bank?.accountName || '',
      bankName: bank?.bankName || '',
      bankAccountMasked: bank ? this.maskAccountNumber(bank.accountNumber) : '',
      bankIfsc: bank?.ifscCode || '',
      createdAt: new Date()
    };

    this.paymentSaving = true;
    try {
      const nextTotalPaid = Number(this.agent.totalCommissionPaid || 0) + tdsComputed.grossAmount;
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
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: 0,
        tdsAmount: 0,
        bankAccountId: this.newCommissionPayment.bankAccountId,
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
