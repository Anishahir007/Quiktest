import { Injectable } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
  runTransaction,
} from '@angular/fire/firestore';

export interface CreditAccount {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  limitInr: number;
  paymentTerms: string;
  reviewCycleDays: number;
  internalNotes?: string;
  status: 'active' | 'on_hold' | 'blocked';
  outstandingAmount: number;
  createdAt: Date | any;
  updatedAt: Date | any;
  customerIdDisplay?: string; // e.g. VC-8842
  /** Agent (store user) who allocated this credit – mandatory on create */
  agentId?: string;
  agentName?: string;
}

export interface CreditTransaction {
  id?: string;
  creditAccountId: string;
  customerId: string;
  type: 'credit_sale' | 'payment' | 'adjustment' | 'credit_note';
  reference: string;
  amount: number; // positive = adds to outstanding, negative = reduces
  orderId?: string;
  dueDate?: string;
  status: 'pending' | 'overdue' | 'settled' | 'unpaid';
  createdAt: Date | any;
  note?: string;
}

export interface CreditAllocationRequest {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerIdDisplay?: string;
  limitInr: number;
  paymentTerms: string;
  reviewCycleDays: number;
  internalNotes?: string;
  agentId: string;
  agentName: string;
  status: 'pending' | 'processing' | 'approved' | 'rejected' | 'failed';
  requestedById?: string;
  requestedByRole?: string;
  requestedAt: Date | any;
  approvedById?: string;
  approvedByRole?: string;
  approvedAt?: Date | any;
  rejectionReason?: string;
  accountId?: string;
  failureReason?: string;
}

const PAYMENT_TERMS_OPTIONS = ['Net-7', 'Net-15', 'Net-30', 'Net-45', 'Net-60'];

@Injectable({ providedIn: 'root' })
export class CreditManagementService {
  constructor(private firestore: Firestore) {}

  getPaymentTermsOptions(): string[] {
    return [...PAYMENT_TERMS_OPTIONS];
  }

  private creditAccountsRef(storeId: string) {
    return collection(this.firestore, `stores/${storeId}/creditAccounts`);
  }

  private creditTransactionsRef(storeId: string) {
    return collection(this.firestore, `stores/${storeId}/creditTransactions`);
  }

  private customersRef(storeId: string) {
    return collection(this.firestore, `stores/${storeId}/customers`);
  }

  private creditApprovalRequestsRef(storeId: string) {
    return collection(this.firestore, `stores/${storeId}/creditApprovalRequests`);
  }

  async getCreditAccounts(storeId: string): Promise<CreditAccount[]> {
    const ref = this.creditAccountsRef(storeId);
    const q = query(ref, orderBy('customerName'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return this.mapDocToCreditAccount(d.id, data);
    });
  }

  async getCreditAccount(storeId: string, accountId: string): Promise<CreditAccount | null> {
    const d = await getDoc(doc(this.firestore, `stores/${storeId}/creditAccounts`, accountId));
    if (!d.exists()) return null;
    return this.mapDocToCreditAccount(d.id, d.data() as any);
  }

