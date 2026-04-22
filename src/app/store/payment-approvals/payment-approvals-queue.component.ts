import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  updateDoc,
  query,
  orderBy,
  limit,
  getDocs,
  runTransaction,
  addDoc,
  arrayUnion,
  increment
} from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';
import { AuthService } from '../../services/auth.service';
import { isPaymentApprovalsViewerRole } from './payment-approvals-role.guard';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { CreditManagementService } from '../credit-management-manufacture/credit-management.service';

export type PaymentApprovalFilter = 'all' | 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRow {
  rowKey: string;
  /** `orders` vs manufacturer `draftOrders` */
  source: 'order' | 'draft' | 'commission-sales' | 'commission-agent';
  orderId: string;
  orderNumber: string;
  /** Draft PO sales order # when source is draft */
  salesOrderNumber?: number;
  customerName: string;
  orderTotal: number;
  request: any;
  requestDocId?: string;
}

type BankMasterOption = {
  id: string;
  accountName: string;
  bankName: string;
  accountNumberMasked: string;
  status: string;
};

@Component({
  standalone: true,
  selector: 'app-payment-approvals-queue',
  templateUrl: './payment-approvals-queue.component.html',
  styleUrls: ['./payment-approvals-queue.component.scss'],
  imports: [CommonModule, FormsModule, RouterModule, DynamicTableComponent]
})
export class PaymentApprovalsQueueComponent implements OnInit {
  storeId = '';
  loading = true;
  processingRowKey: string | null = null;
  filter: PaymentApprovalFilter = 'pending';
  rows: PaymentRequestRow[] = [];
  canApprove = false;
  currentUserId = '';
  currentUserRole = '';
  readonly queuePageSize = 10;
  bankMasterOptions: BankMasterOption[] = [];
  selectedBankByRowKey: Record<string, string> = {};
  /** Approver-entered settlement / bank transaction ID (shown on posted payments). */
  approvalTxnIdByRowKey: Record<string, string> = {};
  queueTableRows: any[] = [];

  readonly queueColumns: Array<{ label: string; field: string; sortable?: boolean }> = [
    { label: 'Type', field: 'typeLabel', sortable: true },
    { label: 'Order', field: 'orderLabelDisplay', sortable: true },
    { label: 'Customer / Party', field: 'customerName', sortable: true },
    { label: 'Order Total', field: 'orderTotalDisplay', sortable: true },
    { label: 'Request Amount', field: 'requestAmountDisplay', sortable: true },
    { label: 'Mode', field: 'modeDisplay', sortable: true },
    { label: 'Bank', field: 'bankSelector', sortable: false },
    { label: 'Txn / UTR', field: 'txnEditor', sortable: false },
    { label: 'Status', field: 'status', sortable: true },
    { label: 'Requested', field: 'requestedAtDisplay', sortable: true },
    { label: 'Requested By', field: 'requestedBy', sortable: true },
  ];

  readonly queueFilters: Array<{ field: string; label: string; type: 'select' | 'dateRange'; options?: string[] }> = [
    { field: 'status', label: 'Status', type: 'select', options: ['pending', 'approved', 'rejected'] },
    { field: 'requestedAt', label: 'Requested Date', type: 'dateRange' },
  ];

  readonly queueDefaultVisibleColumns: string[] = [
    'typeLabel',
    'orderLabelDisplay',
    'customerName',
    'requestAmountDisplay',
    'modeDisplay',
    'bankSelector',
    'txnEditor',
    'status',
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private authSvc: AuthService,
    private creditService: CreditManagementService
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
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    await this.resolveUser();
    await this.loadBankMasters();
    await this.loadOrders();
  }

