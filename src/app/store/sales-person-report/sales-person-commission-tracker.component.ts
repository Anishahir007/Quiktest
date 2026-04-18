import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, addDoc, collection, getDocs, limit, orderBy, query } from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';

interface CommissionOrderRow {
  orderId: string;
  orderNumber: string;
  createdAt: Date;
  commissionAmount: number;
}

interface CommissionTrackerRow {
  salesPersonId: string | null;
  salesPersonName: string;
  totalCommission: number;
  paidCommission: number;
  pendingCommission: number;
  orders: CommissionOrderRow[];
}

@Component({
  selector: 'app-sales-person-commission-tracker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sales-person-commission-tracker.component.html',
  styleUrls: ['./sales-person-commission-tracker.component.css']
})
export class SalesPersonCommissionTrackerComponent implements OnInit, OnChanges {
  @Input() storeId = '';
  @Input() startDate = '';
  @Input() endDate = '';
  @Output() commissionUpdated = new EventEmitter<void>();

  loading = false;
  rows: CommissionTrackerRow[] = [];
  expandedKey: string | null = null;
  savingSalesPersonKey: string | null = null;
  payoutDraft: Record<string, { amount: number | null; note: string }> = {};

  constructor(private firestore: Firestore, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.storeId = this.resolveStoreId();
    if (!this.startDate || !this.endDate) {
      const end = new Date();
      const start = new Date();
      start.setDate(start.getDate() - 30);
      this.startDate = this.toYmd(start);
      this.endDate = this.toYmd(end);
    }
    if (this.storeId) {
      void this.loadTracker();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['storeId'] || changes['startDate'] || changes['endDate']) && this.storeId && this.startDate && this.endDate) {
      void this.loadTracker();
    }
  }

  private money(v: any): number {
    return Math.round(Number(v || 0) * 100) / 100;
  }

  private resolveStoreId(): string {
    const fromRoute =
      this.storeId ||
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug') ||
      this.route.snapshot.pathFromRoot.map((r) => r.paramMap.get('slug')).find(Boolean) ||
      '';

    const fromStorage = localStorage.getItem('storeSlug') || '';
    const fromPath = (typeof window !== 'undefined'
      ? (window.location.pathname.match(/\/stores\/([^/]+)/)?.[1] || '')
      : '');

    return String(fromRoute || fromStorage || fromPath || '').trim();
  }

  private extractMs(raw: any): number {
    const ms = raw?.toMillis?.() ?? (raw?.seconds ? raw.seconds * 1000 : 0);
    return Number(ms || 0);
  }

  private inDateRange(ms: number, startMs: number, endMs: number): boolean {
    return ms >= startMs && ms <= endMs;
  }

  private keyOf(id: string | null, name: string): string {
    return id || `__${name || 'unassigned'}__`;
  }

  private toYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  rowKey(row: CommissionTrackerRow): string {
    return this.keyOf(row.salesPersonId, row.salesPersonName);
  }

  getPayoutDraft(key: string): { amount: number | null; note: string } {
    if (!this.payoutDraft[key]) {
      this.payoutDraft[key] = { amount: null, note: '' };
    }
    return this.payoutDraft[key];
  }

  toggleRow(row: CommissionTrackerRow): void {
    const key = this.keyOf(row.salesPersonId, row.salesPersonName);
    this.expandedKey = this.expandedKey === key ? null : key;
  }

  isExpanded(row: CommissionTrackerRow): boolean {
    return this.expandedKey === this.keyOf(row.salesPersonId, row.salesPersonName);
  }

  async loadTracker(): Promise<void> {
    if (!this.storeId) {
      this.storeId = this.resolveStoreId();
    }
    if (!this.storeId) return;
    this.loading = true;
    try {
      const startMs = new Date(this.startDate + 'T00:00:00').getTime();
      const endMs = new Date(this.endDate + 'T23:59:59.999').getTime();
      const hasValidDates = Number.isFinite(startMs) && Number.isFinite(endMs);

      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const draftsRef = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      let ordersSnap;
      try {
        ordersSnap = await getDocs(query(ordersRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        // Fallback: if ordered query fails for any reason, still load raw orders.
        ordersSnap = await getDocs(ordersRef);
      }
      let draftsSnap;
      try {
        draftsSnap = await getDocs(query(draftsRef, orderBy('createdAt', 'desc'), limit(3000)));
      } catch {
        draftsSnap = await getDocs(draftsRef);
      }

      const map = new Map<string, CommissionTrackerRow>();
      ordersSnap.docs.forEach((d) => {
        const data = d.data();
        const created = data['createdAt'] || data['updatedAt'] || data['orderDate'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        const commissionAmount = this.money(data['salesPersonCommissionAmount']);
        const orderNumber = String(data['orderNumber'] || d.id);
        const createdAt = created?.toDate?.() ?? new Date(createdMs);

        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber,
          createdAt,
          commissionAmount
        });
      });
      draftsSnap.docs.forEach((d) => {
        const data = d.data();
        const isPoSalesDraft = String(data['posKind'] || '').trim() === 'po_sales_order';
        const convertedOrderId = String(data['convertedOrderId'] || '').trim();
        if (!isPoSalesDraft || convertedOrderId) return;
        const created = data['createdAt'] || data['updatedAt'] || data['orderDate'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        const commissionAmount = this.money(data['salesPersonCommissionAmount']);
        const orderNumber = String(data['orderNumber'] || d.id);
        const createdAt = created?.toDate?.() ?? new Date(createdMs);

        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.totalCommission = this.money(row.totalCommission + commissionAmount);
        row.orders.push({
          orderId: d.id,
          orderNumber,
          createdAt,
          commissionAmount
        });
      });

      const payoutRef = collection(this.firestore, `stores/${this.storeId}/salesPersonCommissionPayments`);
      let payoutSnap;
      try {
        payoutSnap = await getDocs(query(payoutRef, orderBy('createdAt', 'desc'), limit(5000)));
      } catch {
        payoutSnap = await getDocs(payoutRef);
      }
      payoutSnap.docs.forEach((d) => {
        const data = d.data();
        const created = data['createdAt'] || data['updatedAt'];
        const createdMs = this.extractMs(created);
        if (hasValidDates && !this.inDateRange(createdMs, startMs, endMs)) return;

        const salesPersonId = data['salesPersonId'] ?? null;
        const salesPersonName = (data['salesPersonName'] || '').trim() || (salesPersonId ? 'Unknown' : 'Unassigned');
        const rowKey = this.keyOf(salesPersonId, salesPersonName);
        if (!map.has(rowKey)) {
          map.set(rowKey, {
            salesPersonId,
            salesPersonName,
            totalCommission: 0,
            paidCommission: 0,
            pendingCommission: 0,
            orders: []
          });
        }
        const row = map.get(rowKey)!;
        row.paidCommission = this.money(row.paidCommission + Number(data['amount'] || 0));
      });

      this.rows = Array.from(map.values())
        .map((r) => ({
          ...r,
          pendingCommission: this.money(Math.max(0, r.totalCommission - r.paidCommission)),
          orders: r.orders.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        }))
        .sort((a, b) => b.totalCommission - a.totalCommission);
    } catch (err) {
      console.error('Commission tracker load error', err);
      this.rows = [];
    } finally {
      this.loading = false;
    }
  }

  async saveCommissionPayout(row: CommissionTrackerRow): Promise<void> {
    const key = this.keyOf(row.salesPersonId, row.salesPersonName);
    const draft = this.getPayoutDraft(key);
    const amount = this.money(draft.amount || 0);
    const note = String(draft.note || '').trim();

    if (!amount || amount <= 0) {
      alert('Commission payout amount enter karein.');
      return;
    }
    if (amount > row.pendingCommission + 0.01) {
      alert(`Amount pending commission se zyada hai. Max: ₹${row.pendingCommission.toFixed(2)}`);
      return;
    }

    this.savingSalesPersonKey = key;
    try {
      const approvalRef = collection(this.firestore, `stores/${this.storeId}/commissionPaymentApprovals`);
      await addDoc(approvalRef, {
        type: 'sales-person-commission',
        salesPersonId: row.salesPersonId,
        salesPersonName: row.salesPersonName,
        amount,
        note,
        status: 'pending',
        createdAt: Timestamp.now()
      });
      this.payoutDraft[key] = { amount: null, note: '' };
      alert('Commission payout request sent for approval.');
      this.commissionUpdated.emit();
    } catch (err) {
      console.error('Commission payout save failed', err);
      alert('Commission payout save nahi ho paya. Please try again.');
    } finally {
      this.savingSalesPersonKey = null;
    }
  }
}
