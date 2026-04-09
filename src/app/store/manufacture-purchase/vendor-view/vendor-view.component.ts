import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Firestore, collection, collectionData, doc, getDoc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { Subscription } from 'rxjs';
import {
  isPurchaseCancelled,
  money,
  purchaseBalancePending,
  purchaseGrandTotal,
  purchasePaidAmount
} from '../../payment-ledgers/ledger-helpers';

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
  recordingPayment = false;
  paymentForm = {
    purchaseId: '',
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    mode: 'bank',
    reference: '',
    notes: ''
  };
  private purchaseById = new Map<string, any>();
  private purchasesSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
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
    this.loadVendorPayments();
  }

  ngOnDestroy(): void {
    this.purchasesSub?.unsubscribe();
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

  private loadVendorPayments(): void {
    this.purchasesSub?.unsubscribe();
    const ref = collection(this.firestore, `stores/${this.storeId}/purchases`);
    this.purchasesSub = collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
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
      },
      error: () => {
        this.paymentRows = [];
        this.totalPayable = 0;
        this.totalPaid = 0;
        this.totalPending = 0;
      }
    });
  }

  formatMoney(value: number): string {
    return `₹${money(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  get selectedPurchasePending(): number {
    const pid = String(this.paymentForm.purchaseId || '').trim();
    const row = this.paymentRows.find((r) => r.purchaseId === pid);
    return Number(row?.pending || 0);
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

    const purchase = this.purchaseById.get(purchaseId);
    if (!purchase) {
      this.toast.show('Purchase data not found', 'error');
      return;
    }
    const existingPayments = Array.isArray(purchase?.payments) ? [...purchase.payments] : [];
    const newEntry = {
      amount: money(amount),
      mode: String(this.paymentForm.mode || 'bank'),
      note: String(this.paymentForm.notes || '').trim(),
      reference: String(this.paymentForm.reference || '').trim(),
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
