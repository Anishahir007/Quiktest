import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CreditManagementService, CreditAccount, CreditTransaction } from './credit-management.service';

@Component({
  selector: 'app-credit-customer-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './credit-customer-detail.component.html',
  styleUrls: ['./credit-customer-detail.component.css'],
})
export class CreditCustomerDetailComponent implements OnInit {
  storeId = '';
  accountId = '';
  account: CreditAccount | null = null;
  transactions: CreditTransaction[] = [];
  loading = true;
  showAdjustModal = false;
  showPaymentModal = false;
  adjustLimitInr: number | null = null;
  paymentAmount: number | null = null;
  paymentNote = '';
  saving = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private creditService: CreditManagementService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    this.accountId = this.route.snapshot.paramMap.get('accountId') || '';
    if (!slug || !this.accountId) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.loadAccount();
    this.loadTransactions();
  }

  async loadAccount(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    try {
      this.account = await this.creditService.getCreditAccount(this.storeId, this.accountId);
    } finally {
      this.loading = false;
    }
  }

  async loadTransactions(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    try {
      this.transactions = await this.creditService.getTransactionsForAccount(
        this.storeId,
        this.accountId,
        30
      );
      if (this.account?.outstandingAmount === 0) {
        const pendingSales = this.transactions.filter(
          (t) => t.type === 'credit_sale' && (t.status === 'pending' || t.status === 'unpaid')
        );
        const totalPending = pendingSales.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        if (totalPending > 0) {
          await this.creditService.settlePendingCreditSalesForPayment(
            this.storeId,
            this.accountId,
            totalPending
          );
          this.transactions = await this.creditService.getTransactionsForAccount(
            this.storeId,
            this.accountId,
            30
          );
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  get overLimit(): number {
    if (!this.account || this.account.outstandingAmount <= this.account.limitInr) return 0;
    return this.account.outstandingAmount - this.account.limitInr;
  }

  get isBreached(): boolean {
    if (!this.account || this.account.limitInr <= 0) return false;
    return (this.account.outstandingAmount / this.account.limitInr) * 100 >= 100;
  }

  get isOnHold(): boolean {
    return this.account?.status === 'on_hold' || this.account?.status === 'blocked' || this.isBreached;
  }

  get daysOverdue(): number {
    const overdue = this.transactions.filter(
      (t) => (t.status === 'overdue' || t.status === 'unpaid') && t.type === 'credit_sale'
    );
    if (overdue.length === 0) return 0;
    const withDue = overdue.filter((t) => t.dueDate);
    if (withDue.length === 0) return 14;
    const today = new Date();
    let maxDays = 0;
    for (const t of withDue) {
      const due = new Date(t.dueDate!);
      if (due < today) {
        const days = Math.ceil((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
        maxDays = Math.max(maxDays, days);
      }
    }
    return maxDays || 14;
  }

  formatDate(d: any): string {
    if (!d) return '—';
    try {
      const date = d instanceof Date ? d : d?.toDate?.() || new Date(d);
      return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return '—';
    }
  }

  formatCurrency(n: number): string {
    return '₹' + (n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  backToList(): void {
    this.router.navigate(['../'], { relativeTo: this.route });
  }

  openAdjustModal(): void {
    this.adjustLimitInr = this.account?.limitInr ?? null;
    this.showAdjustModal = true;
  }

  closeAdjustModal(): void {
    this.showAdjustModal = false;
  }

  openPaymentModal(): void {
    this.paymentAmount = null;
    this.paymentNote = '';
    this.showPaymentModal = true;
  }

  closePaymentModal(): void {
    this.showPaymentModal = false;
  }

  async saveAdjustLimit(): Promise<void> {
    if (!this.storeId || !this.accountId || this.adjustLimitInr == null || this.adjustLimitInr < 0) return;
    this.saving = true;
    try {
      await this.creditService.updateCreditAccount(this.storeId, this.accountId, {
        limitInr: this.adjustLimitInr,
      });
      this.closeAdjustModal();
      await this.loadAccount();
    } catch (e) {
      console.error(e);
      const msg = String((e as any)?.message || '');
      if (msg.includes('AGENT_LIMIT_EXCEEDED')) {
        alert('Updated limit exceeds assigned agent credit limit.');
      } else {
        alert('Failed to update limit.');
      }
    } finally {
      this.saving = false;
    }
  }

  async logPayment(): Promise<void> {
    if (!this.storeId || !this.accountId || !this.account) return;
    const amount = Number(this.paymentAmount);
    if (!amount || amount <= 0) return;
    this.saving = true;
    try {
      const ref = 'PAY-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
      await this.creditService.addTransaction(this.storeId, {
        creditAccountId: this.accountId,
        customerId: this.account.customerId,
        type: 'payment',
        reference: ref,
        amount: -amount,
        status: 'settled',
        note: (this.paymentNote || '').trim() || undefined,
      });
      await this.creditService.settlePendingCreditSalesForPayment(this.storeId, this.accountId, amount);
      this.closePaymentModal();
      await this.loadAccount();
      await this.loadTransactions();
    } catch (e) {
      console.error(e);
      alert('Failed to log payment.');
    } finally {
      this.saving = false;
    }
  }

  async releaseHold(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    this.saving = true;
    try {
      await this.creditService.updateCreditAccount(this.storeId, this.accountId, { status: 'active' });
      await this.loadAccount();
    } catch (e) {
      console.error(e);
      alert('Failed to release hold.');
    } finally {
      this.saving = false;
    }
  }

  async setOnHold(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    if (!confirm('Put this account on hold? Dispatch will be blocked until released.')) return;
    this.saving = true;
    try {
      await this.creditService.updateCreditAccount(this.storeId, this.accountId, { status: 'on_hold' });
      await this.loadAccount();
    } catch (e) {
      console.error(e);
      alert('Failed to update status.');
    } finally {
      this.saving = false;
    }
  }

  async permanentlyBlock(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    if (!confirm('Permanently block this credit account? This action can be reversed later by updating status.')) return;
    this.saving = true;
    try {
      await this.creditService.updateCreditAccount(this.storeId, this.accountId, { status: 'blocked' });
      await this.loadAccount();
    } catch (e) {
      console.error(e);
      alert('Failed to block account.');
    } finally {
      this.saving = false;
    }
  }

  /** Release from blocked state (same as releaseHold but for blocked status) */
  async unblock(): Promise<void> {
    if (!this.storeId || !this.accountId) return;
    this.saving = true;
    try {
      await this.creditService.updateCreditAccount(this.storeId, this.accountId, { status: 'active' });
      await this.loadAccount();
    } catch (e) {
      console.error(e);
      alert('Failed to unblock account.');
    } finally {
      this.saving = false;
    }
  }
}