  private async loadBankMasters(): Promise<void> {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/bankMasters`);
      const snap = await getDocs(ref);
      const rows = snap.docs.map((d: any) => ({ id: d.id, ...(d.data() || {}) }));
      this.bankMasterOptions = rows
        .map((x: any) => {
          const accountNumber = String(x?.accountNumber || '').trim();
          const masked =
            accountNumber.length <= 4
              ? accountNumber
              : `${'*'.repeat(Math.max(0, accountNumber.length - 4))}${accountNumber.slice(-4)}`;
          return {
            id: String(x?.id || '').trim(),
            accountName: String(x?.accountName || '').trim(),
            bankName: String(x?.bankName || '').trim(),
            accountNumberMasked: masked || '',
            status: String(x?.status || 'active').trim().toLowerCase()
          } as BankMasterOption;
        })
        .filter((x) => !!x.id)
        .sort((a, b) => a.accountName.localeCompare(b.accountName));
    } catch (e) {
      console.error('[PaymentApprovals] bank masters load failed', e);
      this.bankMasterOptions = [];
    }
  }

  private normalizeRole(r: string): string {
    return String(r || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async resolveUser(): Promise<void> {
    try {
      const uid = await this.authSvc.getCurrentUserId();
      this.currentUserId = String(uid || '');
      let resolved = String((await this.authSvc.getCurrentUserRole()) || '');
      if (this.currentUserId && this.storeId) {
        const userRef = doc(this.firestore, `stores/${this.storeId}/users/${this.currentUserId}`);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const d: any = snap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRole = this.normalizeRole(resolved);
      this.canApprove = isPaymentApprovalsViewerRole(this.currentUserRole);
    } catch {
      this.currentUserRole = '';
      this.canApprove = false;
    }
  }

  private money(n: any): number {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  private mergeCreditNotePayment(order: any, payments: any[]): any[] {
    const list = Array.isArray(payments) ? [...payments] : [];
    const hasCreditPayment = list.some(
      (p) => p?.mode === 'credit-note' || !!p?.creditNoteId
    );
    if (!hasCreditPayment && order?.creditNoteAdjustment?.creditNoteAmount > 0) {
      list.push({
        amount: order.creditNoteAdjustment.creditNoteAmount,
        mode: 'credit-note',
        creditNoteId: order.creditNoteAdjustment.creditNoteId,
        createdAt: order.creditNoteAdjustment.appliedAt || order.createdAt || Timestamp.now()
      });
    }
    return list;
  }

  private getPayableTotalForOrder(order: any): number {
    const orderTotal = this.money(Number(order?.total || 0));
    const creditNote = this.money(Number(order?.creditNoteAdjustment?.creditNoteAmount || 0));
    return this.money(Math.max(0, orderTotal - creditNote));
  }

  private async syncCreditUsageOnApprovedPayment(
    customerId: string,
    amount: number,
    orderId: string,
    orderNumber: string
  ): Promise<void> {
    const cid = String(customerId || '').trim();
    const amt = this.money(Number(amount || 0));
    if (!cid || amt <= 0) return;
    try {
      const account = await this.creditService.getAccountByCustomerId(this.storeId, cid);
      if (!account?.id) return;
      await this.creditService.addTransaction(this.storeId, {
        creditAccountId: account.id,
        customerId: cid,
        type: 'payment',
        reference: `${String(orderNumber || orderId)}-APPROVED-PAYMENT`,
        amount: -amt,
        orderId: String(orderId || ''),
        status: 'settled',
        note: 'Approved payment from payment approvals queue',
      });
    } catch (e) {
      console.warn('Credit usage sync failed on payment approval', e);
    }
  }

  async loadOrders(): Promise<void> {
    this.loading = true;
    const orderRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const orderQuery = query(orderRef, orderBy('createdAt', 'desc'), limit(this.queuePageSize));
    const draftCol = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
    const draftQuery = query(draftCol, orderBy('updatedAt', 'desc'), limit(this.queuePageSize));
    const commissionCol = collection(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals`);
    const commissionQuery = query(commissionCol, orderBy('createdAt', 'desc'), limit(this.queuePageSize));
    try {
      let commissionSnap: any = null;
      const [ordersSnap, draftsSnap] = await Promise.all([getDocs(orderQuery), getDocs(draftQuery)]);
      try {
        commissionSnap = await getDocs(commissionQuery);
      } catch {
        commissionSnap = await getDocs(commissionCol);
      }
      const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const drafts = draftsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const commissionReqs = commissionSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      this.rebuildRows(orders, drafts, commissionReqs);
    } catch (e) {
      console.error('[PaymentApprovals] queue load failed', e);
      this.rows = [];
      this.queueTableRows = [];
    } finally {
      this.loading = false;
    }
  }

  private rebuildRows(orders: any[], drafts: any[], commissionReqs: any[]): void {
    const out: PaymentRequestRow[] = [];
    const dedup = new Map<string, PaymentRequestRow>();
    const upsert = (row: PaymentRequestRow) => {
      const key = this.requestDedupKey(row);
      const prev = dedup.get(key);
      // If same request is mirrored on converted order + draft, keep draft as source of truth.
      if (!prev || (prev.source === 'order' && row.source === 'draft')) {
        dedup.set(key, row);
      }
    };
    for (const order of orders) {
      const pp = order.pendingPayments;
      if (!Array.isArray(pp) || pp.length === 0) continue;
      const customerName =
        `${order.firstName || ''} ${order.lastName || ''}`.trim() ||
        order.customerName ||
        '—';
      const orderNumber = order.orderNumber || order.id;
      for (const request of pp) {
        if (!request || !request.id) continue;
        upsert({
          rowKey: `order-${order.id}-${request.id}`,
          source: 'order',
          orderId: order.id,
          orderNumber: String(orderNumber),
          customerName,
          orderTotal: this.money(order.total),
          request
        });
      }
    }
    for (const d of drafts) {
      const pp = d.pendingPayments;
      if (!Array.isArray(pp) || pp.length === 0) continue;
      const customerName =
        `${d.firstName || ''} ${d.lastName || ''}`.trim() || d.customerName || '—';
      const orderNumber = d.orderNumber || d.id;
      const so = d.salesOrderNumber;
      for (const request of pp) {
        if (!request || !request.id) continue;
        upsert({
          rowKey: `draft-${d.id}-${request.id}`,
          source: 'draft',
          orderId: d.id,
          orderNumber: String(orderNumber),
          salesOrderNumber: so != null && so !== '' ? Number(so) : undefined,
          customerName,
          orderTotal: this.money(d.total),
          request
        });
      }
    }
    for (const req of commissionReqs || []) {
      const type = String(req?.type || '').trim();
      if (type !== 'sales-person-commission' && type !== 'agent-commission') continue;
      const source: PaymentRequestRow['source'] =
        type === 'sales-person-commission' ? 'commission-sales' : 'commission-agent';
      upsert({
        rowKey: `commission-${req.id}`,
        source,
        orderId: '',
        orderNumber: source === 'commission-sales'
          ? String(req.salesPersonId || req.salesPersonName || '-')
          : String(req.agentId || req.agentName || '-'),
        customerName: source === 'commission-sales'
          ? String(req.salesPersonName || 'Sales Person')
          : String(req.agentName || 'Agent'),
        orderTotal: this.money(Number(req.amount || 0)),
        request: {
          id: req.id,
          amount: this.money(Number(req.amount || 0)),
          mode: 'commission',
          transactionId: String(req.transactionId || '').trim(),
          approvedTransactionId: String(req.approvedTransactionId || '').trim(),
          status: String(req.status || 'pending'),
          createdAt: req.createdAt || null,
          requestedByRole: req.requestedByRole || '',
          requestedByUserId: req.requestedByUserId || '',
          note: req.note || ''
        },
        requestDocId: String(req.id || ''),
      });
    }
    out.push(...dedup.values());
    out.sort((a, b) => {
      const ta = a.request?.createdAt?.toMillis?.() ?? a.request?.createdAt?.seconds ?? 0;
      const tb = b.request?.createdAt?.toMillis?.() ?? b.request?.createdAt?.seconds ?? 0;
      return tb - ta;
    });
    this.rows = out;
    const nextSelected: Record<string, string> = {};
    const nextTxn: Record<string, string> = {};
    for (const r of this.rows) {
      const preselected =
        String(
          r?.request?.approvedBankMasterId ||
            r?.request?.bankMasterId ||
            this.selectedBankByRowKey[r.rowKey] ||
            ''
        ).trim();
      if (preselected) nextSelected[r.rowKey] = preselected;

      const st = String(r.request?.status || 'pending');
      const approvedTxn = String(r.request?.approvedTransactionId || '').trim();
      const requestedTxn = String(r.request?.transactionId || '').trim();
      const draftTxn = String(this.approvalTxnIdByRowKey[r.rowKey] ?? '').trim();
      if (st === 'pending') {
        nextTxn[r.rowKey] = draftTxn || requestedTxn;
      } else {
        nextTxn[r.rowKey] = approvedTxn || requestedTxn || draftTxn;
      }
    }
    this.selectedBankByRowKey = nextSelected;
    this.approvalTxnIdByRowKey = nextTxn;
    this.rebuildQueueTableRows();
  }

  private formatMoneyDisplay(n: number): string {
    return `₹${this.money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  setFilter(next: PaymentApprovalFilter): void {
    this.filter = next;
    this.rebuildQueueTableRows();
  }

  private rebuildQueueTableRows(): void {
    const source = this.filter === 'all'
      ? this.rows
      : this.rows.filter((r) => (r.request?.status || 'pending') === this.filter);
    this.queueTableRows = source.map((r) => {
      const status = String(r.request?.status || 'pending').toLowerCase();
      const requestedDate = r.request?.createdAt?.toDate?.() ?? null;
      return {
        id: r.rowKey,
        __raw: r,
        typeLabel:
          r.source === 'draft'
            ? 'Draft PO'
            : r.source === 'commission-sales'
              ? 'Sales Comm.'
              : r.source === 'commission-agent'
                ? 'Agent Comm.'
                : 'Order',
        orderLabelDisplay: this.orderLabel(r),
        customerName: r.customerName || '—',
        orderTotalDisplay: this.formatMoneyDisplay(r.orderTotal),
        requestAmountDisplay: this.formatMoneyDisplay(Number(r.request?.amount || 0)),
        modeDisplay: String(r.request?.mode || '—'),
        canEditApproval: this.canApprove && status === 'pending',
        bankOptions: this.bankMasterOptions.filter((b) => b.status !== 'inactive'),
        bankSelector: String(this.selectedBankByRowKey[r.rowKey] || '').trim(),
        bankDisplay: this.resolveBankDisplay(r),
        txnEditor: String(this.approvalTxnIdByRowKey[r.rowKey] ?? '').trim(),
        txnDisplay: this.displayTxnId(r) || '—',
        status,
        requestedAt: requestedDate,
        requestedAtDisplay: this.formatTs(r.request?.createdAt),
        requestedBy: r.request?.requestedByRole || r.request?.requestedByUserId || '—',
        rowHighlightClass: status === 'pending' ? 'table-warning' : status === 'approved' ? 'table-success' : '',
      };
    });
  }

  get queueActions(): Array<{ label: string; icon?: string; click?: (row: any) => void; visible?: (row: any) => boolean; class?: string }> {
    return [
      {
        label: 'Open',
        icon: 'bi bi-box-arrow-up-right me-1',
        click: (row: any) => this.openOrder(row.__raw),
      },
      {
        label: this.processingRowKey ? 'Approving...' : 'Approve',
        icon: 'bi bi-check-lg me-1',
        class: 'text-success',
        visible: (row: any) => this.canApprove && String(row?.status || '') === 'pending',
        click: (row: any) => this.approveFromTableRow(row),
      },
      {
        label: this.processingRowKey ? 'Rejecting...' : 'Reject',
        icon: 'bi bi-x-lg me-1',
        class: 'text-danger',
        visible: (row: any) => this.canApprove && String(row?.status || '') === 'pending',
        click: (row: any) => this.reject(row.__raw),
      },
    ];
  }

  private approveFromTableRow(row: any): void {
    const raw: PaymentRequestRow | undefined = row?.__raw;
    if (!raw) return;
    this.selectedBankByRowKey[raw.rowKey] = String(row?.bankSelector || '').trim();
    this.approvalTxnIdByRowKey[raw.rowKey] = String(row?.txnEditor || '').trim();
    void this.approve(raw);
  }

  private requestDedupKey(row: PaymentRequestRow): string {
    const reqId = String(row?.request?.id || '').trim();
    if (reqId) return `id:${reqId}`;
    const amount = this.money(Number(row?.request?.amount || 0));
    const mode = String(row?.request?.mode || '').trim().toLowerCase();
    const txn = String(row?.request?.transactionId || '').trim().toLowerCase();
    const ts = row?.request?.createdAt?.toMillis?.() ?? row?.request?.createdAt?.seconds ?? 0;
    return `f:${amount}|${mode}|${txn}|${ts}`;
  }

  filteredRows(): PaymentRequestRow[] {
    if (this.filter === 'all') return this.rows;
    return this.rows.filter((r) => (r.request?.status || 'pending') === this.filter);
  }

  counts(): { all: number; pending: number; approved: number; rejected: number } {
    let pending = 0,
      approved = 0,
      rejected = 0;
    for (const r of this.rows) {
      const s = r.request?.status || 'pending';
      if (s === 'pending') pending++;
      else if (s === 'approved') approved++;
      else if (s === 'rejected') rejected++;
    }
    return { all: this.rows.length, pending, approved, rejected };
  }

  openOrder(row: PaymentRequestRow): void {
    if (row.source === 'commission-sales') {
      this.router.navigate(['/stores', this.storeId, 'sales-person-commission-tracker']);
      return;
    }
    if (row.source === 'commission-agent') {
      this.router.navigate(['/stores', this.storeId, 'agent-commission-tracker']);
      return;
    }
    if (row.source === 'draft') {
      this.router.navigate(['/stores', this.storeId, 'pos'], { queryParams: { draftId: row.orderId } });
      return;
    }
    this.router.navigate(['/stores', this.storeId, 'orders', 'view', row.orderId]);
  }

  orderLabel(row: PaymentRequestRow): string {
    if (row.source === 'commission-sales') return `Sales Commission`;
    if (row.source === 'commission-agent') return `Agent Commission`;
    if (row.source === 'draft' && row.salesOrderNumber != null && row.salesOrderNumber > 0) {
      return `SO #${row.salesOrderNumber}`;
    }
    return row.orderNumber;
  }

  /** Custom pill classes for redesigned UI */
  statusPillClass(status: string): string {
    switch (status) {
      case 'pending':
        return 'pa-status--pending';
      case 'approved':
        return 'pa-status--approved';
      case 'rejected':
        return 'pa-status--rejected';
      default:
        return 'pa-status--muted';
    }
  }

  formatTs(ts: any): string {
    if (!ts) return '—';
    try {
      const d = ts.toDate ? ts.toDate() : ts;
      if (d instanceof Date && !isNaN(d.getTime())) {
        return d.toLocaleString();
      }
    } catch {
      /* ignore */
    }
    return '—';
  }

  resolveBankDisplay(row: PaymentRequestRow): string {
    const req = row?.request || {};
    const bankName = String(
      req?.approvedBankAccountName ||
        req?.approvedBankName ||
        req?.bankAccountName ||
        req?.bankName ||
        ''
    ).trim();
    if (bankName) return bankName;
    const selectedId = String(this.selectedBankByRowKey[row.rowKey] || '').trim();
    if (selectedId) {
      const selected = this.bankMasterOptions.find((b) => b.id === selectedId);
      if (selected) return this.formatBankLabel(selected);
    }
    return '—';
  }

  formatBankLabel(bank: BankMasterOption): string {
    const name = String(bank?.accountName || bank?.bankName || '').trim();
    const masked = String(bank?.accountNumberMasked || '').trim();
    return masked ? `${name} (${masked})` : name || '—';
  }

  private resolveApprovalBank(row: PaymentRequestRow): BankMasterOption | null {
    const selectedId = String(this.selectedBankByRowKey[row.rowKey] || '').trim();
    if (!selectedId) {
      alert('Approve karne se pehle bank select karein.');
      return null;
    }
    const selected = this.bankMasterOptions.find((x) => x.id === selectedId) || null;
    if (!selected) {
      alert('Selected bank account not found. Please reselect.');
      return null;
    }
    return selected;
  }

  private resolveApprovalTxnId(row: PaymentRequestRow): string | null {
    const raw = String(this.approvalTxnIdByRowKey[row.rowKey] ?? '').trim();
    if (!raw) {
      alert('Settlement / transaction ID enter karein (bank transfer / UTR / reference).');
      return null;
    }
    return raw;
  }

  /** Shown in queue: customer-submitted vs approver-posted txn id. */
  displayTxnId(row: PaymentRequestRow): string {
    const r = row.request || {};
    const approved = String(r.approvedTransactionId || '').trim();
    const requested = String(r.transactionId || '').trim();
    if (approved) return approved;
    if (requested) return requested;
    return '';
  }

  async approve(row: PaymentRequestRow): Promise<void> {
    if (!this.canApprove || row.request?.status !== 'pending') return;
    const approvedBank = this.resolveApprovalBank(row);
    if (!approvedBank) return;
    const txnId = this.resolveApprovalTxnId(row);
    if (txnId === null) return;
    if (row.source === 'commission-sales' || row.source === 'commission-agent') {
      await this.approveCommissionRequest(row, approvedBank, txnId);
      return;
    }
    if (row.source === 'draft') {
      await this.approveDraft(row, approvedBank, txnId);
      return;
    }
    this.processingRowKey = row.rowKey;
    try {
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${row.orderId}`);
      const snap = await getDoc(orderRef);
      if (!snap.exists()) {
        alert('Order not found.');
        return;
      }
      const order: any = { id: row.orderId, ...snap.data() };
      const request = (order.pendingPayments || []).find((r: any) => r.id === row.request.id);
      if (!request || request.status !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }
      const amount = this.money(Number(request.amount || 0));
      if (amount <= 0) return;

      const approvedPayment = {
        amount,
        mode: request.mode || '',
        transactionId: txnId,
        approvedTransactionId: txnId,
        bankMasterId: approvedBank.id,
        bankAccountName: approvedBank.accountName,
        bankName: approvedBank.bankName,
        bankAccountMasked: approvedBank.accountNumberMasked || '',
        createdAt: Timestamp.now(),
        approvedFromPendingId: String(request.id || ''),
        approvedByUserId: this.currentUserId || '',
        approvedByRole: this.currentUserRole || ''
      };

      const existing = Array.isArray(order.payments) ? order.payments : [];
      const alreadyPosted = existing.some(
        (p: any) => String(p?.approvedFromPendingId || '').trim() === String(request.id || '').trim()
      );
      const payments = alreadyPosted ? existing : [...existing, approvedPayment];
      const pendingPayments = (order.pendingPayments || []).map((r: any) =>
        r.id === request.id
          ? {
              ...r,
              status: 'approved',
              approvedAt: Timestamp.now(),
              approvedBankMasterId: approvedBank.id,
              approvedBankAccountName: approvedBank.accountName,
              approvedBankName: approvedBank.bankName,
              approvedBankAccountMasked: approvedBank.accountNumberMasked || '',
              approvedTransactionId: txnId,
              approvedByUserId: this.currentUserId || '',
              approvedByRole: this.currentUserRole || ''
            }
          : r
      );

      const allPayments = this.mergeCreditNotePayment(order, payments);
      const newPaidAmount = this.money(
        allPayments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
      );
      const payableTotal = this.getPayableTotalForOrder(order);
      const newRemainingBalance = this.money(payableTotal - newPaidAmount);

      const updates: any = {
        payments,
        pendingPayments,
        paidAmount: newPaidAmount,
        balance: newRemainingBalance,
        timeline: [
          ...(order.timeline || []),
          {
            type: 'payment-approval',
            message: `Payment approved: ₹${amount} via ${request.mode || ''} in ${this.formatBankLabel(approvedBank)} • Txn: ${txnId}`,
            createdAt: Timestamp.now()
          }
        ]
      };
      if (newRemainingBalance <= 0.01) {
        updates.paymentStatus = 'complete';
      }

      await updateDoc(orderRef, updates);

      // If order originated from a draft, keep draft payment state in sync.
      const sourceDraftId = String(order?.sourceDraftId || '').trim();
      if (sourceDraftId) {
        const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${sourceDraftId}`);
        const draftSnap = await getDoc(draftRef);
        if (draftSnap.exists()) {
          const d: any = draftSnap.data() || {};
          await updateDoc(draftRef, {
            payments,
            pendingPayments,
            paidAmount: newPaidAmount,
            balance: newRemainingBalance,
            paymentStatus: newRemainingBalance <= 0.01 ? 'complete' : 'partial',
            timeline: [
              ...(Array.isArray(d.timeline) ? d.timeline : []),
              {
                type: 'payment-approval',
                message: `Payment approved from order: ₹${amount} via ${request.mode || ''} in ${this.formatBankLabel(approvedBank)} • Txn: ${txnId}`,
                createdAt: Timestamp.now()
              }
            ],
            updatedAt: Timestamp.now()
          } as any);
        }
      }

      if (!alreadyPosted) {
        await this.syncCreditUsageOnApprovedPayment(
          String(order?.customerId || ''),
          amount,
          String(row.orderId || ''),
          String(order?.orderNumber || row.orderNumber || '')
        );
      }

      await this.loadOrders();
      alert('Payment approved and posted to the order.');
    } catch (e) {
      console.error(e);
      alert('Failed to approve payment. Try again.');
    } finally {
      this.processingRowKey = null;
    }
  }

  private async approveDraft(row: PaymentRequestRow, approvedBank: BankMasterOption, txnId: string): Promise<void> {
    this.processingRowKey = row.rowKey;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${row.orderId}`);
      const snap = await getDoc(draftRef);
      if (!snap.exists()) {
        alert('Draft order not found.');
        return;
      }
      const pre: any = { id: row.orderId, ...snap.data() };
      const request = (pre.pendingPayments || []).find((r: any) => r.id === row.request.id);
      if (!request || request.status !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }
      const amount = this.money(Number(request.amount || 0));
      if (amount <= 0) return;

      const breakdown = request.breakdown || { creditNotes: [], moneyLines: [] };
      const creditLines: any[] = Array.isArray(breakdown.creditNotes) ? breakdown.creditNotes : [];
      const moneyLines: any[] = Array.isArray(breakdown.moneyLines) ? breakdown.moneyLines : [];

      await runTransaction(this.firestore, async (t) => {
        const ds = await t.get(draftRef);
        if (!ds.exists()) throw new Error('Draft missing');
        const d: any = ds.data();
        const req = (d.pendingPayments || []).find((r: any) => r.id === request.id);
        if (!req || req.status !== 'pending') throw new Error('Stale request');

        const redemptionTimestamp = Timestamp.now();
        const uid = this.currentUserId || '';
        const convertedOrderId = String(d?.convertedOrderId || '').trim();
        const convertedOrderRef = convertedOrderId
          ? doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`)
          : null;
        const convertedOrderSnap = convertedOrderRef ? await t.get(convertedOrderRef) : null;

        const creditNoteWrites: Array<{ ref: any; payload: any }> = [];
        const originalCreditOrderWrites = new Map<string, { ref: any; payload: any }>();

        for (const cn of creditLines) {
          const refPath = cn.refPath || `stores/${this.storeId}/creditNotes/${cn.id}`;
          const creditNoteRef = doc(this.firestore, refPath);
          const cns = await t.get(creditNoteRef);
          if (!cns.exists()) throw new Error(`Credit note ${cn.id} not found`);
          const cdata = cns.data() as any;
          if (cdata.status && cdata.status !== 'issued') throw new Error(`Credit note ${cn.id} invalid`);
          const noteCustomerId = cdata.customerId || cdata.customer?.id || null;
          if (noteCustomerId && noteCustomerId !== d.customerId) {
            throw new Error(`Credit note ${cn.id} belongs to another customer`);
          }

          const noteDeduction = this.money(Number(cn.amount || 0));

          creditNoteWrites.push({
            ref: creditNoteRef,
            payload: {
            status: 'redeemed',
            redeemedAt: redemptionTimestamp,
            redeemedOrderId: row.orderId,
            redeemedOrderNumber: d.orderNumber,
            redeemedAmount: noteDeduction,
            redeemedBy: uid
            }
          });

          if (cdata.orderId) {
            const originalCreditOrderRef = doc(
              this.firestore,
              `stores/${this.storeId}/orders/${cdata.orderId}`
            );
            const originalCreditOrderSnap = await t.get(originalCreditOrderRef);
            if (originalCreditOrderSnap.exists()) {
              const originalData = originalCreditOrderSnap.data() as any;
              const updatedCreditNotes = (originalData.creditNotes || []).map((x: any) =>
                x.id === cn.id
                  ? {
                      ...x,
                      status: 'redeemed',
                      redeemedAt: redemptionTimestamp,
                      redeemedOrderId: row.orderId,
                      redeemedOrderNumber: d.orderNumber,
                      redeemedAmount: noteDeduction,
                      redeemedBy: uid
                    }
                  : x
              );
              originalCreditOrderWrites.set(String(cdata.orderId), {
                ref: originalCreditOrderRef,
                payload: { creditNotes: updatedCreditNotes }
              });
            }
          }
        }

        const newApprovedLines: any[] = [];
        for (const cn of creditLines) {
          newApprovedLines.push({
            amount: this.money(Number(cn.amount || 0)),
            mode: 'credit-note',
            creditNoteId: cn.id,
            transactionId: txnId,
            approvedTransactionId: txnId,
            bankMasterId: approvedBank.id,
            bankAccountName: approvedBank.accountName,
            bankName: approvedBank.bankName,
            bankAccountMasked: approvedBank.accountNumberMasked || '',
            createdAt: Timestamp.now(),
            approvedFromPendingId: request.id
          });
        }
        for (const ml of moneyLines) {
          newApprovedLines.push({
            amount: this.money(Number(ml.amount || 0)),
            mode: ml.mode || '',
            transactionId: txnId,
            approvedTransactionId: txnId,
            bankMasterId: approvedBank.id,
            bankAccountName: approvedBank.accountName,
            bankName: approvedBank.bankName,
            bankAccountMasked: approvedBank.accountNumberMasked || '',
            createdAt: Timestamp.now(),
            approvedFromPendingId: request.id
          });
        }

        // Backward compatibility: older pending requests may not have breakdown.
        // Ensure at least one approved payment line is posted so paid/balance updates correctly.
        if (newApprovedLines.length === 0) {
          newApprovedLines.push({
            amount: this.money(Number(req.amount || amount || 0)),
            mode: req.mode || '',
            transactionId: txnId,
            approvedTransactionId: txnId,
            bankMasterId: approvedBank.id,
            bankAccountName: approvedBank.accountName,
            bankName: approvedBank.bankName,
            bankAccountMasked: approvedBank.accountNumberMasked || '',
            createdAt: Timestamp.now(),
            approvedFromPendingId: request.id
          });
        }

        const payments = [...(d.payments || []), ...newApprovedLines];
        const pendingPayments = (d.pendingPayments || []).map((r: any) =>
          r.id === request.id
            ? {
                ...r,
                status: 'approved',
                approvedAt: Timestamp.now(),
                approvedBankMasterId: approvedBank.id,
                approvedBankAccountName: approvedBank.accountName,
                approvedBankName: approvedBank.bankName,
                approvedBankAccountMasked: approvedBank.accountNumberMasked || '',
                approvedTransactionId: txnId,
                approvedByUserId: this.currentUserId || '',
                approvedByRole: this.currentUserRole || ''
              }
            : r
        );

        const newPaidAmount = this.money(
          payments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
        );
        const orderTotal = this.money(Number(d.total || 0));
        const newBalance = this.money(Math.max(0, orderTotal - newPaidAmount));

        const cnAmt = creditLines.reduce((s, c) => s + this.money(Number(c.amount || 0)), 0);
        let creditNoteAdjustment = d.creditNoteAdjustment;
        if (cnAmt > 0) {
          const ids = creditLines.map((c: any) => c.id);
          const prev = creditNoteAdjustment || { creditNoteIds: [], creditNoteAmount: 0 };
          creditNoteAdjustment = {
            creditNoteIds: [...new Set([...(prev.creditNoteIds || []), ...ids])],
            creditNoteAmount: this.money((prev.creditNoteAmount || 0) + cnAmt),
            originalTotal: orderTotal,
            appliedAt: Timestamp.now()
          };
        }

        const updates: any = {
          payments,
          pendingPayments,
          paidAmount: newPaidAmount,
          balance: newBalance,
          paymentStatus: newBalance <= 0.01 ? 'complete' : 'partial',
          timeline: [
            ...(d.timeline || []),
            {
              type: 'payment-approval',
              message: `Payment approved: ₹${amount} in ${this.formatBankLabel(approvedBank)} • Txn: ${txnId}`,
              createdAt: Timestamp.now()
            }
          ]
        };
        if (creditNoteAdjustment) updates.creditNoteAdjustment = creditNoteAdjustment;

        for (const w of creditNoteWrites) {
          t.update(w.ref, w.payload);
        }
        for (const w of originalCreditOrderWrites.values()) {
          t.update(w.ref, w.payload);
        }
        t.update(draftRef, updates);

        // If this draft is already converted, mirror payment state to the live order as well.
        if (convertedOrderRef && convertedOrderSnap?.exists()) {
            const o: any = convertedOrderSnap.data() || {};
            const orderTimeline = [
              ...(Array.isArray(o.timeline) ? o.timeline : []),
              {
                type: 'payment-approval',
                message: `Payment approved from draft: ₹${amount} in ${this.formatBankLabel(approvedBank)} • Txn: ${txnId}`,
                createdAt: Timestamp.now()
              }
            ];
            const snapshot = (o?.invoiceTotalsSnapshot && typeof o.invoiceTotalsSnapshot === 'object')
              ? o.invoiceTotalsSnapshot
              : {};
            const mirroredSnapshot = {
              ...snapshot,
              subtotal: Number(snapshot?.subtotal ?? o?.subtotal ?? d?.subtotal ?? 0) || 0,
              shipping: Number(snapshot?.shipping ?? o?.shipping ?? d?.shipping ?? 0) || 0,
              discount: Number(snapshot?.discount ?? o?.discount ?? d?.discount ?? 0) || 0,
              tax: snapshot?.tax ?? o?.tax ?? d?.tax ?? { cgst: 0, sgst: 0, igst: 0, total: 0 },
              total: Number(snapshot?.total ?? o?.total ?? d?.total ?? 0) || 0,
              payments
            };
            t.update(convertedOrderRef, {
              sourceDraftId: row.orderId,
              convertedFromDraft: true,
              payments,
              pendingPayments,
              paidAmount: newPaidAmount,
              balance: newBalance,
              paymentStatus: newBalance <= 0.01 ? 'complete' : 'partial',
              invoiceTotalsSnapshot: mirroredSnapshot,
              timeline: orderTimeline,
              updatedAt: Timestamp.now()
            } as any);
        }
      });

      await this.syncCreditUsageOnApprovedPayment(
        String(pre?.customerId || ''),
        amount,
        String(row.orderId || ''),
        String(pre?.orderNumber || row.orderNumber || '')
      );

      await this.loadOrders();
      alert('Payment approved and posted to the draft.');
    } catch (e) {
      console.error(e);
      alert('Failed to approve payment. Try again.');
    } finally {
      this.processingRowKey = null;
    }
  }

  async reject(row: PaymentRequestRow): Promise<void> {
    if (!this.canApprove || row.request?.status !== 'pending') return;
    if (!confirm('Reject this payment request?')) return;
    if (row.source === 'commission-sales' || row.source === 'commission-agent') {
      await this.rejectCommissionRequest(row);
      return;
    }
    if (row.source === 'draft') {
      await this.rejectDraft(row);
      return;
    }
    this.processingRowKey = row.rowKey;
    try {
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${row.orderId}`);
      const snap = await getDoc(orderRef);
      if (!snap.exists()) {
        alert('Order not found.');
        return;
      }
      const order: any = snap.data();
      const request = (order.pendingPayments || []).find((r: any) => r.id === row.request.id);
      if (!request || request.status !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }

      const pendingPayments = (order.pendingPayments || []).map((r: any) =>
        r.id === request.id
          ? {
              ...r,
              status: 'rejected',
              rejectedAt: Timestamp.now(),
              rejectedByUserId: this.currentUserId || '',
              rejectedByRole: this.currentUserRole || ''
            }
          : r
      );
      const timeline = [
        ...(order.timeline || []),
        {
          type: 'payment-rejection',
          message: `Payment request rejected: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
          createdAt: Timestamp.now()
        }
      ];
      await updateDoc(orderRef, { pendingPayments, timeline });

      const sourceDraftId = String(order?.sourceDraftId || '').trim();
      if (sourceDraftId) {
        const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${sourceDraftId}`);
        const draftSnap = await getDoc(draftRef);
        if (draftSnap.exists()) {
          const d: any = draftSnap.data() || {};
          await updateDoc(draftRef, {
            pendingPayments,
            timeline: [
              ...(Array.isArray(d.timeline) ? d.timeline : []),
              {
                type: 'payment-rejection',
                message: `Payment request rejected from order: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
                createdAt: Timestamp.now()
              }
            ],
            updatedAt: Timestamp.now()
          } as any);
        }
      }

      await this.loadOrders();
      alert('Payment request rejected.');
    } catch (e) {
      console.error(e);
      alert('Failed to reject. Try again.');
    } finally {
      this.processingRowKey = null;
    }
  }

  private async rejectDraft(row: PaymentRequestRow): Promise<void> {
    this.processingRowKey = row.rowKey;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${row.orderId}`);
      const snap = await getDoc(draftRef);
      if (!snap.exists()) {
        alert('Draft order not found.');
        return;
      }
      const order: any = snap.data();
      const request = (order.pendingPayments || []).find((r: any) => r.id === row.request.id);
      if (!request || request.status !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }

      const pendingPayments = (order.pendingPayments || []).map((r: any) =>
        r.id === row.request.id
          ? {
              ...r,
              status: 'rejected',
              rejectedAt: Timestamp.now(),
              rejectedByUserId: this.currentUserId || '',
              rejectedByRole: this.currentUserRole || ''
            }
          : r
      );
      const timeline = [
        ...(order.timeline || []),
        {
          type: 'payment-rejection',
          message: `Payment request rejected: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
          createdAt: Timestamp.now()
        }
      ];
      await updateDoc(draftRef, { pendingPayments, timeline });

      const convertedOrderId = String(order?.convertedOrderId || '').trim();
      if (convertedOrderId) {
        const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`);
        const os = await getDoc(orderRef);
        if (os.exists()) {
          const o: any = os.data() || {};
          await updateDoc(orderRef, {
            pendingPayments,
            timeline: [
              ...(Array.isArray(o.timeline) ? o.timeline : []),
              {
                type: 'payment-rejection',
                message: `Draft payment request rejected: ₹${this.money(Number(request.amount || 0))} via ${request.mode || ''}`,
                createdAt: Timestamp.now()
              }
            ],
            updatedAt: Timestamp.now()
          } as any);
        }
      }
      await this.loadOrders();
      alert('Payment request rejected.');
    } catch (e) {
      console.error(e);
      alert('Failed to reject. Try again.');
    } finally {
      this.processingRowKey = null;
    }
  }

  private async approveCommissionRequest(
    row: PaymentRequestRow,
    approvedBank: BankMasterOption,
    txnId: string
  ): Promise<void> {
    this.processingRowKey = row.rowKey;
    try {
      const reqId = String(row.requestDocId || row.request?.id || '').trim();
      if (!reqId) {
        alert('Commission request id missing.');
        return;
      }
      const reqRef = doc(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals/${reqId}`);
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) {
        alert('Request not found.');
        return;
      }
      const req: any = reqSnap.data() || {};
      if (String(req.status || 'pending') !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }
      const amount = this.money(Number(req.amount || 0));
      if (amount <= 0) return;

      if (String(req.type || '') === 'sales-person-commission') {
        const payoutRef = collection(this.firestore, `stores/${this.storeId}/salesPersonCommissionPayments`);
        await addDoc(payoutRef, {
          salesPersonId: req.salesPersonId || null,
          salesPersonName: req.salesPersonName || '',
          amount,
          note: req.note || '',
          transactionId: txnId,
          reference: txnId,
          bankMasterId: approvedBank.id,
          bankAccountName: approvedBank.accountName,
          bankName: approvedBank.bankName,
          bankAccountMasked: approvedBank.accountNumberMasked || '',
          createdAt: Timestamp.now()
        });
      } else if (String(req.type || '') === 'agent-commission') {
        const aid = String(req.agentId || '').trim();
        if (!aid) {
          alert('Agent id missing.');
          return;
        }
        const entry = {
          amount,
          note: req.note || '',
          mode: 'bank',
          transactionId: txnId,
          reference: txnId,
          bankMasterId: approvedBank.id,
          bankAccountName: approvedBank.accountName,
          bankName: approvedBank.bankName,
          bankAccountMasked: approvedBank.accountNumberMasked || '',
          paymentDate: new Date().toISOString().slice(0, 10),
          createdAt: Timestamp.now(),
          source: 'payment-approval'
        };
        await updateDoc(doc(this.firestore, `stores/${this.storeId}/agents/${aid}`), {
          commissionPayments: arrayUnion(entry as any),
          totalCommissionPaid: increment(amount),
          updatedAt: Timestamp.now()
        } as any);
      } else {
        alert('Unsupported commission request type.');
        return;
      }

      await updateDoc(reqRef, {
        status: 'approved',
        approvedTransactionId: txnId,
        approvedBankMasterId: approvedBank.id,
        approvedBankAccountName: approvedBank.accountName,
        approvedBankName: approvedBank.bankName,
        approvedBankAccountMasked: approvedBank.accountNumberMasked || '',
        approvedAt: Timestamp.now(),
        approvedByUserId: this.currentUserId || '',
        approvedByRole: this.currentUserRole || ''
      } as any);

      await this.loadOrders();
      alert('Commission payout approved and posted.');
    } catch (e) {
      console.error(e);
      alert('Failed to approve commission payout.');
    } finally {
      this.processingRowKey = null;
    }
  }

  private async rejectCommissionRequest(row: PaymentRequestRow): Promise<void> {
    this.processingRowKey = row.rowKey;
    try {
      const reqId = String(row.requestDocId || row.request?.id || '').trim();
      if (!reqId) {
        alert('Commission request id missing.');
        return;
      }
      const reqRef = doc(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals/${reqId}`);
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) {
        alert('Request not found.');
        return;
      }
      const req: any = reqSnap.data() || {};
      if (String(req.status || 'pending') !== 'pending') {
        alert('This request is no longer pending.');
        return;
      }
      await updateDoc(reqRef, {
        status: 'rejected',
        rejectedAt: Timestamp.now(),
        rejectedByUserId: this.currentUserId || '',
        rejectedByRole: this.currentUserRole || ''
      } as any);
      await this.loadOrders();
      alert('Commission payout request rejected.');
    } catch (e) {
      console.error(e);
      alert('Failed to reject commission payout.');
    } finally {
      this.processingRowKey = null;
    }
  }
}