  async getAccountByCustomerId(storeId: string, customerId: string): Promise<CreditAccount | null> {
    const ref = this.creditAccountsRef(storeId);
    const q = query(ref, where('customerId', '==', customerId), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return this.mapDocToCreditAccount(d.id, d.data() as any);
  }

  private mapDocToCreditAccount(id: string, data: any): CreditAccount {
    const created = data.createdAt?.toDate?.() ?? data.createdAt ?? null;
    const updated = data.updatedAt?.toDate?.() ?? data.updatedAt ?? null;
    return {
      id,
      customerId: data.customerId ?? '',
      customerName: data.customerName ?? '',
      customerPhone: data.customerPhone,
      customerEmail: data.customerEmail,
      limitInr: Number(data.limitInr) ?? 0,
      paymentTerms: data.paymentTerms ?? 'Net-30',
      reviewCycleDays: Number(data.reviewCycleDays) ?? 90,
      internalNotes: data.internalNotes,
      status: data.status ?? 'active',
      outstandingAmount: Number(data.outstandingAmount) ?? 0,
      createdAt: created,
      updatedAt: updated,
      customerIdDisplay: data.customerIdDisplay,
      agentId: data.agentId,
      agentName: data.agentName,
    };
  }

  async createCreditAccount(
    storeId: string,
    payload: {
      customerId: string;
      customerName: string;
      customerPhone?: string;
      customerEmail?: string;
      customerIdDisplay?: string;
      limitInr: number;
      paymentTerms: string;
      reviewCycleDays?: number;
      internalNotes?: string;
      agentId: string;
      agentName: string;
    }
  ): Promise<string> {
    const agentId = String(payload.agentId || '').trim();
    if (agentId) {
      const agentSnap = await getDoc(doc(this.firestore, `stores/${storeId}/agents/${agentId}`));
      const agentData = agentSnap.exists() ? (agentSnap.data() as any) : {};
      const agentTotalLimit = Math.max(0, Number(agentData?.creditLimit || 0));
      const accountsSnap = await getDocs(
        query(this.creditAccountsRef(storeId), where('agentId', '==', agentId))
      );
      const alreadyUsed = accountsSnap.docs.reduce((sum, d) => sum + Number((d.data() as any)?.limitInr || 0), 0);
      const requested = Math.max(0, Number(payload.limitInr || 0));
      if (alreadyUsed + requested > agentTotalLimit) {
        throw new Error('AGENT_LIMIT_EXCEEDED');
      }
    }

    const ref = this.creditAccountsRef(storeId);
    const now = Timestamp.now();
    const docRef = await addDoc(ref, {
      customerId: payload.customerId,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone ?? '',
      customerEmail: payload.customerEmail ?? '',
      customerIdDisplay: payload.customerIdDisplay ?? '',
      limitInr: payload.limitInr,
      paymentTerms: (payload.paymentTerms || '').trim() || 'Net-30',
      reviewCycleDays: payload.reviewCycleDays ?? 90,
      internalNotes: payload.internalNotes ?? '',
      agentId: payload.agentId ?? '',
      agentName: payload.agentName ?? '',
      status: 'active',
      outstandingAmount: 0,
      createdAt: now,
      updatedAt: now,
    });
    if (payload.agentId) {
      await this.syncAgentCreditUsage(storeId, payload.agentId);
    }
    return docRef.id;
  }

  async createCreditAllocationRequest(
    storeId: string,
    payload: {
      customerId: string;
      customerName: string;
      customerPhone?: string;
      customerEmail?: string;
      customerIdDisplay?: string;
      limitInr: number;
      paymentTerms: string;
      reviewCycleDays?: number;
      internalNotes?: string;
      agentId: string;
      agentName: string;
      requestedById?: string;
      requestedByRole?: string;
    }
  ): Promise<string> {
    const now = Timestamp.now();
    const ref = this.creditApprovalRequestsRef(storeId);
    const docRef = await addDoc(ref, {
      customerId: payload.customerId,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone ?? '',
      customerEmail: payload.customerEmail ?? '',
      customerIdDisplay: payload.customerIdDisplay ?? '',
      limitInr: Math.max(0, Number(payload.limitInr || 0)),
      paymentTerms: (payload.paymentTerms || '').trim() || 'Net-30',
      reviewCycleDays: payload.reviewCycleDays ?? 90,
      internalNotes: payload.internalNotes ?? '',
      agentId: payload.agentId ?? '',
      agentName: payload.agentName ?? '',
      status: 'pending',
      requestedById: payload.requestedById ?? '',
      requestedByRole: payload.requestedByRole ?? '',
      requestedAt: now,
      approvedById: '',
      approvedByRole: '',
      approvedAt: null,
      rejectionReason: '',
      accountId: '',
      failureReason: '',
    });
    return docRef.id;
  }

  async getCreditAllocationRequests(
    storeId: string,
    status?: CreditAllocationRequest['status']
  ): Promise<CreditAllocationRequest[]> {
    const ref = this.creditApprovalRequestsRef(storeId);
    const q = status
      ? query(ref, where('status', '==', status), orderBy('requestedAt', 'desc'))
      : query(ref, orderBy('requestedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        customerId: data.customerId ?? '',
        customerName: data.customerName ?? '',
        customerPhone: data.customerPhone ?? '',
        customerEmail: data.customerEmail ?? '',
        customerIdDisplay: data.customerIdDisplay ?? '',
        limitInr: Number(data.limitInr || 0),
        paymentTerms: data.paymentTerms ?? 'Net-30',
        reviewCycleDays: Number(data.reviewCycleDays || 90),
        internalNotes: data.internalNotes ?? '',
        agentId: data.agentId ?? '',
        agentName: data.agentName ?? '',
        status: data.status ?? 'pending',
        requestedById: data.requestedById ?? '',
        requestedByRole: data.requestedByRole ?? '',
        requestedAt: data.requestedAt?.toDate?.() ?? data.requestedAt ?? null,
        approvedById: data.approvedById ?? '',
        approvedByRole: data.approvedByRole ?? '',
        approvedAt: data.approvedAt?.toDate?.() ?? data.approvedAt ?? null,
        rejectionReason: data.rejectionReason ?? '',
        accountId: data.accountId ?? '',
        failureReason: data.failureReason ?? '',
      } as CreditAllocationRequest;
    });
  }

