import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Firestore, Timestamp, addDoc, collection, doc, getDoc, getDocs, increment, limit, query, updateDoc, where } from '@angular/fire/firestore';
import { Storage, getDownloadURL, ref, uploadBytes } from '@angular/fire/storage';
import { AuthService } from '../../../../services/auth.service';
import { ChallanInvoiceService } from '../../services/challan-invoice.service';
import { normalizeStoreUserRole } from '../../../payment-approvals/payment-approvals-role.guard';

@Component({
  selector: 'app-view-draft-order',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './view-draft-order.component.html',
  styleUrls: ['./view-draft-order.component.css'],
})
export class ViewDraftOrderComponent implements OnInit {
  storeId = '';
  draftId = '';
  loading = true;
  currentUserRoleResolved = '';
  draft: any = null;
  challanHistory: any[] = [];
  private dispatchedChallanIds = new Set<string>();
  submittingPayment = false;
  convertingToTaxInvoice = false;
  paymentProofFile: File | null = null;
  paymentForm = {
    amount: 0,
    mode: 'upi',
    transactionId: '',
    note: '',
  };
  private challanCustomer: any | null = null;
  private productColorById: Record<string, string> = {};
  creditPreview: {
    loading: boolean;
    hasAccount: boolean;
    availableCredit: number;
    requiredCredit: number;
    invoiceTotal: number;
    paidAmount: number;
    allowed: boolean;
    message: string;
  } = {
    loading: false,
    hasAccount: false,
    availableCredit: 0,
    requiredCredit: 0,
    invoiceTotal: 0,
    paidAmount: 0,
    allowed: true,
    message: '',
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private storage: Storage,
    private authService: AuthService,
    private challanInvoice: ChallanInvoiceService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug') || '';
    const id = this.route.snapshot.paramMap.get('id') || '';
    if (!slug || !id) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.draftId = id;
    await this.loadCurrentUserRoleContext();
    await this.loadDraft();
  }

