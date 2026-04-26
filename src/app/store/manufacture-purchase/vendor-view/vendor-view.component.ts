import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Firestore, collection, doc, getDoc, getDocs, query, orderBy, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import {
  isPurchaseCancelled,
  money,
  purchaseBalancePending,
  purchaseGrandTotal,
  purchasePaidAmount
} from '../../payment-ledgers/ledger-helpers';
import { WithholdingTaxService } from '../../payment-ledgers/withholding-tax.service';

type VendorPaymentRow = {
  purchaseId: string;
  invoiceNo: string;
  invoiceDate: Date | null;
  total: number;
  paid: number;
  pending: number;
};

@Component({
  selector: 'app-manufacture-vendor-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './vendor-view.component.html',
  styleUrls: ['./vendor-view.component.css']
})
export class ManufactureVendorViewComponent implements OnInit {
  storeId = '';
  vendorId = '';
  loading = false;
  vendor: any = null;
  paymentRows: VendorPaymentRow[] = [];
  totalPayable = 0;
  totalPaid = 0;
  totalPending = 0;
  bankAccounts: Array<{ id: string; accountName: string; bankName: string; accountNumber: string; ifscCode: string }> = [];
  recordingPayment = false;
  paymentForm = {
    purchaseId: '',
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    tdsEnabled: false,
    tdsInputMode: 'percent' as 'percent' | 'amount',
    tdsRatePercent: 0,
    tdsAmount: 0,
    bankAccountId: '',
    reference: '',
    notes: ''
  };
  private purchaseById = new Map<string, any>();

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private withholdingTaxService: WithholdingTaxService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('id');
    if (!slug || !id) {
      this.toast.show('Invalid vendor route', 'error');
      return;
    }
    this.storeId = slug;
    this.vendorId = id;
    await this.loadVendor();
    await this.loadBankAccounts();
    await this.loadVendorPayments();
  }

  private async loadVendor(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/vendors/${this.vendorId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Vendor not found', 'error');
        return;
      }
      this.vendor = snap.data() || {};
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load vendor', 'error');
    } finally {
      this.loading = false;
    }
  }

  vendorCode(): string {
    if (this.vendor?.vendorUniqueId) return String(this.vendor.vendorUniqueId);
    return `VND-${String(this.vendorId || '').slice(0, 8).toUpperCase()}`;
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') {
      try {
        return v.toDate();
      } catch {
        return null;
      }
    }
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  private async loadVendorPayments(): Promise<void> {
    const ref = collection(this.firestore, `stores/${this.storeId}/purchases`);
    try {
      const snap = await getDocs(ref);
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      const targetId = String(this.vendorId || '').trim();
      const targetName = String(this.vendor?.name || '').trim().toLowerCase();
      const filtered = (rows || []).filter((p: any) => {
        if (isPurchaseCancelled(p)) return false;
        const pid = String(p?.vendorId || '').trim();
        if (targetId && pid && pid === targetId) return true;
        if (!targetName) return false;
        return String(p?.vendorName || '').trim().toLowerCase() === targetName;
      });

      const mapped: VendorPaymentRow[] = filtered
        .map((p: any) => ({
          purchaseId: String(p?.id || ''),
          invoiceNo: String(p?.invoiceNo || p?.id || ''),
          invoiceDate: this.toDate(p?.invoiceDate) || this.toDate(p?.createdAt),
          total: purchaseGrandTotal(p),
          paid: purchasePaidAmount(p),
          pending: purchaseBalancePending(p)
        }))
        .sort((a, b) => (b.invoiceDate?.getTime?.() || 0) - (a.invoiceDate?.getTime?.() || 0));

      this.purchaseById.clear();
      for (const p of filtered) {
        this.purchaseById.set(String(p?.id || ''), p);
      }
      this.paymentRows = mapped;
      if (this.paymentRows.length > 0 && !this.paymentForm.purchaseId) {
        const firstPending = this.paymentRows.find((r) => r.pending > 0.01);
        this.paymentForm.purchaseId = firstPending?.purchaseId || this.paymentRows[0].purchaseId;
      }
      this.totalPayable = money(mapped.reduce((s, r) => s + r.total, 0));
      this.totalPaid = money(mapped.reduce((s, r) => s + r.paid, 0));
      this.totalPending = money(mapped.reduce((s, r) => s + r.pending, 0));
    } catch (e) {
      console.error(e);
      this.paymentRows = [];
      this.totalPayable = 0;
      this.totalPaid = 0;
      this.totalPending = 0;
    }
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
      if (!this.paymentForm.bankAccountId && this.bankAccounts.length > 0) {
        this.paymentForm.bankAccountId = this.bankAccounts[0].id;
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

  bankOptionLabel(bankId: string): string {
    return this.bankLabelById(bankId);
  }

  private requiresBankForMode(mode: string): boolean {
    const m = String(mode || '').toLowerCase().trim();
    return m === 'bank' || m === 'upi' || m === 'cheque';
  }

  latestPaymentBankLabel(purchaseId: string): string {
    const p = this.purchaseById.get(String(purchaseId || '').trim());
    const payments = Array.isArray(p?.payments) ? p.payments : [];
    if (!payments.length) return '—';
    const last = payments[payments.length - 1];
    const bankId = String(last?.bankAccountId || '').trim();
    return this.bankLabelById(bankId);
  }

  formatMoney(value: number): string {
    return `₹${money(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  get selectedPurchasePending(): number {
    const pid = String(this.paymentForm.purchaseId || '').trim();
    const row = this.paymentRows.find((r) => r.purchaseId === pid);
    return Number(row?.pending || 0);
  }

  get paymentTdsPreview(): { tdsAmount: number; netPayable: number } {
    const mode = this.paymentForm.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const c = this.withholdingTaxService.compute({
      partyType: 'vendor',
      grossAmount: this.paymentForm.amount,
      enabled: this.paymentForm.tdsEnabled === true,
      ratePercent: mode === 'percent' ? this.paymentForm.tdsRatePercent : 0,
      amount: mode === 'amount' ? this.paymentForm.tdsAmount : 0,
      note: this.paymentForm.notes,
      referenceId: this.paymentForm.purchaseId,
      referenceType: 'vendor-purchase-payment'
    });
    return { tdsAmount: c.taxAmount, netPayable: c.netPayable };
  }

  async recordPayment(): Promise<void> {
    const purchaseId = String(this.paymentForm.purchaseId || '').trim();
    if (!purchaseId) {
      this.toast.show('Select invoice first', 'error');
      return;
    }
    const amount = Number(this.paymentForm.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      this.toast.show('Enter valid payment amount', 'error');
      return;
    }
    const pending = this.selectedPurchasePending;
    if (pending <= 0.01) {
      this.toast.show('Selected invoice already fully paid', 'error');
      return;
    }
    if (amount - pending > 0.01) {
      this.toast.show(`Amount exceeds pending (${this.formatMoney(pending)})`, 'error');
      return;
    }
    const date = String(this.paymentForm.paymentDate || '').trim();
    if (!date) {
      this.toast.show('Select payment date', 'error');
      return;
    }
    const paymentMode = String(this.paymentForm.mode || 'other').toLowerCase().trim();
    const bankAccountId = String(this.paymentForm.bankAccountId || '').trim();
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

    const purchase = this.purchaseById.get(purchaseId);
    if (!purchase) {
      this.toast.show('Purchase data not found', 'error');
      return;
    }
    const existingPayments = Array.isArray(purchase?.payments) ? [...purchase.payments] : [];
    const tdsMode = this.paymentForm.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const tdsComputed = this.withholdingTaxService.compute({
      partyType: 'vendor',
      grossAmount: amount,
      enabled: this.paymentForm.tdsEnabled === true,
      ratePercent: tdsMode === 'percent' ? this.paymentForm.tdsRatePercent : 0,
      amount: tdsMode === 'amount' ? this.paymentForm.tdsAmount : 0,
      note: this.paymentForm.notes,
      referenceId: purchaseId,
      referenceType: 'vendor-purchase-payment'
    });

    const newEntry = {
      amount: tdsComputed.grossAmount,
      grossAmount: tdsComputed.grossAmount,
      netPayable: tdsComputed.netPayable,
      mode: paymentMode || 'other',
      note: String(this.paymentForm.notes || '').trim(),
      reference: String(this.paymentForm.reference || '').trim(),
      tdsEnabled: tdsComputed.enabled,
      tdsInputMode: tdsMode,
      tdsRatePercent: tdsMode === 'percent' ? tdsComputed.effectiveRatePercent : this.withholdingTaxService.percent(this.paymentForm.tdsRatePercent),
      tdsAmount: tdsComputed.taxAmount,
      withholdingTax: tdsComputed,
      bankAccountId: bank?.id || '',
      bankAccountName: bank?.accountName || '',
      bankName: bank?.bankName || '',
      bankAccountMasked: bank ? this.maskAccountNumber(bank.accountNumber) : '',
      bankIfsc: bank?.ifscCode || '',
      paidAt: new Date(date),
      createdAt: new Date(),
      source: 'vendor-view'
    };
    const nextPayments = [...existingPayments, newEntry];
    const nextPaid = money(nextPayments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0));

    this.recordingPayment = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/purchases/${purchaseId}`);
      await updateDoc(ref, {
        payments: nextPayments,
        paidAmount: nextPaid,
        updatedAt: new Date()
      } as any);
      this.paymentForm = {
        ...this.paymentForm,
        amount: 0,
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: 0,
        tdsAmount: 0,
        reference: '',
        notes: ''
      };
      this.toast.show('Vendor payment recorded successfully', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to record payment', 'error');
    } finally {
      this.recordingPayment = false;
    }
  }
}