  async approveCreditAllocationRequest(
    storeId: string,
    requestId: string,
    approvedBy: { userId?: string; userRole?: string }
  ): Promise<string> {
    const requestRef = doc(this.firestore, `stores/${storeId}/creditApprovalRequests/${requestId}`);
    const requestData = await runTransaction(this.firestore, async (tx) => {
      const snap = await tx.get(requestRef);
      if (!snap.exists()) throw new Error('REQUEST_NOT_FOUND');
      const data = snap.data() as any;
      if (data.status !== 'pending') throw new Error('REQUEST_NOT_PENDING');
      tx.update(requestRef, {
        status: 'processing',
        approvedById: approvedBy.userId ?? '',
        approvedByRole: approvedBy.userRole ?? '',
        approvedAt: Timestamp.now(),
      } as any);
      return data;
    });

    try {
      const existing = await this.getAccountByCustomerId(storeId, requestData.customerId);
      if (existing) {
        throw new Error('ACCOUNT_ALREADY_EXISTS');
      }
      const accountId = await this.createCreditAccount(storeId, {
        customerId: requestData.customerId,
        customerName: requestData.customerName,
        customerPhone: requestData.customerPhone,
        customerEmail: requestData.customerEmail,
        customerIdDisplay: requestData.customerIdDisplay,
        limitInr: Number(requestData.limitInr || 0),
        paymentTerms: requestData.paymentTerms || 'Net-30',
        reviewCycleDays: Number(requestData.reviewCycleDays || 90),
        internalNotes: requestData.internalNotes,
        agentId: requestData.agentId,
        agentName: requestData.agentName,
      });
      await updateDoc(requestRef, {
        status: 'approved',
        accountId,
        failureReason: '',
        approvedById: approvedBy.userId ?? '',
        approvedByRole: approvedBy.userRole ?? '',
        approvedAt: Timestamp.now(),
      } as any);
      return accountId;
    } catch (e: any) {
      await updateDoc(requestRef, {
        status: 'failed',
        failureReason: String(e?.message || 'Approval failed'),
      } as any);
      throw e;
    }
  }

