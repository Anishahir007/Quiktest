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
  runTransaction
} from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';
import { AuthService } from '../../services/auth.service';
import { isPaymentApprovalsViewerRole } from './payment-approvals-role.guard';

export type PaymentApprovalFilter = 'all' | 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRow {
  rowKey: string;
  /** `orders` vs manufacturer `draftOrders` */
  source: 'order' | 'draft';
  orderId: string;
  orderNumber: string;
  /** Draft PO sales order # when source is draft */
  salesOrderNumber?: number;
  customerName: string;
  orderTotal: number;
  request: any;
}

@Component({
  standalone: true,
  selector: 'app-payment-approvals-queue',
  templateUrl: './payment-approvals-queue.component.html',
  styleUrls: ['./payment-approvals-queue.component.scss'],
  imports: [CommonModule, FormsModule, RouterModule]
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

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private authSvc: AuthService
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
    await this.loadOrders();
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

  async loadOrders(): Promise<void> {
    this.loading = true;
    const orderRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const orderQuery = query(orderRef, orderBy('createdAt', 'desc'), limit(this.queuePageSize));
    const draftCol = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
    const draftQuery = query(draftCol, orderBy('updatedAt', 'desc'), limit(this.queuePageSize));
    try {
      const [ordersSnap, draftsSnap] = await Promise.all([getDocs(orderQuery), getDocs(draftQuery)]);
      const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const drafts = draftsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.rebuildRows(orders, drafts);
    } catch (e) {
      console.error('[PaymentApprovals] queue load failed', e);
      this.rows = [];
    } finally {
      this.loading = false;
    }
  }

  private rebuildRows(orders: any[], drafts: any[]): void {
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
    out.push(...dedup.values());
    out.sort((a, b) => {
      const ta = a.request?.createdAt?.toMillis?.() ?? a.request?.createdAt?.seconds ?? 0;
      const tb = b.request?.createdAt?.toMillis?.() ?? b.request?.createdAt?.seconds ?? 0;
      return tb - ta;
    });
    this.rows = out;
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
    if (row.source === 'draft') {
      this.router.navigate(['/stores', this.storeId, 'pos'], { queryParams: { draftId: row.orderId } });
      return;
    }
    this.router.navigate(['/stores', this.storeId, 'orders', 'view', row.orderId]);
  }

  orderLabel(row: PaymentRequestRow): string {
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

  async approve(row: PaymentRequestRow): Promise<void> {
    if (!this.canApprove || row.request?.status !== 'pending') return;
    if (row.source === 'draft') {
      await this.approveDraft(row);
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
        transactionId: request.transactionId || '',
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
            message: `Payment approved: ₹${amount} via ${request.mode || ''}`,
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
                message: `Payment approved from order: ₹${amount} via ${request.mode || ''}`,
                createdAt: Timestamp.now()
              }
            ],
            updatedAt: Timestamp.now()
          } as any);
        }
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

  private async approveDraft(row: PaymentRequestRow): Promise<void> {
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
            createdAt: Timestamp.now(),
            approvedFromPendingId: request.id
          });
        }
        for (const ml of moneyLines) {
          newApprovedLines.push({
            amount: this.money(Number(ml.amount || 0)),
            mode: ml.mode || '',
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
            transactionId: req.transactionId || '',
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
              message: `Payment approved: ₹${amount}`,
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
                message: `Payment approved from draft: ₹${amount}`,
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
}