  get canConvertTaxInvoice(): boolean {
    const r = this.currentUserRoleResolved;
    return (
      r === 'admin' ||
      r === 'store admin' ||
      r === 'account manager' ||
      r === 'accounts manager' ||
      r === 'account executive' ||
      r === 'accounts executive' ||
      r === 'accounts'
    );
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      let resolved = await this.authService.getCurrentUserRole();
      if (uid && this.storeId) {
        const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${uid}`);
        const storeUserSnap = await getDoc(storeUserRef);
        if (storeUserSnap.exists()) {
          const d: any = storeUserSnap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRoleResolved = normalizeStoreUserRole(resolved);
    } catch {
      this.currentUserRoleResolved = '';
    }
  }

  private async loadDraft(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data: any = { id: snap.id, ...(snap.data() as any) };
        const paidFromEntries = Array.isArray(data?.payments)
          ? data.payments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0)
          : 0;
        const paidAmount = Math.max(Number(data?.paidAmount || 0), Number(paidFromEntries || 0));
        const total = Number(data?.total || 0);
        const balance = Math.max(0, Math.round((total - paidAmount) * 100) / 100);
        this.draft = {
          ...data,
          paidAmount,
          balance,
          paymentStatus: balance <= 0.009 ? 'complete' : (paidAmount > 0 ? 'partial' : String(data?.paymentStatus || 'draft')),
        };
      } else {
        this.draft = null;
      }
      await this.loadProductColorFallbackMap();
      await this.loadChallanCustomerForDraft();
      await this.loadChallanHistory();
      await this.syncCreditUsageForConvertedOrderCurrentState();
      await this.refreshCreditPreview();
      await this.loadDispatchedChallanIds();
    } catch (e) {
      console.error(e);
      this.draft = null;
      this.challanCustomer = null;
      this.challanHistory = [];
    } finally {
      this.loading = false;
    }
  }

  private async loadChallanCustomerForDraft(): Promise<void> {
    this.challanCustomer = null;
    if (!this.storeId || !this.draft?.customerId) return;
    const cid = String(this.draft.customerId).trim();
    if (!cid) return;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/customers/${cid}`));
      if (snap.exists()) this.challanCustomer = { id: snap.id, ...(snap.data() as any) };
    } catch (e) {
      console.error('loadChallanCustomerForDraft', e);
    }
  }

  formatDate(v: any): string {
    if (!v) return '—';
    try {
      const d = v?.toDate?.() ?? new Date(v);
      return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '—';
    }
  }

  fmt(n: any): string {
    const x = Math.round(Number(n || 0) * 100) / 100;
    return `₹${x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private money(n: any): number {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  private async getCustomerCreditAccount(): Promise<any | null> {
    const customerId = String(this.draft?.customerId || '').trim();
    if (!this.storeId || !customerId) return null;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/creditAccounts`);
      const snap = await getDocs(query(ref, where('customerId', '==', customerId), limit(1)));
      if (snap.empty) return null;
      const d = snap.docs[0];
      return { id: d.id, ...(d.data() as any) };
    } catch (e) {
      console.error('getCustomerCreditAccount', e);
      return null;
    }
  }

  private async getOrderCreditOutstanding(creditAccountId: string, orderId: string): Promise<number> {
    const accId = String(creditAccountId || '').trim();
    const oid = String(orderId || '').trim();
    if (!this.storeId || !accId || !oid) return 0;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/creditTransactions`);
      const snap = await getDocs(query(ref, where('creditAccountId', '==', accId), limit(500)));
      return this.money(
        snap.docs.reduce((sum, d) => {
          const row: any = d.data() || {};
          return String(row?.orderId || '').trim() === oid ? sum + Number(row?.amount || 0) : sum;
        }, 0)
      );
    } catch (e) {
      console.error('getOrderCreditOutstanding', e);
      return 0;
    }
  }

  private async ensureCreditLimitForInvoice(params: {
    orderIdForCheck: string;
    invoiceTotal: number;
    paidAmount: number;
  }): Promise<{
    ok: boolean;
    reason?: string;
    account?: any;
    deltaToApply?: number;
    availableCredit?: number;
    requiredCredit?: number;
  }> {
    const account = await this.getCustomerCreditAccount();
    if (!account) return { ok: true, deltaToApply: 0, availableCredit: 0, requiredCredit: 0 };
    const status = String(account?.status || 'active').toLowerCase();
    if (status === 'on_hold' || status === 'blocked') {
      return { ok: false, reason: 'Customer credit account is on hold/blocked.', availableCredit: 0, requiredCredit: 0 };
    }
    const limitInr = Math.max(0, Number(account?.limitInr || 0));
    const outstanding = Math.max(0, Number(account?.outstandingAmount || 0));
    const available = this.money(Math.max(0, limitInr - outstanding));
    const desiredOrderOutstanding = this.money(Math.max(0, Number(params.invoiceTotal || 0) - Number(params.paidAmount || 0)));
    const existingOrderOutstanding = Math.max(
      0,
      await this.getOrderCreditOutstanding(String(account?.id || ''), String(params.orderIdForCheck || ''))
    );
    const extraRequired = this.money(Math.max(0, desiredOrderOutstanding - existingOrderOutstanding));
    if (extraRequired - available > 0.01) {
      const maxInvoice = this.money(Number(params.paidAmount || 0) + available + existingOrderOutstanding);
      return {
        ok: false,
        reason: `Credit limit breach. Max allowed invoice right now: ₹${maxInvoice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        availableCredit: available,
        requiredCredit: extraRequired,
      };
    }
    return {
      ok: true,
      account,
      deltaToApply: this.money(desiredOrderOutstanding - existingOrderOutstanding),
      availableCredit: available,
      requiredCredit: extraRequired,
    };
  }

  private draftPaidAmountSynced(): number {
    const draftPayments = Array.isArray(this.draft?.payments) ? this.draft.payments : [];
    const paidFromPayments = draftPayments.reduce((s: number, p: any) => s + Math.max(0, Number(p?.amount || 0)), 0);
    return Math.max(0, this.money(Math.max(Number(this.draft?.paidAmount || 0), paidFromPayments)));
  }

  private draftItemLookupMap(): Map<string, any> {
    const map = new Map<string, any>();
    const draftItems = Array.isArray(this.draft?.items) ? this.draft.items : [];
    for (const it of draftItems) {
      for (const k of this.draftItemFallbackKeys(it)) {
        if (!map.has(k)) map.set(k, it);
      }
    }
    return map;
  }

  private estimateChallanTotal(c: any, itemByKey: Map<string, any>): number {
    const lines = Array.isArray(c?.lines) ? c.lines : [];
    let total = 0;
    for (const l of lines) {
      const q = Math.max(0, Number(l?.dispatchQty || 0));
      if (q <= 0) continue;
      let src: any = null;
      for (const k of this.challanLineFallbackKeys(l)) {
        const found = itemByKey.get(k);
        if (found) {
          src = found;
          break;
        }
      }
      const unitPrice = Math.max(0, Number(src?.unitPrice || 0));
      total += unitPrice * q;
    }
    return this.money(total);
  }

  private async previewInvoiceTotalAndOrderId(): Promise<{ invoiceTotal: number; orderIdForCheck: string }> {
    const convertedOrderId = String(this.draft?.convertedOrderId || '').trim();
    const itemByKey = this.draftItemLookupMap();
    if (!convertedOrderId) {
      const invoiceTotal = this.money(
        (Array.isArray(this.challanHistory) ? this.challanHistory : []).reduce(
          (s: number, c: any) => s + this.estimateChallanTotal(c, itemByKey),
          0
        )
      );
      return { invoiceTotal, orderIdForCheck: `draft:${this.draftId}` };
    }
    let existingDispatchTotal = 0;
    const existingIds = new Set<string>();
    try {
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`);
      const snap = await getDoc(orderRef);
      if (snap.exists()) {
        const orderData: any = snap.data() || {};
        const existingDispatches = Array.isArray(orderData?.dispatches) ? orderData.dispatches : [];
        existingDispatchTotal = this.money(
          existingDispatches.reduce((s: number, x: any) => s + Math.max(0, Number(x?.total || 0)), 0)
        );
        for (const d of existingDispatches) {
          const id = String(d?.sourceChallanId || '').trim();
          if (id) existingIds.add(id);
        }
      }
    } catch (e) {
      console.error('previewInvoiceTotalAndOrderId', e);
    }
    const pendingTotal = this.money(
      (Array.isArray(this.challanHistory) ? this.challanHistory : [])
        .filter((c: any) => !existingIds.has(String(c?.id || '').trim()))
        .reduce((s: number, c: any) => s + this.estimateChallanTotal(c, itemByKey), 0)
    );
    return {
      invoiceTotal: this.money(existingDispatchTotal + pendingTotal),
      orderIdForCheck: convertedOrderId,
    };
  }

  private async refreshCreditPreview(): Promise<void> {
    if (!this.storeId || !this.draft) return;
    this.creditPreview = {
      ...this.creditPreview,
      loading: true,
      message: '',
    };
    try {
      const paidAmount = this.draftPaidAmountSynced();
      const { invoiceTotal, orderIdForCheck } = await this.previewInvoiceTotalAndOrderId();
      const gate = await this.ensureCreditLimitForInvoice({
        orderIdForCheck,
        invoiceTotal,
        paidAmount,
      });
      this.creditPreview = {
        loading: false,
        hasAccount: !!gate.account,
        availableCredit: this.money(gate.availableCredit || 0),
        requiredCredit: this.money(gate.requiredCredit || 0),
        invoiceTotal: this.money(invoiceTotal),
        paidAmount: this.money(paidAmount),
        allowed: !!gate.ok,
        message: gate.ok ? 'Allowed' : (gate.reason || 'Will breach'),
      };
    } catch (e) {
      console.error('refreshCreditPreview', e);
      this.creditPreview = {
        ...this.creditPreview,
        loading: false,
        allowed: false,
        message: 'Credit preview unavailable',
      };
    }
  }

  private async applyCreditUtilizationDelta(
    account: any,
    orderId: string,
    deltaAmount: number,
    invoiceTotal: number,
    paidAmount: number
  ): Promise<void> {
    const accId = String(account?.id || '').trim();
    const oid = String(orderId || '').trim();
    const delta = this.money(deltaAmount);
    if (!this.storeId || !accId || !oid || Math.abs(delta) <= 0.009) return;
    const ref = collection(this.firestore, `stores/${this.storeId}/creditTransactions`);
    const nowRef = `TI-${oid}-${Date.now()}`;
    await addDoc(ref, {
      creditAccountId: accId,
      customerId: String(this.draft?.customerId || '').trim(),
      type: delta > 0 ? 'credit_sale' : 'payment',
      reference: nowRef,
      amount: delta > 0 ? delta : -Math.abs(delta),
      orderId: oid,
      status: delta > 0 ? 'pending' : 'settled',
      note: `Auto sync from Tax Invoice conversion. Invoice: ${this.fmt(invoiceTotal)}, Paid: ${this.fmt(paidAmount)}`,
      createdAt: Timestamp.now(),
    } as any);
    const currentOutstanding = Math.max(0, Number(account?.outstandingAmount || 0));
    const nextOutstanding = this.money(Math.max(0, currentOutstanding + (delta > 0 ? delta : -Math.abs(delta))));
    await updateDoc(doc(this.firestore, `stores/${this.storeId}/creditAccounts/${accId}`), {
      outstandingAmount: nextOutstanding,
      updatedAt: Timestamp.now(),
    } as any);
  }

  private async syncCreditUsageForConvertedOrderCurrentState(): Promise<void> {
    const orderId = String(this.draft?.convertedOrderId || '').trim();
    if (!this.storeId || !orderId) return;
    try {
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${orderId}`);
      const snap = await getDoc(orderRef);
      if (!snap.exists()) return;
      const data: any = snap.data() || {};
      const dispatches = Array.isArray(data?.dispatches) ? data.dispatches : [];
      const invoiceTotal = this.money(
        dispatches.reduce((s: number, x: any) => s + Math.max(0, Number(x?.total || 0)), 0)
      );
      const payments = Array.isArray(data?.payments) ? data.payments : [];
      const paidFromRows = this.money(
        payments.reduce((s: number, x: any) => s + Math.max(0, Number(x?.amount || 0)), 0)
      );
      const paidAmount = this.money(Math.max(Number(data?.paidAmount || 0), paidFromRows));
      const account = await this.getCustomerCreditAccount();
      if (!account) return;
      const existingOrderOutstanding = await this.getOrderCreditOutstanding(String(account?.id || ''), orderId);
      const desiredOrderOutstanding = this.money(Math.max(0, invoiceTotal - paidAmount));
      const delta = this.money(desiredOrderOutstanding - existingOrderOutstanding);
      if (Math.abs(delta) <= 0.009) return;
      await this.applyCreditUtilizationDelta(account, orderId, delta, invoiceTotal, paidAmount);
    } catch (e) {
      console.error('syncCreditUsageForConvertedOrderCurrentState', e);
    }
  }

  /** Keep agent ledger earned commission in sync with converted order values. */
  private async syncAgentCommissionEarnedPosting(
    oldAgentIdRaw: any,
    oldPostedRaw: any,
    newAgentIdRaw: any,
    newPostedRaw: any
  ): Promise<void> {
    const oldAgentId = String(oldAgentIdRaw || '').trim();
    const newAgentId = String(newAgentIdRaw || '').trim();
    const oldPosted = Math.max(0, this.money(oldPostedRaw || 0));
    const newPosted = Math.max(0, this.money(newPostedRaw || 0));
    try {
      if (oldAgentId && oldAgentId === newAgentId) {
        const delta = this.money(newPosted - oldPosted);
        if (Math.abs(delta) > 0.009) {
          await updateDoc(doc(this.firestore, `stores/${this.storeId}/agents/${newAgentId}`), {
            totalCommissionEarned: increment(delta),
            updatedAt: Timestamp.now(),
          } as any);
        }
        return;
      }
      if (oldAgentId && oldPosted > 0) {
        await updateDoc(doc(this.firestore, `stores/${this.storeId}/agents/${oldAgentId}`), {
          totalCommissionEarned: increment(-oldPosted),
          updatedAt: Timestamp.now(),
        } as any);
      }
      if (newAgentId && newPosted > 0) {
        await updateDoc(doc(this.firestore, `stores/${this.storeId}/agents/${newAgentId}`), {
          totalCommissionEarned: increment(newPosted),
          updatedAt: Timestamp.now(),
        } as any);
      }
    } catch (e) {
      console.warn('syncAgentCommissionEarnedPosting failed', e);
    }
  }

  /**
   * After draft->tax conversion, show the real order id here so both screens match.
   * Before conversion, keep showing draft order number.
   */
  get draftOrderDisplayId(): string {
    return String(
      this.draft?.convertedOrderId ||
      this.draft?.orderNumber ||
      this.draft?.id ||
      this.draftId ||
      '—'
    );
  }

  get draftOriginalOrderNumber(): string {
    return String(this.draft?.orderNumber || '').trim();
  }

  rowStatus(p: any): string {
    return String(p?.status || 'approved').toLowerCase();
  }

  rowProcessedAt(p: any): any {
    return p?.approvedAt || p?.rejectedAt || p?.processedAt || null;
  }

  itemPhoto(it: any): string {
    return String(it?.photo || it?.image || (Array.isArray(it?.photos) ? it.photos[0] : '') || '').trim();
  }

  itemSize(it: any): string {
    const selected = String(it?.selectedSize || '').trim();
    if (selected) return selected;
    const sizes = Array.isArray(it?.selectedSizes)
      ? it.selectedSizes.map((s: any) => String(s || '').trim()).filter(Boolean)
      : [];
    return sizes.length ? sizes.join(', ') : '—';
  }

  itemColor(it: any): string {
    const direct = String(it?.color || it?.colorName || it?.selectedColor || '').trim();
    if (direct) return direct;
    const label = String(it?.selectedSize || '').trim();
    if (label.includes('·')) {
      const first = label.split('·')[0]?.trim();
      if (first && !/^set\b/i.test(first)) return first;
    }
    const pid = String(it?.productId || it?.id || '').trim();
    if (pid && this.productColorById[pid]) return this.productColorById[pid];
    return '—';
  }

  private normalizeKeyPart(v: any): string {
    return String(v || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '');
  }

  private resolveColorForChallanLine(line: any): string {
    const direct = String(line?.color || '').trim();
    if (direct) return direct;
    const items = Array.isArray(this.draft?.items) ? this.draft.items : [];
    const lPid = this.normalizeKeyPart(line?.productId || line?.id || '');
    const lSku = this.normalizeKeyPart(line?.sku || '');
    const lSize = this.normalizeKeyPart(line?.size || '');

    let best: any = null;
    for (const it of items) {
      const iPid = this.normalizeKeyPart(it?.productId || it?.id || '');
      const iSku = this.normalizeKeyPart(it?.sku || '');
      const iSize = this.normalizeKeyPart(this.itemSize(it));
      if (lPid && iPid && lPid === iPid) {
        best = it;
        if (!lSize || !iSize || lSize === iSize) break;
      } else if (lSku && iSku && lSku === iSku) {
        best = it;
        if (!lSize || !iSize || lSize === iSize) break;
      }
    }
    if (!best && lSku) {
      best = items.find((it: any) => this.normalizeKeyPart(it?.sku || '') === lSku) || null;
    }
    if (best) {
      const fromBest = String(this.itemColor(best) || '').trim();
      if (fromBest && fromBest !== '—') return fromBest;
      const pid = String(best?.productId || best?.id || '').trim();
      const fromMap = pid ? String(this.productColorById[pid] || '').trim() : '';
      if (fromMap) return fromMap;
    }
    return '';
  }

  private async loadProductColorFallbackMap(): Promise<void> {
    this.productColorById = {};
    const items = Array.isArray(this.draft?.items) ? this.draft.items : [];
    const rawIds: string[] = items.map((it: any) => String(it?.productId || it?.id || '').trim());
    const ids: string[] = Array.from(new Set(rawIds.filter((x: string) => x.length > 0)));
    if (!ids.length) return;
    await Promise.all(
      ids.map(async (pid: string) => {
        try {
          const ps = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${pid}`));
          if (!ps.exists()) return;
          const color = String((ps.data() as any)?.color || '').trim();
          if (color) this.productColorById[pid] = color;
        } catch {
          // no-op
        }
      })
    );
  }

  private rawItemColor(it: any): string {
    const direct = String(it?.color || it?.colorName || it?.selectedColor || '').trim();
    if (direct) return direct;
    const label = String(it?.selectedSize || '').trim();
    if (label.includes('·')) {
      const first = label.split('·')[0]?.trim();
      if (first && !/^set\b/i.test(first)) return first;
    }
    return '';
  }

  get totalOrderedQty(): number {
    const items = Array.isArray(this.draft?.items) ? this.draft.items : [];
    return items.reduce((s: number, it: any) => s + Math.max(0, Number(it?.quantity || 0)), 0);
  }

  get totalDispatchedQtyFromChallans(): number {
    const list = Array.isArray(this.challanHistory) ? this.challanHistory : [];
    return list.reduce((sum: number, c: any) => {
      const direct = Number(c?.totalScannedQty || 0);
      if (direct > 0) return sum + direct;
      const lines = Array.isArray(c?.lines) ? c.lines : [];
      return (
        sum +
        lines.reduce((s: number, l: any) => s + Math.max(0, Number(l?.dispatchQty || 0)), 0)
      );
    }, 0);
  }

  get hasAnyDispatchedQty(): boolean {
    return this.totalDispatchedQtyFromChallans > 0;
  }

  onPaymentProofSelected(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    this.paymentProofFile = f && f.size > 0 ? f : null;
  }

  async recordPaymentRequest(): Promise<void> {
    if (!this.storeId || !this.draftId || !this.draft) return;
    const amount = Math.round(Number(this.paymentForm.amount || 0) * 100) / 100;
    if (amount <= 0) return;
    const balance = Number(this.draft?.balance || 0);
    if (balance > 0.01 && amount - balance > 0.01) {
      alert('Amount cannot be greater than current balance.');
      return;
    }
    if (!this.paymentProofFile) {
      alert('Please upload payment screenshot/proof.');
      return;
    }

    this.submittingPayment = true;
    try {
      const uid = String((await this.authService.getCurrentUserId()) || '');
      const role = String((await this.authService.getCurrentUserRole()) || '');
      const reqId = `pp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const proofUrl = await this.uploadPaymentProof(reqId, this.paymentProofFile);

      const pending = Array.isArray(this.draft.pendingPayments) ? [...this.draft.pendingPayments] : [];
      pending.push({
        id: reqId,
        amount,
        mode: String(this.paymentForm.mode || 'upi'),
        transactionId: String(this.paymentForm.transactionId || '').trim(),
        note: String(this.paymentForm.note || '').trim(),
        status: 'pending',
        createdAt: Timestamp.now(),
        screenshotUrl: proofUrl,
        requestedByUserId: uid,
        requestedByRole: role,
      });

      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      await updateDoc(draftRef, {
        pendingPayments: pending,
        updatedAt: Timestamp.now(),
      } as any);

      // If already converted to order, mirror pending request there too.
      const convertedOrderId = String(this.draft?.convertedOrderId || '').trim();
      if (convertedOrderId) {
        const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`);
        const orderSnap = await getDoc(orderRef);
        if (orderSnap.exists()) {
          const orderData: any = orderSnap.data() || {};
          const existingPending = Array.isArray(orderData.pendingPayments) ? orderData.pendingPayments : [];
          const mergedPending = [
            ...existingPending.filter((x: any) => String(x?.id || '').trim() !== reqId),
            ...pending.filter((x: any) => String(x?.id || '').trim() === reqId),
          ];
          await updateDoc(orderRef, {
            sourceDraftId: this.draftId,
            convertedFromDraft: true,
            pendingPayments: mergedPending,
            timeline: [
              ...(Array.isArray(orderData.timeline) ? orderData.timeline : []),
              {
                type: 'payment-request',
                message: `Payment requested from draft: ₹${amount} via ${String(this.paymentForm.mode || 'upi')}`,
                createdAt: Timestamp.now(),
              },
            ],
            updatedAt: Timestamp.now(),
          } as any);
        }
      }

      this.paymentForm = { amount: 0, mode: 'upi', transactionId: '', note: '' };
      this.paymentProofFile = null;
      await this.loadDraft();
    } catch (e) {
      console.error(e);
      alert('Failed to submit payment request.');
    } finally {
      this.submittingPayment = false;
    }
  }

  private async uploadPaymentProof(requestId: string, file: File): Promise<string> {
    const safeName = (file.name || 'proof.png').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `stores/${this.storeId}/draftOrders/${this.draftId}/paymentProofs/${requestId}_${safeName}`;
    const sref = ref(this.storage, path);
    await uploadBytes(sref, file);
    return await getDownloadURL(sref);
  }

  combinedPaymentRows(): any[] {
    const pending = Array.isArray(this.draft?.pendingPayments) ? this.draft.pendingPayments : [];
    const approved = Array.isArray(this.draft?.payments) ? this.draft.payments : [];
    const normalizeMode = (v: any) => String(v || '').trim().toLowerCase();
    const keyOf = (p: any): string => {
      const id = String(p?.id || '').trim();
      if (id) return `id:${id}`;
      const approvedFrom = String(p?.approvedFromPendingId || '').trim();
      if (approvedFrom) return `approved-from:${approvedFrom}`;
      const amount = Math.round(Number(p?.amount || 0) * 100) / 100;
      const mode = normalizeMode(p?.mode);
      const txn = String(p?.transactionId || '').trim().toLowerCase();
      const created = this.toMillis(p?.createdAt);
      return `f:${amount}|${mode}|${txn}|${created}`;
    };

    const approvedFromPending = new Set(
      approved
        .map((p: any) => String(p?.approvedFromPendingId || '').trim())
        .filter(Boolean)
    );

    // Keep one row per payment request. If pending row is already represented in approved payments, skip pending copy.
    const byKey = new Map<string, any>();
    for (const p of pending) {
      const pid = String(p?.id || '').trim();
      if (pid && approvedFromPending.has(pid)) continue;
      const row = { ...p, _kind: 'pending' };
      byKey.set(keyOf(row), row);
    }
    for (const p of approved) {
      const row = { ...p, status: p?.status || 'approved', _kind: 'approved' };
      byKey.set(keyOf(row), row);
    }

    const rows = Array.from(byKey.values());
    rows.sort((a: any, b: any) => this.toMillis(b?.createdAt) - this.toMillis(a?.createdAt));
    return rows;
  }

  private toMillis(v: any): number {
    if (!v) return 0;
    if (typeof v?.toDate === 'function') {
      try {
        return v.toDate().getTime();
      } catch {
        return 0;
      }
    }
    if (typeof v?.seconds === 'number') return v.seconds * 1000;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }

  private async loadChallanHistory(): Promise<void> {
    this.challanHistory = [];
    if (!this.storeId || !this.draftId) return;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}/challans`);
      const snap = await getDocs(ref);
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      list.sort((a, b) => this.toMillis(b?.createdAt) - this.toMillis(a?.createdAt));
      this.challanHistory = list;
    } catch (e) {
      console.error('loadChallanHistory', e);
      this.challanHistory = [];
    }
  }

  private async loadDispatchedChallanIds(): Promise<void> {
    this.dispatchedChallanIds = new Set<string>();
    const convertedOrderId = String(this.draft?.convertedOrderId || '').trim();
    if (!this.storeId || !convertedOrderId) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data: any = snap.data() || {};
      const dispatches = Array.isArray(data?.dispatches) ? data.dispatches : [];
      for (const d of dispatches) {
        const id = String(d?.sourceChallanId || '').trim();
        if (id) this.dispatchedChallanIds.add(id);
      }
    } catch (e) {
      console.error('loadDispatchedChallanIds', e);
    }
  }

  canEditChallan(challan: any): boolean {
    const id = String(challan?.id || '').trim();
    if (!id) return false;
    return !this.dispatchedChallanIds.has(id);
  }

  async downloadChallanSlip(challanId: string): Promise<void> {
    if (!this.storeId || !this.draftId || !challanId) return;
    try {
      const ref = doc(
        this.firestore,
        `stores/${this.storeId}/draftOrders/${this.draftId}/challans/${challanId}`
      );
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const c: any = { id: snap.id, ...snap.data() };
      if (Array.isArray(c.lines)) {
        c.lines = c.lines.map((l: any) => ({
          ...l,
          color:
            String(l?.color || '').trim() ||
            this.resolveColorForChallanLine(l) ||
            '—'
        }));
      }
      const html = this.challanInvoice.buildPackingSlipHtml(
        c,
        this.buildChallanPrintContext(c, this.formatDate(c?.createdAt))
      );
      this.challanInvoice.printPackingSlip(html);
    } catch (e) {
      console.error('downloadChallanSlip', e);
    }
  }

  async downloadPacketStickers(challanId: string): Promise<void> {
    if (!this.storeId || !this.draftId || !challanId) return;
    try {
      const ref = doc(
        this.firestore,
        `stores/${this.storeId}/draftOrders/${this.draftId}/challans/${challanId}`
      );
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const c: any = { id: snap.id, ...snap.data() };
      const challanNo = String(c?.challanNumber || '').trim();
      const challanNoOnly = challanNo.replace(/^GT\//i, '').trim() || challanNo || String(c?.id || '').trim();
      const parcelCount = Math.max(1, Number(c?.parcelCount || 1));
      const caseNo = `${challanNoOnly || '-'}*${parcelCount}`;
      const ctx = this.buildChallanPrintContext(c, this.formatDate(c?.createdAt));
      const html = this.challanInvoice.buildPacketStickerHtml({
        challanNumber: challanNo || String(c?.id || ''),
        caseNo,
        date: c?.createdAt || Timestamp.now(),
        ctx,
        copies: parcelCount,
      });
      this.challanInvoice.printPacketSticker(html);
    } catch (e) {
      console.error('downloadPacketStickers', e);
    }
  }

  private buildChallanPrintContext(c: any, challanDateText: string) {
    return this.challanInvoice.buildPackingSlipContextFromDraft({
      draft: this.draft,
      challan: c,
      draftId: this.draftId,
      challanDateText,
      crmCustomer: this.challanCustomer,
    });
  }

  private norm(v: any): string {
    return String(v || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '');
  }

  private draftItemKey(it: any): string {
    const productId = this.norm(String(it?.productId || it?.id || ''));
    const sku = this.norm(String(it?.sku || ''));
    const color = this.norm(this.itemColor(it));
    const size = this.norm(this.itemSize(it));
    return `${productId}|${sku}|${color}|${size}`;
  }

  private draftItemFallbackKeys(it: any): string[] {
    const productId = this.norm(String(it?.productId || it?.id || ''));
    const sku = this.norm(String(it?.sku || ''));
    const color = this.norm(this.rawItemColor(it));
    const size = this.norm(this.itemSize(it));
    return [
      `${productId}|${sku}|${color}|${size}`,
      `${productId}|${sku}|${color}|`,
      `${productId}|${sku}||`,
      `|${sku}|${color}|${size}`,
      `|${sku}|${color}|`,
      `|${sku}||`,
    ];
  }

  private challanLineKey(l: any): string {
    const productId = this.norm(String(l?.productId || l?.id || ''));
    const sku = this.norm(String(l?.sku || ''));
    const color = this.norm(String(l?.color || ''));
    const size = this.norm(String(l?.size || ''));
    return `${productId}|${sku}|${color}|${size}`;
  }

  private challanLineFallbackKeys(l: any): string[] {
    const productId = this.norm(String(l?.productId || l?.id || ''));
    const sku = this.norm(String(l?.sku || ''));
    const color = this.norm(String(l?.color || ''));
    const size = this.norm(String(l?.size || ''));
    return [
      `${productId}|${sku}|${color}|${size}`,
      `${productId}|${sku}|${color}|`,
      `${productId}|${sku}||`,
      `|${sku}|${color}|${size}`,
      `|${sku}|${color}|`,
      `|${sku}||`,
    ];
  }

  private dispatchChallanId(d: any): string {
    return String(d?.sourceChallanId || d?.sourceChallanNumber || d?.invoiceNumber || d?.dispatchId || '')
      .trim()
      .toLowerCase();
  }

  private resolveTransportName(): string {
    return String(this.draft?.transporterName || this.challanCustomer?.transporterName || '').trim();
  }

  private resolveTransportGstin(): string {
    const direct = String(
      this.draft?.transporterGstNo ||
      this.draft?.transportGstin ||
      this.challanCustomer?.transporterGstin ||
      ''
    ).trim();
    if (direct) return direct;
    const hasTransport = !!String(this.challanCustomer?.transporterName || this.challanCustomer?.transportMasterId || '').trim();
    if (hasTransport) {
      return String(this.challanCustomer?.gstNumber || '').trim();
    }
    return '';
  }

  private resolveAgentName(): string {
    return String(
      this.draft?.agentName ||
      this.challanCustomer?.agentName ||
      this.challanCustomer?.agencyName ||
      ''
    ).trim();
  }

  private resolveAgentPhone(): string {
    return String(
      this.draft?.agentPhone ||
      this.challanCustomer?.agentPhone ||
      ''
    ).trim();
  }

  private toMillisSafe(v: any): number {
    if (!v) return 0;
    if (typeof v?.toDate === 'function') {
      try {
        return v.toDate().getTime();
      } catch {
        return 0;
      }
    }
    if (typeof v?.seconds === 'number') return v.seconds * 1000;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }

  private printPacketStickersForDispatches(dispatches: any[]): void {
    const list = Array.isArray(dispatches) ? dispatches : [];
    for (const d of list) {
      const srcChallanId = String(d?.sourceChallanId || '').trim();
      const srcChallanNo = String(d?.sourceChallanNumber || d?.invoiceNumber || '').trim();
      const historyHit =
        this.challanHistory.find((c: any) => String(c?.id || '').trim() === srcChallanId) ||
        this.challanHistory.find((c: any) => String(c?.challanNumber || '').trim() === srcChallanNo);
      const challanNoOnly = String(srcChallanNo || '').replace(/^GT\//i, '').trim() || String(srcChallanId || '').trim();
      const parcelCount = Math.max(1, Number(historyHit?.parcelCount || d?.parcelCount || 1));
      const challanLike = {
        challanNumber: srcChallanNo || srcChallanId || '—',
        createdAt: d?.dispatchedAt || Timestamp.now(),
      };
      const ctx = this.buildChallanPrintContext(
        challanLike,
        this.formatDate(challanLike.createdAt)
      );
      const caseNo = `${challanNoOnly || '-'}*${parcelCount}`;
      const html = this.challanInvoice.buildPacketStickerHtml({
        challanNumber: String(challanLike.challanNumber || ''),
        caseNo,
        date: challanLike.createdAt,
        ctx,
      });
      this.challanInvoice.printPacketSticker(html);
    }
  }

  async convertToTaxInvoice(): Promise<void> {
    if (!this.storeId || !this.draftId || !this.draft || this.convertingToTaxInvoice) return;
    if (!this.canConvertTaxInvoice) {
      alert('Only accounts or admin can create Tax Invoice from draft.');
      return;
    }
    if (!this.hasAnyDispatchedQty) {
      alert('Please create sales challan and dispatch quantity first.');
      return;
    }

    this.convertingToTaxInvoice = true;
    try {
      const draftItems = Array.isArray(this.draft.items) ? this.draft.items : [];
      const challans = [...(Array.isArray(this.challanHistory) ? this.challanHistory : [])].sort(
        (a, b) => this.toMillisSafe(a?.createdAt) - this.toMillisSafe(b?.createdAt)
      );

      const itemByKey = new Map<string, any>();
      for (const it of draftItems) {
        for (const k of this.draftItemFallbackKeys(it)) {
          if (!itemByKey.has(k)) itemByKey.set(k, it);
        }
      }

      const dispatchedByKey = new Map<string, number>();
      const challanDispatches: any[] = [];
      const orderGross = draftItems.reduce((s: number, it: any) => s + Math.max(0, Number(it?.total || 0)), 0);
      const draftDiscount = Math.max(0, Number(this.draft?.discount || 0));
      const draftShipping = Math.max(0, Number(this.draft?.shipping || 0));
      const draftTaxObj = this.draft?.tax && typeof this.draft.tax === 'object' ? this.draft.tax : {};
      const draftTaxTotal = Math.max(
        0,
        Number((draftTaxObj as any)?.total ?? this.draft?.tax ?? 0)
      );
      const draftCgst = Math.max(0, Number((draftTaxObj as any)?.cgst || 0));
      const draftSgst = Math.max(0, Number((draftTaxObj as any)?.sgst || 0));
      const draftIgst = Math.max(0, Number((draftTaxObj as any)?.igst || 0));

      for (const c of challans) {
        const rawLines = Array.isArray(c?.lines) ? c.lines : [];
        const dispatchItems: any[] = [];
        let waveGross = 0;
        for (const l of rawLines) {
          const q = Math.max(0, Number(l?.dispatchQty || 0));
          if (q <= 0) continue;
          const key = this.challanLineKey(l);
          let src: any = null;
          for (const k of this.challanLineFallbackKeys(l)) {
            const found = itemByKey.get(k);
            if (found) {
              src = found;
              break;
            }
          }
          const unitPrice = Math.max(0, Number(src?.unitPrice || 0));
          const lineTotal = Math.round(unitPrice * q * 100) / 100;
          waveGross += lineTotal;
          const resolvedColor =
            String(l?.color || '').trim() ||
            this.rawItemColor(src) ||
            String(src?.selectedColor || '').trim() ||
            '';
          dispatchItems.push({
            productId: String(l?.productId || src?.productId || src?.id || ''),
            name: String(l?.name || src?.name || 'Item'),
            quantity: q,
            qty: q,
            unitPrice,
            price: unitPrice,
            total: lineTotal,
            sku: String(l?.sku || src?.sku || ''),
            color: resolvedColor,
            size: String(l?.size || src?.selectedSize || ''),
            hsn: String(src?.hsn || '621142'),
            pieceCount: Number(src?.pieceCount || 1) || 1,
            isSet: !!(l?.isSet || src?.isSet),
            selectedSize: String(src?.selectedSize || l?.size || ''),
            selectedSizes: Array.isArray(l?.selectedSetSizes)
              ? l.selectedSetSizes
              : Array.isArray(src?.selectedSizes)
                ? src.selectedSizes
                : [],
            variantId: String(src?.variantId || '')
          });
          const qtyKey = src ? this.draftItemKey(src) : key;
          dispatchedByKey.set(qtyKey, Math.max(0, Number(dispatchedByKey.get(qtyKey) || 0)) + q);
        }
        if (!dispatchItems.length) continue;

        const ratio = orderGross > 0 ? waveGross / orderGross : 0;
        const waveDiscount = Math.round(draftDiscount * ratio * 100) / 100;
        const waveShipping = Math.round(draftShipping * ratio * 100) / 100;
        const waveTax = Math.round(draftTaxTotal * ratio * 100) / 100;
        const waveCgst = Math.round(draftCgst * ratio * 100) / 100;
        const waveSgst = Math.round(draftSgst * ratio * 100) / 100;
        const waveIgst = Math.round(draftIgst * ratio * 100) / 100;
        const waveTotal = Math.round((waveGross - waveDiscount + waveShipping + waveTax) * 100) / 100;
        const waveQty = dispatchItems.reduce((s, x) => s + Number(x.quantity || 0), 0);
        const dispatchDate = c?.createdAt || Timestamp.now();

        challanDispatches.push({
          dispatchId: `ch-${String(c?.id || Date.now())}`,
          invoiceNumber: String(c?.challanNumber || c?.id || ''),
          dispatchedAt: dispatchDate,
          gstReportEligible: true,
          items: dispatchItems,
          subtotal: waveGross,
          discount: waveDiscount,
          shipping: waveShipping,
          cgst: waveCgst,
          sgst: waveSgst,
          igst: waveIgst,
          tax: waveTax,
          total: waveTotal,
          dispatchQty: waveQty,
          sourceChallanId: c?.id || null,
          sourceChallanNumber: c?.challanNumber || null
        });
      }

      if (!challanDispatches.length) {
        alert('No valid dispatched lines found in challans.');
        return;
      }

      const updatedItems = draftItems.map((it: any) => {
        const key = this.draftItemKey(it);
        const ordered = Math.max(0, Number(it?.quantity || 0));
        const shipped = Math.min(ordered, Math.max(0, Number(dispatchedByKey.get(key) || 0)));
        return {
          ...it,
          quantityDispatched: shipped
        };
      });

      const remainingAfter = updatedItems.reduce((s: number, it: any) => {
        const ord = Math.max(0, Number(it?.quantity || 0));
        const shipped = Math.max(0, Number(it?.quantityDispatched || 0));
        return s + Math.max(0, ord - shipped);
      }, 0);
      const now = Timestamp.now();
      const isFull = remainingAfter === 0;
      const newStatus = isFull ? 'Dispatched' : 'Partially Dispatched';
      const dispatchedAt = challanDispatches[challanDispatches.length - 1]?.dispatchedAt || now;
      const transporterName = this.resolveTransportName();
      const transporterGstNo = this.resolveTransportGstin();
      const agentName = this.resolveAgentName();
      const agentPhone = this.resolveAgentPhone();
      const salesPersonId = String(this.draft?.salesPersonId || '').trim() || null;
      const salesPersonName = String(this.draft?.salesPersonName || '').trim();
      const salesPersonCommissionAmount = this.money(Number(this.draft?.salesPersonCommissionAmount || 0));
      const agentId = String(this.draft?.agentId || '').trim() || null;
      const agentCommissionAmount = this.money(Number(this.draft?.agentCommissionAmount || 0));

      let targetOrderId = String(this.draft?.convertedOrderId || '').trim();
      if (targetOrderId) {
        const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${targetOrderId}`);
        const orderSnap = await getDoc(orderRef);
        if (!orderSnap.exists()) {
          targetOrderId = '';
        } else {
          const orderData: any = orderSnap.data() || {};
          const oldAgentId = String(orderData?.agentId || '').trim() || null;
          const oldAgentPosted = this.money(Number(orderData?.agentCommissionEarnedPosted || 0));
          const newAgentPosted = agentId ? agentCommissionAmount : 0;
          const existingDispatches = Array.isArray(orderData.dispatches) ? orderData.dispatches : [];
          const existingIds = new Set(
            existingDispatches
              .map((d: any) => this.dispatchChallanId(d))
              .filter(Boolean)
          );
          const pendingNewDispatches = challanDispatches.filter((d: any) => !existingIds.has(this.dispatchChallanId(d)));
          if (!pendingNewDispatches.length) {
            alert('All created challans are already converted to Tax Invoice. Only new challans can be converted now.');
            this.router.navigate(['/stores', this.storeId, 'orders', 'view', targetOrderId]);
            return;
          }

          const mergedDispatches = [...existingDispatches, ...pendingNewDispatches].sort(
            (a: any, b: any) => this.toMillisSafe(a?.dispatchedAt) - this.toMillisSafe(b?.dispatchedAt)
          );
          const mergedLastAt = mergedDispatches[mergedDispatches.length - 1]?.dispatchedAt || now;
          const draftPayments = Array.isArray(this.draft?.payments) ? [...this.draft.payments] : [];
          const draftPendingPayments = Array.isArray(this.draft?.pendingPayments) ? [...this.draft.pendingPayments] : [];
          const paidFromPayments = draftPayments.reduce((s: number, p: any) => s + Math.max(0, Number(p?.amount || 0)), 0);
          const syncedPaidAmount = Math.max(0, this.money(Math.max(Number(this.draft?.paidAmount || 0), paidFromPayments)));
          const syncedTotal = this.money(Number(orderData?.total || this.draft?.total || 0));
          const syncedBalance = this.money(Math.max(0, syncedTotal - syncedPaidAmount));
          const syncedPaymentStatus = syncedBalance <= 0.01 ? 'complete' : (syncedPaidAmount > 0 ? 'partial' : 'pending');
          const mergedDispatchInvoiceTotal = this.money(
            mergedDispatches.reduce((s: number, x: any) => s + Math.max(0, Number(x?.total || 0)), 0)
          );
          const creditGate = await this.ensureCreditLimitForInvoice({
            orderIdForCheck: targetOrderId,
            invoiceTotal: mergedDispatchInvoiceTotal,
            paidAmount: syncedPaidAmount,
          });
          if (!creditGate.ok) {
            alert(creditGate.reason || 'Credit limit breached.');
            return;
          }
          const oldSnapshot = (orderData?.invoiceTotalsSnapshot && typeof orderData.invoiceTotalsSnapshot === 'object')
            ? orderData.invoiceTotalsSnapshot
            : {};
          const syncedSnapshot = {
            ...oldSnapshot,
            subtotal: Number(oldSnapshot?.subtotal ?? orderData?.subtotal ?? this.draft?.subtotal ?? 0) || 0,
            shipping: Number(oldSnapshot?.shipping ?? orderData?.shipping ?? this.draft?.shipping ?? 0) || 0,
            discount: Number(oldSnapshot?.discount ?? orderData?.discount ?? this.draft?.discount ?? 0) || 0,
            tax: oldSnapshot?.tax ?? orderData?.tax ?? this.draft?.tax ?? { cgst: 0, sgst: 0, igst: 0, total: 0 },
            total: Number(oldSnapshot?.total ?? orderData?.total ?? this.draft?.total ?? 0) || 0,
            payments: draftPayments,
          };
          const conversionTimeline = pendingNewDispatches.map((x: any) => ({
            type: 'draft-conversion',
            message: `Draft challan converted: ${String(x?.invoiceNumber || x?.dispatchId || '-').trim()}`,
            createdAt: x?.dispatchedAt || now
          }));

          await updateDoc(orderRef, {
            sourceDraftId: this.draftId,
            convertedFromDraft: true,
            convertedAt: now,
            convertedBy: 'challan-tax-invoice',
            status: newStatus,
            stockPending: !isFull,
            gstReportEligible: true,
            items: updatedItems,
            dispatches: mergedDispatches,
            payments: draftPayments,
            pendingPayments: draftPendingPayments,
            paidAmount: syncedPaidAmount,
            balance: syncedBalance,
            paymentStatus: syncedPaymentStatus,
            invoiceTotalsSnapshot: syncedSnapshot,
            lastDispatchAt: mergedLastAt,
            dispatchedAt: mergedLastAt,
            taxInvoiceIssuedAt: mergedLastAt,
            transporterName: transporterName || '',
            transporterGstNo: transporterGstNo || '',
            transportGstin: transporterGstNo || '',
            salesPersonId,
            salesPersonName: salesPersonName || '',
            salesPersonCommissionAmount: salesPersonId ? salesPersonCommissionAmount : null,
            agentId,
            agentName: agentName || '',
            agentCommissionAmount: agentId ? agentCommissionAmount : null,
            agentCommissionEarnedPosted: newAgentPosted,
            agentPhone: agentPhone || '',
            agencyName: agentName || '',
            timeline: [...(Array.isArray(orderData?.timeline) ? orderData.timeline : []), ...conversionTimeline],
            updatedAt: now,
          } as any);
          await this.syncAgentCommissionEarnedPosting(oldAgentId, oldAgentPosted, agentId, newAgentPosted);
          await this.applyCreditUtilizationDelta(
            creditGate.account,
            targetOrderId,
            Number(creditGate.deltaToApply || 0),
            mergedDispatchInvoiceTotal,
            syncedPaidAmount
          );

          const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
          await updateDoc(draftRef, {
            convertedOrderId: targetOrderId,
            convertedAt: now,
            convertedStatus: newStatus,
            updatedAt: now
          } as any);

          alert(
            isFull
              ? `Converted ${pendingNewDispatches.length} new challan(s). Status: Dispatched.`
              : `Converted ${pendingNewDispatches.length} new challan(s). Status: Partially Dispatched (remaining ${remainingAfter}).`
          );
          this.printPacketStickersForDispatches(pendingNewDispatches);
          this.router.navigate(['/stores', this.storeId, 'orders', 'view', targetOrderId]);
          return;
        }
      }

      const orderPayload: any = {
        ...this.draft,
        sourceDraftId: this.draftId,
        convertedFromDraft: true,
        convertedAt: now,
        convertedBy: 'challan-tax-invoice',
        status: newStatus,
        stockPending: !isFull,
        gstReportEligible: true,
        items: updatedItems,
        dispatches: challanDispatches,
        lastDispatchAt: dispatchedAt,
        dispatchedAt: dispatchedAt,
        taxInvoiceIssuedAt: dispatchedAt,
        transporterName: transporterName || '',
        transporterGstNo: transporterGstNo || '',
        transportGstin: transporterGstNo || '',
        salesPersonId,
        salesPersonName: salesPersonName || '',
        salesPersonCommissionAmount: salesPersonId ? salesPersonCommissionAmount : null,
        agentId,
        agentName: agentName || '',
        agentCommissionAmount: agentId ? agentCommissionAmount : null,
        agentCommissionEarnedPosted: agentId ? agentCommissionAmount : 0,
        agentPhone: agentPhone || '',
        agencyName: agentName || '',
        customer: {
          ...(this.draft?.customer || {}),
          transporterName: transporterName || '',
          transporterGstin: transporterGstNo || '',
          agencyName: agentName || '',
          agentName: agentName || '',
          agentPhone: agentPhone || ''
        },
        updatedAt: now,
      };
      // Never carry draft document id into orders payload.
      delete orderPayload.id;
      delete orderPayload.challans;
      const draftPayments = Array.isArray(this.draft?.payments) ? [...this.draft.payments] : [];
      const draftPendingPayments = Array.isArray(this.draft?.pendingPayments) ? [...this.draft.pendingPayments] : [];
      const paidFromPayments = draftPayments.reduce((s: number, p: any) => s + Math.max(0, Number(p?.amount || 0)), 0);
      const syncedPaidAmount = Math.max(0, this.money(Math.max(Number(this.draft?.paidAmount || 0), paidFromPayments)));
      const syncedTotal = this.money(Number(orderPayload?.total || this.draft?.total || 0));
      const syncedBalance = this.money(Math.max(0, syncedTotal - syncedPaidAmount));
      const syncedPaymentStatus = syncedBalance <= 0.01 ? 'complete' : (syncedPaidAmount > 0 ? 'partial' : 'pending');
      const newDispatchInvoiceTotal = this.money(
        challanDispatches.reduce((s: number, x: any) => s + Math.max(0, Number(x?.total || 0)), 0)
      );
      const creditGate = await this.ensureCreditLimitForInvoice({
        orderIdForCheck: `draft:${this.draftId}`,
        invoiceTotal: newDispatchInvoiceTotal,
        paidAmount: syncedPaidAmount,
      });
      if (!creditGate.ok) {
        alert(creditGate.reason || 'Credit limit breached.');
        return;
      }
      orderPayload.payments = draftPayments;
      orderPayload.pendingPayments = draftPendingPayments;
      orderPayload.paidAmount = syncedPaidAmount;
      orderPayload.balance = syncedBalance;
      orderPayload.paymentStatus = syncedPaymentStatus;
      orderPayload.invoiceTotalsSnapshot = {
        subtotal: Number(orderPayload?.subtotal || 0) || 0,
        shipping: Number(orderPayload?.shipping || 0) || 0,
        discount: Number(orderPayload?.discount || 0) || 0,
        tax: orderPayload?.tax ?? { cgst: 0, sgst: 0, igst: 0, total: 0 },
        total: Number(orderPayload?.total || 0) || 0,
        payments: draftPayments,
      };
      orderPayload.timeline = [
        ...(Array.isArray(this.draft?.timeline) ? this.draft.timeline : []),
        ...challanDispatches.map((x: any) => ({
          type: 'draft-conversion',
          message: `Draft challan converted: ${String(x?.invoiceNumber || x?.dispatchId || '-').trim()}`,
          createdAt: x?.dispatchedAt || now
        })),
      ];

      const newOrderRef = await addDoc(collection(this.firestore, `stores/${this.storeId}/orders`), orderPayload);

      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      await updateDoc(draftRef, {
        convertedOrderId: newOrderRef.id,
        convertedAt: now,
        convertedStatus: newStatus,
        updatedAt: now
      } as any);
      await this.syncAgentCommissionEarnedPosting(null, 0, agentId, agentId ? agentCommissionAmount : 0);
      await this.applyCreditUtilizationDelta(
        creditGate.account,
        newOrderRef.id,
        Number(creditGate.deltaToApply || 0),
        newDispatchInvoiceTotal,
        syncedPaidAmount
      );

      alert(
        isFull
          ? 'Order converted to Tax Invoice flow. Status: Dispatched.'
          : `Order converted to Tax Invoice flow. Status: Partially Dispatched (remaining ${remainingAfter}).`
      );
      this.printPacketStickersForDispatches(challanDispatches);
      this.router.navigate(['/stores', this.storeId, 'orders', 'view', newOrderRef.id]);
    } catch (e) {
      console.error('convertToTaxInvoice', e);
      alert('Failed to convert to Tax Invoice.');
    } finally {
      this.convertingToTaxInvoice = false;
    }
  }

  private esc(v: any): string {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildChallanPrintHtml(c: any): string {
    const lines = Array.isArray(c?.lines) ? c.lines : [];
    const chunks: any[][] = [];
    const rowsPerPage = 14;
    for (let i = 0; i < lines.length; i += rowsPerPage) {
      chunks.push(lines.slice(i, i + rowsPerPage));
    }
    if (chunks.length === 0) chunks.push([]);
    const totalPcs = lines.reduce((s: number, l: any) => s + Number(l?.dispatchQty || 0), 0);
    const company = this.esc(String(this.draft?.storeName || this.draft?.store?.name || 'MOHILYA COUTURE PRIVATE LIMITED'));
    const addr = this.esc(String(this.draft?.storeAddress || this.draft?.store?.address || ''));
    const gst = this.esc(String(this.draft?.storeGstin || this.draft?.gstin || ''));
    const contact = this.esc(String(this.draft?.storePhone || this.draft?.phone || ''));
    const customer = this.esc(c?.customerName || `${this.draft?.firstName || ''} ${this.draft?.lastName || ''}`.trim());
    const orderNo = this.esc(c?.orderNumber || this.draft?.orderNumber || this.draftId);
    const challanNo = this.esc(c?.challanNumber || '');
    const challanDate = this.esc(this.formatDate(c?.createdAt));

    const pages = chunks
      .map((chunk, pageIdx) => {
        const bodyRows = chunk
          .map((l: any, i: number) => {
            const sr = pageIdx * rowsPerPage + i + 1;
            return `<tr>
              <td>${sr}</td>
              <td>${this.esc(l?.name || '-')}</td>
              <td>${this.esc(l?.color || '-')}</td>
              <td>${this.esc(l?.sku || '-')}</td>
              <td>${this.esc(l?.size || '-')}</td>
              <td class="num">${Number(l?.dispatchQty || 0)}</td>
            </tr>`;
          })
          .join('');
        const totalRow =
          pageIdx === chunks.length - 1
            ? `<tr class="total-row"><td colspan="5">TOTAL PCS</td><td class="num">${totalPcs}</td></tr>`
            : '';
        return `<section class="page">
          <div class="head">
            <div>
              <h1>${company}</h1>
              <div class="sub">${addr}</div>
            </div>
            <div class="right">
              <div><b>GSTIN:</b> ${gst || '-'}</div>
              <div><b>Contact:</b> ${contact || '-'}</div>
            </div>
          </div>
          <div class="title">PACKING SLIP</div>
          <div class="meta">
            <div><b>Name:</b> ${customer || '-'}</div>
            <div><b>Packing Slip No:</b> ${challanNo}</div>
            <div><b>Order No:</b> ${orderNo}</div>
            <div><b>Date:</b> ${challanDate}</div>
          </div>
          <table>
            <thead>
              <tr><th>SR.</th><th>DESCRIPTION OF GOODS</th><th>COLOR</th><th>SKU</th><th>SIZE</th><th>TOTAL PCS</th></tr>
            </thead>
            <tbody>${bodyRows}${totalRow}</tbody>
          </table>
          <div class="foot">
            <span>Receiver's Signature</span>
            <span>For, ${company}</span>
          </div>
        </section>`;
      })
      .join('');

    return `<!doctype html><html><head><meta charset="utf-8"><title>${challanNo || 'Sales Challan'}</title>
      <style>
        @page { size: A4; margin: 10mm; }
        body { font-family: Arial, sans-serif; margin:0; }
        .page { page-break-after: always; border:1px solid #444; padding:8px; margin:0 0 8px 0; }
        .page:last-child { page-break-after: auto; }
        .head { display:flex; justify-content:space-between; gap:16px; border-bottom:1px solid #444; padding-bottom:6px; }
        h1 { margin:0; font-size:22px; letter-spacing:.4px; }
        .sub { font-size:12px; margin-top:2px; white-space:pre-line; }
        .right { font-size:12px; text-align:right; }
        .title { text-align:center; font-weight:700; margin:6px 0; font-size:16px; border-bottom:1px solid #444; padding-bottom:4px; }
        .meta { display:grid; grid-template-columns:1fr 1fr; gap:4px 14px; font-size:12px; margin:6px 0 8px; }
        table { width:100%; border-collapse: collapse; font-size:12px; }
        th, td { border:1px solid #444; padding:4px 5px; }
        th { background:#f3f4f6; text-align:center; }
        .num { text-align:right; }
        .total-row td { font-weight:700; background:#fafafa; }
        .foot { margin-top:18px; display:flex; justify-content:space-between; font-size:12px; font-weight:600; }
      </style></head><body>${pages}</body></html>`;
  }

  openEdit(): void {
    this.router.navigate(['/stores', this.storeId, 'pos'], {
      queryParams: { draftId: this.draftId, mode: 'edit' },
    });
  }

  openCreateChallan(): void {
    this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', this.draftId, 'create-challan']);
  }

  openEditChallan(challanId: string): void {
    if (!this.storeId || !this.draftId || !challanId) return;
    this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', this.draftId, 'create-challan'], {
      queryParams: { editChallanId: challanId },
    });
  }
}