  async rejectCreditAllocationRequest(
    storeId: string,
    requestId: string,
    rejectedBy: { userId?: string; userRole?: string },
    reason?: string
  ): Promise<void> {
    const requestRef = doc(this.firestore, `stores/${storeId}/creditApprovalRequests/${requestId}`);
    const snap = await getDoc(requestRef);
    if (!snap.exists()) throw new Error('REQUEST_NOT_FOUND');
    const data = snap.data() as any;
    if (data.status !== 'pending') throw new Error('REQUEST_NOT_PENDING');
    await updateDoc(requestRef, {
      status: 'rejected',
      rejectionReason: (reason || '').trim(),
      approvedById: rejectedBy.userId ?? '',
      approvedByRole: rejectedBy.userRole ?? '',
      approvedAt: Timestamp.now(),
      failureReason: '',
    } as any);
  }

  async updateCreditAccount(
    storeId: string,
    accountId: string,
    updates: Partial<{
      limitInr: number;
      paymentTerms: string;
      reviewCycleDays: number;
      internalNotes: string;
      status: 'active' | 'on_hold' | 'blocked';
    }>
  ): Promise<void> {
    const currentSnap = await getDoc(doc(this.firestore, `stores/${storeId}/creditAccounts`, accountId));
    const currentData = currentSnap.exists() ? (currentSnap.data() as any) : null;
    const agentId = String(currentData?.agentId || '').trim();
    if (agentId && updates.limitInr !== undefined) {
      const nextLimit = Math.max(0, Number(updates.limitInr || 0));
      const accountsSnap = await getDocs(
        query(this.creditAccountsRef(storeId), where('agentId', '==', agentId))
      );
      const usedExcludingCurrent = accountsSnap.docs.reduce((sum, d) => {
        if (d.id === accountId) return sum;
        return sum + Number((d.data() as any)?.limitInr || 0);
      }, 0);
      const agentSnap = await getDoc(doc(this.firestore, `stores/${storeId}/agents/${agentId}`));
      const agentData = agentSnap.exists() ? (agentSnap.data() as any) : {};
      const agentTotalLimit = Math.max(0, Number(agentData?.creditLimit || 0));
      if (usedExcludingCurrent + nextLimit > agentTotalLimit) {
        throw new Error('AGENT_LIMIT_EXCEEDED');
      }
    }
    const ref = doc(this.firestore, `stores/${storeId}/creditAccounts`, accountId);
    await updateDoc(ref, {
      ...updates,
      updatedAt: Timestamp.now(),
    });
    if (agentId) {
      await this.syncAgentCreditUsage(storeId, agentId);
    }
  }

  async addTransaction(
    storeId: string,
    payload: {
      creditAccountId: string;
      customerId: string;
      type: CreditTransaction['type'];
      reference: string;
      amount: number;
      orderId?: string;
      dueDate?: string;
      status: CreditTransaction['status'];
      note?: string;
    }
  ): Promise<string> {
    const ref = this.creditTransactionsRef(storeId);
    const data: Record<string, unknown> = {
      creditAccountId: payload.creditAccountId,
      customerId: payload.customerId,
      type: payload.type,
      reference: payload.reference,
      amount: payload.amount,
      status: payload.status,
      createdAt: Timestamp.now(),
    };
    if (payload.orderId !== undefined) data['orderId'] = payload.orderId;
    if (payload.dueDate !== undefined) data['dueDate'] = payload.dueDate;
    if (payload.note !== undefined && payload.note !== '') data['note'] = payload.note;
    const docRef = await addDoc(ref, data);
    // Update account outstanding
    const acc = await this.getCreditAccount(storeId, payload.creditAccountId);
    if (acc) {
      const newOutstanding = Math.max(0, acc.outstandingAmount + payload.amount);
      await updateDoc(
        doc(this.firestore, `stores/${storeId}/creditAccounts`, payload.creditAccountId),
        { outstandingAmount: newOutstanding, updatedAt: Timestamp.now() }
      );
    }
    return docRef.id;
  }

