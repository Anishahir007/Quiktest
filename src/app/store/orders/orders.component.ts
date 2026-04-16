import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore, collection, query, orderBy, doc, getDoc, getDocs,
  limit, startAfter, where, getCountFromServer,
  QueryDocumentSnapshot, DocumentData, QueryConstraint, Timestamp
} from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';
import { getOrderPaymentStatusLabel } from './order-payment-status.util';

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './orders.component.html',
  styleUrls: ['./orders.component.css']
})
export class OrdersComponent implements OnInit {
  storeId = '';
  orders: any[] = [];
  pageSize = 10;
  currentPageIndex = 0;
  totalOrders = 0;
  isLoading = false;

  orderSummary = {
    total: { count: 0, delta: 0 },
    pending: { count: 0, delta: 0 },
    returned: { count: 0, delta: 0 },
    abandoned: { count: 0, delta: 0 }
  };

  rowRouteBase = '';
  addOrderRoute = '';
  userRole: string | null = null;
  storeType: 'retailer' | 'manufacturer' | 'wholesaler' | string = 'retailer';

  /** Cursor for each page — stores last doc of that page */
  private pageCursors: QueryDocumentSnapshot<DocumentData>[] = [];

  /** Active filter state set by DynamicTable queryChange */
  private activeStatusFilter = '';
  private activePaymentFilter = '';
  private activeChannelFilter = '';
  private activeFromDate = '';
  private activeToDate = '';
  private activeSearchText = '';
  private activeAgentFilter = '';
  /** Client-side on loaded page only (not a Firestore field). */
  private activePaymentStatusFilter = '';

  tableColumns: Array<{ label: string; field: string }> = [];

  orderFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange' | 'multiselect';
    options?: string[];
  }[] = [];

  defaultOrderVisibleColumns: string[] = [
    'id',
    'createdAt',
    'customerName',
    'subtotal',
    'total',
    'paymentStatusLabel',
    'status',
    'itemCount'
  ];

  orderActions: Array<{
    label: string;
    icon?: string;
    route?: (row: any) => string;
    click?: (row: any) => void;
    class?: string;
    visible?: (row: any) => boolean;
  }> = [];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private authSvc: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;

    this.rowRouteBase = `stores/${this.storeId}/orders/view`;
    this.addOrderRoute = `/stores/${this.storeId}/orders/add`;

    this.setupOrderActions();
    await this.loadUserRole();
    await this.loadStoreType();
    this.configureTableColumns();
    this.generateOrderFilters();

    // Fetch total count (1 metadata read — very cheap) + first page
    this.loadTotalCount();
    this.loadPage(0);
  }

  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }

  private async loadStoreType(): Promise<void> {
    try {
      const storeSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}`));
      if (!storeSnap.exists()) return;
      const data: any = storeSnap.data();
      const type = String(data?.type || data?.storeType || data?.businessType || '').toLowerCase();
      if (type.includes('manufactur')) this.storeType = 'manufacturer';
      else if (type.includes('wholesale')) this.storeType = 'wholesaler';
      else this.storeType = 'retailer';
    } catch {
      this.storeType = 'retailer';
    }
  }

  private configureTableColumns(): void {
    const baseColumns: Array<{ label: string; field: string }> = [
      { label: 'Order ID', field: 'id' },
      { label: 'Date', field: 'createdAt' },
      { label: 'Customer', field: 'customerName' },
      { label: 'Channel', field: 'channel' },
      { label: 'Payment Method', field: 'paymentMethod' },
      { label: 'Payment status', field: 'paymentStatusLabel' },
      { label: 'Subtotal (₹)', field: 'subtotal' },
      { label: 'Discount (₹)', field: 'discount' },
      { label: 'Tax (₹)', field: 'taxTotal' },
      { label: 'Total (₹)', field: 'total' },
      { label: 'Status', field: 'status' },
      { label: 'Items', field: 'itemCount' }
    ];
    if (this.isManufacturerStore) {
      baseColumns.splice(3, 0, { label: 'Agent', field: 'agentName' });
    }
    this.tableColumns = baseColumns;
  }

  setupOrderActions(): void {
    this.orderActions = [
      {
        label: 'Return Items',
        icon: 'bi bi-arrow-return-left me-1',
        route: (row: any) => `/stores/${this.storeId}/orders/return/${row.id}`,
        class: 'text-warning',
        visible: (row: any) => {
          const status = row.status || '';
          return status === 'Delivered' || status === 'Fulfilled' || status === 'Processed';
        }
      }
    ];
  }

  private async loadUserRole() {
    this.userRole = await this.authSvc.getCurrentUserRole();
  }

  // ─── Count (1 cheap metadata read, no document data transferred) ───────────
  private async loadTotalCount(): Promise<void> {
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const snap = await getCountFromServer(query(ordersRef));
      this.totalOrders = snap.data().count;
      this.orderSummary.total.count = this.totalOrders;
    } catch (e) {
      console.error('Failed to get order count', e);
    }
  }

  // ─── Cursor-based pagination: only `pageSize` docs read per page ──────────
  async loadPage(pageIndex: number): Promise<void> {
    this.isLoading = true;
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const constraints: QueryConstraint[] = [orderBy('createdAt', 'desc')];

      // Exact-match filters (Firestore-side) — each combo needs a composite index.
      // Falls back to no-filter if index missing (caught below).
      if (this.activeStatusFilter) constraints.push(where('status', '==', this.activeStatusFilter));
      if (this.activePaymentFilter) constraints.push(where('paymentMethod', '==', this.activePaymentFilter));
      if (this.activeChannelFilter) constraints.push(where('channel', '==', this.activeChannelFilter));

      // Date range on the same field as orderBy — no extra index needed
      if (this.activeFromDate) {
        constraints.push(where('createdAt', '>=', Timestamp.fromDate(new Date(this.activeFromDate))));
      }
      if (this.activeToDate) {
        const toEnd = new Date(this.activeToDate);
        toEnd.setHours(23, 59, 59, 999);
        constraints.push(where('createdAt', '<=', Timestamp.fromDate(toEnd)));
      }

      // Cursor: skip to the right page
      if (pageIndex > 0 && this.pageCursors[pageIndex - 1]) {
        constraints.push(startAfter(this.pageCursors[pageIndex - 1]));
      }

      constraints.push(limit(this.pageSize));

      const snap = await getDocs(query(ordersRef, ...constraints));

      // Save cursor for next page
      if (snap.docs.length > 0) {
        this.pageCursors[pageIndex] = snap.docs[snap.docs.length - 1];
      }

      let orders = snap.docs.map(d => this.normalizeOrder({ id: d.id, ...d.data() }));

      // Text search & agent filter: client-side on fetched 10 docs (trivial cost)
      if (this.activeSearchText) {
        const s = this.activeSearchText.toLowerCase();
        orders = orders.filter(o =>
          String(o.customerName || '').toLowerCase().includes(s) ||
          String(o.id || '').toLowerCase().includes(s) ||
          String(o.agentName || '').toLowerCase().includes(s)
        );
      }
      if (this.activeAgentFilter) {
        const a = this.activeAgentFilter.toLowerCase();
        orders = orders.filter(o => String(o.agentName || '').toLowerCase().includes(a));
      }
      if (this.activePaymentStatusFilter) {
        orders = orders.filter(
          o => o.paymentStatusLabel === this.activePaymentStatusFilter
        );
      }

      this.orders = orders;
      this.currentPageIndex = pageIndex;
      this.computeOrderSummary();
    } catch (e: any) {
      console.error('Failed to load orders', e);
      // If a composite index is missing, Firestore throws with a link to create it.
      // Fallback: reload page 0 without extra where clauses
      if (e?.code === 'failed-precondition' && pageIndex === 0) {
        console.warn('Index missing — loading without filters');
        this.activeStatusFilter = '';
        this.activePaymentFilter = '';
        this.activeChannelFilter = '';
        await this.loadPage(0);
      }
    } finally {
      this.isLoading = false;
    }
  }

  // Called by DynamicTable when user clicks Prev/Next
  onPageChange(event: { pageIndex: number; pageSize: number }): void {
    this.loadPage(event.pageIndex);
  }

  // Called by DynamicTable when search text or filter dropdowns change
  onQueryChange(event: { searchText: string; columnFilters: any; fromDate: string; toDate: string }): void {
    this.activeSearchText = event.searchText || '';
    this.activeFromDate = event.fromDate || '';
    this.activeToDate = event.toDate || '';
    this.activeStatusFilter = event.columnFilters?.['status'] || '';
    this.activePaymentFilter = event.columnFilters?.['paymentMethod'] || '';
    this.activeChannelFilter = event.columnFilters?.['channel'] || '';
    this.activeAgentFilter = event.columnFilters?.['agentName'] || '';
    this.activePaymentStatusFilter =
      event.columnFilters?.['paymentStatusLabel'] || '';

    // Reset cursors whenever filters change — start fresh from page 0
    this.pageCursors = [];
    this.currentPageIndex = 0;
    this.loadTotalCount();
    this.loadPage(0);
  }

  // ─── Normalization ────────────────────────────────────────────────────────
  normalizeOrder(order: any): any {
    if (order.customer && !order.firstName) {
      const c = order.customer;
      Object.assign(order, {
        firstName: c.firstName || '',
        lastName: c.lastName || '',
        email: c.email || '',
        phone: c.phone || '',
        city: c.city || '',
        state: c.state || '',
        address: order.address || c.address || '',
        pin: order.pin || c.pin || ''
      });
    }

    const fullName = `${order.firstName || ''} ${order.lastName || ''}`.trim();
    const netSubtotal = this.money(order.subtotal);
    const discount = this.money(order.discount || 0);
    const taxTotal = this.money(order.tax?.total || 0);
    const total = this.money(order.total);
    const itemCount = this.getItemCount(order);

    const createdAt: Date | null =
      order.createdAt?.toDate?.()
        ? order.createdAt.toDate()
        : order.createdAt instanceof Date
        ? order.createdAt
        : null;

    return {
      ...order,
      createdAt,
      customerName: fullName || order.customerName || '—',
      agentName: String(order.agentName || order.assignedToName || order.assignedTo || '').trim() || '—',
      channel: order.channel || 'Manual',
      paymentMethod: order.paymentMethod || 'Unknown',
      subtotal: netSubtotal,
      discount,
      taxTotal,
      total,
      itemCount,
      status: order.status || 'Pending',
      paymentStatusLabel: getOrderPaymentStatusLabel({
        paymentStatus: order.paymentStatus,
        paidAmount: order.paidAmount,
        total,
        balance: order.balance,
        status: order.status
      })
    };
  }

  private round(value: number): number { return Math.round(value * 100) / 100; }
  private money(n: any) { return this.round(Number(n || 0)); }

  getItemCount(order: any): number {
    return order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0) || 0;
  }

  // ─── Filters (predefined — not derived from loaded page) ──────────────────
  generateOrderFilters() {
    const filters: {
      field: string;
      label: string;
      type: 'select' | 'text' | 'dateRange' | 'multiselect';
      options?: string[];
    }[] = [
      { field: 'status', label: 'Order Status', type: 'select', options: ['Pending', 'Processing', 'Confirmed', 'Shipped', 'Delivered', 'Fulfilled', 'Cancelled', 'Returned', 'Draft'] },
      { field: 'paymentMethod', label: 'Payment Method', type: 'select', options: ['Cash', 'Card', 'UPI', 'Bank Transfer', 'Credit', 'Online', 'Unknown'] },
      {
        field: 'paymentStatusLabel',
        label: 'Payment status',
        type: 'select',
        options: ['Pending', 'Partially paid', 'Paid']
      },
      { field: 'channel', label: 'Channel', type: 'select', options: ['Manual', 'Online', 'WhatsApp', 'Abandoned'] },
      { field: 'createdAt', label: 'Order Date', type: 'dateRange' }
    ];
    if (this.isManufacturerStore) {
      filters.splice(3, 0, { field: 'agentName', label: 'Agent', type: 'text' });
    }
    this.orderFilters = filters;
  }

  // ─── Summary (total from count query, rest from current page) ────────────
  private computeOrderSummary() {
    const weekAgo = this.daysAgo(7);
    let totalDelta = 0, pending = 0, pendingDelta = 0;
    let returned = 0, returnedDelta = 0, abandoned = 0, abandonedDelta = 0;

    for (const order of this.orders) {
      const createdAt = order.createdAt instanceof Date ? order.createdAt : order.createdAt?.toDate?.() || null;
      const isRecent = !!createdAt && createdAt >= weekAgo;
      const status = (order.status || '').toLowerCase();
      const pendingFlag = this.isPendingStatus(status);
      const returnedFlag = this.isReturnedOrder(order);
      const abandonedFlag = this.isAbandonedOrder(order);

      if (isRecent) {
        totalDelta++;
        if (pendingFlag) pendingDelta++;
        if (returnedFlag) returnedDelta++;
        if (abandonedFlag) abandonedDelta++;
      }
      if (pendingFlag) pending++;
      if (returnedFlag) returned++;
      if (abandonedFlag) abandoned++;
    }

    this.orderSummary = {
      total: { count: this.totalOrders, delta: totalDelta },
      pending: { count: pending, delta: pendingDelta },
      returned: { count: returned, delta: returnedDelta },
      abandoned: { count: abandoned, delta: abandonedDelta }
    };
  }

  private isPendingStatus(status: string): boolean {
    return ['pending', 'processing', 'awaiting', 'new'].some(flag => status.includes(flag));
  }

  private isReturnedOrder(order: any): boolean {
    const status = (order.status || '').toLowerCase();
    if (status.includes('return')) return true;
    const returnStatus = (order.returnStatus || '').toLowerCase();
    if (returnStatus && returnStatus !== 'none') return true;
    return Number(order.returnTotal || 0) > 0;
  }

  private isAbandonedOrder(order: any): boolean {
    const status = (order.status || '').toLowerCase();
    const channel = (order.channel || '').toLowerCase();
    return status.includes('abandon') || channel.includes('abandon');
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }
}
