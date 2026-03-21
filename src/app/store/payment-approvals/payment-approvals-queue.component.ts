import { Component, OnDestroy, OnInit } from '@angular/core';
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
  collectionData
} from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';
import { AuthService } from '../../services/auth.service';
import { Subscription } from 'rxjs';
import { isPaymentApprovalsViewerRole } from './payment-approvals-role.guard';

export type PaymentApprovalFilter = 'all' | 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRow {
  rowKey: string;
  orderId: string;
  orderNumber: string;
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
export class PaymentApprovalsQueueComponent implements OnInit, OnDestroy {
  storeId = '';
  loading = true;
  processingRowKey: string | null = null;
  filter: PaymentApprovalFilter = 'pending';
  rows: PaymentRequestRow[] = [];
  private sub?: Subscription;
  canApprove = false;
  currentUserId = '';
  currentUserRole = '';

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

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private async bootstrap(): Promise<void> {
    await this.resolveUser();
    this.loadOrders();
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

  loadOrders(): void {
    const orderRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    const orderQuery = query(orderRef, orderBy('createdAt', 'desc'), limit(500));
    this.sub?.unsubscribe();
    this.sub = collectionData(orderQuery, { idField: 'id' }).subscribe({
      next: (orders: any[]) => {
        this.rebuildRows(orders);
        this.loading = false;
      },
      error: (e) => {
        console.error('[PaymentApprovals] orders load failed', e);
        this.rows = [];
        this.loading = false;
      }
    });
  }

  private rebuildRows(orders: any[]): void {
    const out: PaymentRequestRow[] = [];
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
        out.push({
          rowKey: `${order.id}-${request.id}`,
          orderId: order.id,
          orderNumber: String(orderNumber),
          customerName,
          orderTotal: this.money(order.total),
          request
        });
      }
    }
    out.sort((a, b) => {
      const ta = a.request?.createdAt?.toMillis?.() ?? a.request?.createdAt?.seconds ?? 0;
      const tb = b.request?.createdAt?.toMillis?.() ?? b.request?.createdAt?.seconds ?? 0;
      return tb - ta;
    });
    this.rows = out;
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
    this.router.navigate(['/stores', this.storeId, 'orders', 'view', row.orderId]);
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
        approvedByUserId: this.currentUserId || '',
        approvedByRole: this.currentUserRole || ''
      };

      const payments = [...(order.payments || []), approvedPayment];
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
      alert('Payment approved and posted to the order.');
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
      alert('Payment request rejected.');
    } catch (e) {
      console.error(e);
      alert('Failed to reject. Try again.');
    } finally {
      this.processingRowKey = null;
    }
  }
}