  async getTransactionsForAccount(
    storeId: string,
    creditAccountId: string,
    maxResults: number = 50
  ): Promise<CreditTransaction[]> {
    const ref = this.creditTransactionsRef(storeId);
    const q = query(
      ref,
      where('creditAccountId', '==', creditAccountId),
      orderBy('createdAt', 'desc'),
      limit(maxResults)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        creditAccountId: data.creditAccountId,
        customerId: data.customerId,
        type: data.type,
        reference: data.reference,
        amount: data.amount,
        orderId: data.orderId,
        dueDate: data.dueDate,
        status: data.status ?? 'pending',
        createdAt: data.createdAt?.toDate?.() ?? data.createdAt,
        note: data.note,
      } as CreditTransaction;
    });
  }

  /** Update a transaction's status (e.g. pending → settled) */
  async updateTransactionStatus(
    storeId: string,
    transactionId: string,
    status: CreditTransaction['status']
  ): Promise<void> {
    const ref = doc(this.firestore, `stores/${storeId}/creditTransactions`, transactionId);
    await updateDoc(ref, { status });
  }

  /** Get pending credit_sale transactions for an account, oldest first (for FIFO settlement). */
  async getPendingCreditSales(storeId: string, creditAccountId: string): Promise<CreditTransaction[]> {
    const all = await this.getTransactionsForAccount(storeId, creditAccountId, 200);
    const pending = all.filter((t) => t.type === 'credit_sale' && (t.status === 'pending' || t.status === 'unpaid'));
    pending.sort((a, b) => {
      const da = a.createdAt ? (a.createdAt instanceof Date ? a.createdAt.getTime() : new Date(a.createdAt).getTime()) : 0;
      const db = b.createdAt ? (b.createdAt instanceof Date ? b.createdAt.getTime() : new Date(b.createdAt).getTime()) : 0;
      return da - db;
    });
    return pending;
  }

  /**
   * When a payment is logged, mark pending credit_sale transactions as settled (FIFO)
   * until the payment amount is fully allocated.
   */
  async settlePendingCreditSalesForPayment(
    storeId: string,
    creditAccountId: string,
    paymentAmount: number
  ): Promise<void> {
    const pending = await this.getPendingCreditSales(storeId, creditAccountId);
    let remaining = paymentAmount;
    for (const tx of pending) {
      if (remaining <= 0 || !tx.id) break;
      const saleAmount = Number(tx.amount) || 0;
      if (saleAmount <= 0) continue;
      await this.updateTransactionStatus(storeId, tx.id, 'settled');
      remaining -= saleAmount;
      if (remaining <= 0) break;
    }
  }

  async getCustomers(storeId: string): Promise<Array<{ id: string; fullName: string; phone?: string; email?: string }>> {
    const ref = this.customersRef(storeId);
    const snap = await getDocs(ref);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      const first = data.firstName ?? '';
      const last = data.lastName ?? '';
      const fullName = (data.fullName || `${first} ${last}`.trim()) || 'Unknown';
      return {
        id: d.id,
        fullName,
        phone: data.phone,
        email: data.email,
      };
    });
  }

  /** Generate a short display ID for customer (e.g. VC-8842) */
  generateCustomerIdDisplay(storeId: string): string {
    const prefix = 'VC';
    const r = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${r}`;
  }

  /** Recompute assigned credit usage against agent-level credit limit. */
  async syncAgentCreditUsage(storeId: string, agentId: string): Promise<void> {
    const cleanAgentId = String(agentId || '').trim();
    if (!storeId || !cleanAgentId) return;

    const accountsSnap = await getDocs(
      query(this.creditAccountsRef(storeId), where('agentId', '==', cleanAgentId))
    );
    const used = accountsSnap.docs.reduce((sum, d) => sum + Number((d.data() as any)?.limitInr || 0), 0);

    const agentRef = doc(this.firestore, `stores/${storeId}/agents/${cleanAgentId}`);
    const agentSnap = await getDoc(agentRef);
    const agentData = agentSnap.exists() ? (agentSnap.data() as any) : {};
    const totalLimit = Math.max(0, Number(agentData?.creditLimit || 0));
    const available = Math.max(0, totalLimit - used);

    await updateDoc(agentRef, {
      creditLimitUsed: used,
      creditLimitAvailable: available,
      updatedAt: Timestamp.now(),
    } as any);
  }
}
