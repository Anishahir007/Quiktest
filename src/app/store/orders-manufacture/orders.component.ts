import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import {
  Firestore, collection, query, orderBy, doc, getDoc, getDocs,
  limit, startAfter, where, getCountFromServer,
  QueryDocumentSnapshot, DocumentData, QueryConstraint, Timestamp
} from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';
import { getOrderPaymentStatusLabel } from '../orders/order-payment-status.util';


@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent, RouterLink],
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

  kpiFilter: 'all' | 'pending' | 'pendingStock' = 'all';

  // ─── Mobile search ────────────────────────────────────────────────────────
  mobileSearchQuery = '';

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalOrders / this.pageSize));
  }

  /** Delegate mobile search to the existing onQueryChange pipeline */
  onMobileSearch(query: string): void {
    this.activeSearchText = query;
    this.pageCursors = [];
    this.currentPageIndex = 0;
    this.loadTotalCount();
    this.loadPage(0);
  }

  orderSummary = {
    total: { count: 0, delta: 0 },
    pending: { count: 0, delta: 0 },
    pendingStock: { count: 0, delta: 0 },
    returned: { count: 0, delta: 0 },
    abandoned: { count: 0, delta: 0 },
    stockBreakdown: {
      pending: 0, partial: 0, complete: 0,
      pendingPct: 0, partialPct: 0, completePct: 0
    }
  };

  rowRouteBase = '';
  rowRouteBaseNew=''
  addOrderRoute = '';
  userRole: string | null = null;
  storeType: 'retailer' | 'manufacturer' | 'wholesaler' | string = 'retailer';

  get displayOrders(): any[] {
    if (this.kpiFilter === 'pendingStock') return this.orders.filter(o => this.hasPendingStockFlag(o));
    if (this.kpiFilter === 'pending')      return this.orders.filter(o => this.isPendingStatus((o.status || '').toLowerCase()));
    return this.orders;
  }

  setKpiFilter(filter: 'all' | 'pending' | 'pendingStock'): void {
    this.kpiFilter = filter;
  }

  hasPendingStockFlag(order: any): boolean {
    if (!!order.stockPending) return true;
    return (order.status || '').toLowerCase().includes('partially dispatch');
  }

  private pageCursors: QueryDocumentSnapshot<DocumentData>[] = [];

  private activeStatusFilter      = '';
  private activePaymentFilter     = '';
  private activeChannelFilter     = '';
  private activeFromDate          = '';
  private activeToDate            = '';
  private activeSearchText        = '';
  private activeAgentFilter       = '';
  private activePaymentStatusFilter = '';

  tableColumns: Array<{ label: string; field: string }> = [];

  orderFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange' | 'multiselect';
    options?: string[];
  }[] = [];

  defaultOrderVisibleColumns: string[] = [
    'id', 'createdAt', 'customerName', 'subtotal', 'total',
    'paymentStatusLabel', 'status', 'dispatchProgress', 'itemCount'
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
    private router: Router,
    private authSvc: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { alert('Invalid store ID'); return; }
    this.storeId = slug;

  this.rowRouteBase  = `stores/${this.storeId}/orders/view`;
  this.rowRouteBaseNew = 'view';
  this.addOrderRoute = `/stores/${this.storeId}/orders/add`;

    this.setupOrderActions();
    await this.loadUserRole();
    await this.loadStoreType();
    this.configureTableColumns();
    this.generateOrderFilters();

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
      if (type.includes('manufactur'))  this.storeType = 'manufacturer';
      else if (type.includes('wholesale')) this.storeType = 'wholesaler';
      else this.storeType = 'retailer';
    } catch { this.storeType = 'retailer'; }
  }

  private configureTableColumns(): void {
    const baseColumns: Array<{ label: string; field: string }> = [
      { label: 'Order ID',        field: 'id' },
      { label: 'Date',            field: 'createdAt' },
      { label: 'Customer',        field: 'customerName' },
      { label: 'Channel',         field: 'channel' },
      { label: 'Payment Method',  field: 'paymentMethod' },
      { label: 'Payment status',  field: 'paymentStatusLabel' },
      { label: 'Subtotal (₹)',    field: 'subtotal' },
      { label: 'Discount (₹)',    field: 'discount' },
      { label: 'Tax (₹)',         field: 'taxTotal' },
      { label: 'Total (₹)',       field: 'total' },
      { label: 'Status',          field: 'status' },
      { label: 'Items',           field: 'itemCount' }
    ];
    if (this.isManufacturerStore) {
      baseColumns.splice(3, 0, { label: 'Agent', field: 'agentName' });
    }
    const statusIdx = baseColumns.findIndex(c => c.field === 'status');
    if (statusIdx >= 0) {
      baseColumns.splice(statusIdx + 1, 0, { label: 'Dispatch', field: 'dispatchProgress' });
      if (this.isManufacturerStore) {
        baseColumns.splice(statusIdx + 2, 0, { label: 'Bilty', field: 'biltyStatusLabel' });
      }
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

  private round(value: number): number { return Math.round(value * 100) / 100; }
  private money(n: any) { return this.round(Number(n || 0)); }

  private async loadTotalCount(): Promise<void> {
    try {
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const snap = await getCountFromServer(query(ordersRef));
      this.totalOrders = snap.data().count;
      this.orderSummary.total.count = this.totalOrders;
    } catch (e) { console.error('Failed to get order count', e); }
  }

  async loadPage(pageIndex: number): Promise<void> {
    this.isLoading = true;
    try {
      const ordersRef  = collection(this.firestore, `stores/${this.storeId}/orders`);
      const constraints: QueryConstraint[] = [orderBy('createdAt', 'desc')];

      if (this.activeStatusFilter)  constraints.push(where('status', '==', this.activeStatusFilter));
      if (this.activePaymentFilter) constraints.push(where('paymentMethod', '==', this.activePaymentFilter));
      if (this.activeChannelFilter) constraints.push(where('channel', '==', this.activeChannelFilter));

      if (this.activeFromDate) {
        constraints.push(where('createdAt', '>=', Timestamp.fromDate(new Date(this.activeFromDate))));
      }
      if (this.activeToDate) {
        const toEnd = new Date(this.activeToDate);
        toEnd.setHours(23, 59, 59, 999);
        constraints.push(where('createdAt', '<=', Timestamp.fromDate(toEnd)));
      }

      if (pageIndex > 0 && this.pageCursors[pageIndex - 1]) {
        constraints.push(startAfter(this.pageCursors[pageIndex - 1]));
      }

      constraints.push(limit(this.pageSize));

      const snap = await getDocs(query(ordersRef, ...constraints));

      if (snap.docs.length > 0) {
        this.pageCursors[pageIndex] = snap.docs[snap.docs.length - 1];
      }

      let orders = snap.docs.map(d => this.normalizeOrder({ ...d.data(), id: d.id }));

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

   this.orders = orders.sort((a, b) => {
  const aTime = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
  const bTime = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
  return bTime - aTime;
});
      this.currentPageIndex = pageIndex;
      this.computeOrderSummary();
    } catch (e: any) {
      console.error('Failed to load orders', e);
      if (e?.code === 'failed-precondition' && pageIndex === 0) {
        console.warn('Index missing — loading without filters');
        this.activeStatusFilter = '';
        this.activePaymentFilter = '';
        this.activeChannelFilter = '';
        await this.loadPage(0);
      }
    } finally { this.isLoading = false; }
  }

  onPageChange(event: { pageIndex: number; pageSize: number }): void {
    this.loadPage(event.pageIndex);
  }

  /** Also called by mobile pagination buttons with a plain number */
  onPageChangeMobile(pageIndex: number): void {
    this.loadPage(pageIndex);
  }

  onQueryChange(event: { searchText: string; columnFilters: any; fromDate: string; toDate: string }): void {
    this.activeSearchText       = event.searchText || '';
    this.activeFromDate         = event.fromDate   || '';
    this.activeToDate           = event.toDate     || '';
    this.activeStatusFilter     = event.columnFilters?.['status']            || '';
    this.activePaymentFilter    = event.columnFilters?.['paymentMethod']     || '';
    this.activeChannelFilter    = event.columnFilters?.['channel']           || '';
    this.activeAgentFilter      = event.columnFilters?.['agentName']         || '';
    this.activePaymentStatusFilter = event.columnFilters?.['paymentStatusLabel'] || '';

    this.pageCursors     = [];
    this.currentPageIndex = 0;
    this.loadTotalCount();
    this.loadPage(0);
  }

  // ─── Normalisation ────────────────────────────────────────────────────────
  normalizeOrder(order: any): any {
    if (order.customer && !order.firstName) {
      const c = order.customer;
      Object.assign(order, {
        firstName:  c.firstName || '',
        lastName:   c.lastName  || '',
        email:      c.email     || '',
        phone:      c.phone     || '',
        city:       c.city      || '',
        state:      c.state     || '',
        address:    order.address || c.address || '',
        pin:        order.pin   || c.pin || ''
      });
    }

    const fullName     = `${order.firstName || ''} ${order.lastName || ''}`.trim();
    const netSubtotal  = this.money(order.subtotal);
    const discount     = this.money(order.discount || 0);
    const taxTotal     = this.money(order.tax?.total || 0);
    const total        = this.money(order.total);
    const itemCount    = this.getItemCount(order);
    const dispatch     = this.computeDispatchProgress(order);
    const biltyStatusLabel = this.getBiltyStatusLabel(order);

    const createdAt: Date | null =
      order.createdAt?.toDate?.()
        ? order.createdAt.toDate()
        : order.createdAt instanceof Date ? order.createdAt : null;

    return {
      ...order,
      createdAt,
      customerName:      fullName || order.customerName || '—',
      agentName:         String(order.agentName || order.assignedToName || order.assignedTo || '').trim() || '—',
      channel:           order.channel       || 'Manual',
      paymentMethod:     order.paymentMethod || 'Unknown',
      subtotal:          netSubtotal,
      discount,
      taxTotal,
      total,
      itemCount,
      status:            order.status || 'Pending',
      biltyStatusLabel,
      dispatchQtyTotal:   dispatch.qtyTotal,
      dispatchQtyShipped: dispatch.qtyShipped,
      dispatchProgressPct: dispatch.pct,
      paymentStatusLabel: getOrderPaymentStatusLabel({
        paymentStatus: order.paymentStatus,
        paidAmount:    order.paidAmount,
        total,
        balance:       order.balance,
        status:        order.status
      })
    };
  }

  private computeDispatchProgress(order: any): { qtyTotal: number; qtyShipped: number; pct: number } {
    const items = Array.isArray(order.items) ? order.items : [];
    let qtyTotal = 0, qtyShipped = 0;
    for (const it of items) {
      qtyTotal  += Math.max(0, Number(it.quantity         ?? 1));
      qtyShipped += Math.max(0, Number(it.quantityDispatched ?? 0));
    }
    if (qtyShipped <= 0) {
      const waves = Array.isArray(order.dispatches) ? order.dispatches : [];
      let byWaves = 0;
      for (const w of waves) {
        const direct = Number(w?.dispatchQty || 0);
        if (direct > 0) { byWaves += Math.max(0, direct); continue; }
        const waveItems = Array.isArray(w?.items) ? w.items : [];
        for (const wi of waveItems) {
          byWaves += Math.max(0, Number(wi?.qty ?? wi?.quantity ?? wi?.dispatchQty ?? 0));
        }
      }
      if (byWaves > 0) qtyShipped = byWaves;
    }
    const st = (order.status || '').toLowerCase();
    if (qtyTotal > 0 && qtyShipped < qtyTotal && !st.includes('partially dispatch')) {
      if (st === 'dispatched' || st.includes('delivered') || st.includes('fulfilled') || st === 'processed') {
        qtyShipped = qtyTotal;
      }
    }
    if (qtyShipped > qtyTotal) qtyShipped = qtyTotal;
    if (qtyTotal === 0) return { qtyTotal: 0, qtyShipped: 0, pct: 0 };
    return { qtyTotal, qtyShipped, pct: Math.round((qtyShipped / qtyTotal) * 1000) / 10 };
  }

  private getLatestBiltyEntry(order: any): any | null {
    const entries = Array.isArray(order?.biltyDispatches) ? order.biltyDispatches : [];
    if (entries.length > 0) return entries[entries.length - 1];
    if (order?.biltyUrl || order?.biltyInvoiceNumber || order?.biltyDispatchStatus || order?.biltyReceivedStatus) {
      return {
        biltyUrl:             order?.biltyUrl,
        biltyInvoiceNumber:   order?.biltyInvoiceNumber,
        biltyDispatchStatus:  order?.biltyDispatchStatus,
        biltyReceivedStatus:  order?.biltyReceivedStatus
      };
    }
    return null;
  }

  private getBiltyStatusLabel(order: any): string {
    if (!this.isManufacturerStore) return '—';
    const latest = this.getLatestBiltyEntry(order);
    if (!latest) return 'Pending';
    const received = String(latest?.biltyReceivedStatus || '').trim().toLowerCase();
    if (received === 'received')     return 'Received';
    if (received === 'not_received') return 'Not received';
    const dispatch = String(latest?.biltyDispatchStatus || '').trim().toLowerCase();
    if (dispatch === 'not_dispatched') return 'Not dispatched';
    if (dispatch === 'dispatched')     return 'Dispatched';
    return latest?.biltyUrl ? 'Dispatched' : 'Pending';
  }

  getItemCount(order: any): number {
    return order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0) || 0;
  }

  generateOrderFilters() {
    const filters: {
      field: string; label: string;
      type: 'select' | 'text' | 'dateRange' | 'multiselect';
      options?: string[];
    }[] = [
      { field: 'status',             label: 'Order Status',    type: 'select', options: ['Pending','Processing','Confirmed','Dispatched','Partially Dispatched','Shipped','Delivered','Fulfilled','Cancelled','Returned','Draft'] },
      { field: 'paymentMethod',      label: 'Payment Method',  type: 'select', options: ['Cash','Card','UPI','Bank Transfer','Credit','Online','Unknown'] },
      { field: 'paymentStatusLabel', label: 'Payment status',  type: 'select', options: ['Pending','Partially paid','Paid'] },
      ...(this.isManufacturerStore
        ? [{ field: 'biltyStatusLabel', label: 'Bilty status', type: 'select' as const, options: ['Pending','Dispatched','Not dispatched','Not received','Received'] }]
        : []),
      { field: 'channel',   label: 'Channel',    type: 'select',    options: ['Manual','Online','WhatsApp','Abandoned'] },
      { field: 'createdAt', label: 'Order Date', type: 'dateRange' }
    ];
    if (this.isManufacturerStore) {
      filters.splice(3, 0, { field: 'agentName', label: 'Agent', type: 'text' });
    }
    this.orderFilters = filters;
  }

  private computeOrderSummary() {
    const weekAgo = this.daysAgo(7);
    let totalDelta = 0, pending = 0, pendingDelta = 0, pendingStock = 0, pendingStockDelta = 0;
    let returned = 0, returnedDelta = 0, abandoned = 0, abandonedDelta = 0;

    for (const order of this.orders) {
      const createdAt     = order.createdAt instanceof Date ? order.createdAt : order.createdAt?.toDate?.() || null;
      const isRecent      = !!createdAt && createdAt >= weekAgo;
      const status        = (order.status || '').toLowerCase();
      const pendingFlag   = this.isPendingStatus(status);
      const psFlag        = this.hasPendingStockFlag(order);
      const returnedFlag  = this.isReturnedOrder(order);
      const abandonedFlag = this.isAbandonedOrder(order);

      if (isRecent) {
        totalDelta++;
        if (pendingFlag)   pendingDelta++;
        if (psFlag)        pendingStockDelta++;
        if (returnedFlag)  returnedDelta++;
        if (abandonedFlag) abandonedDelta++;
      }
      if (pendingFlag)   pending++;
      if (psFlag)        pendingStock++;
      if (returnedFlag)  returned++;
      if (abandonedFlag) abandoned++;
    }

    let sbPending = 0, sbPartial = 0, sbComplete = 0;
    for (const order of this.orders) {
      if (!this.hasPendingStockFlag(order)) { sbComplete++; continue; }
      (Array.isArray(order.dispatches) && order.dispatches.length > 0) ? sbPartial++ : sbPending++;
    }
    const n = this.orders.length;

    this.orderSummary = {
      total:        { count: this.totalOrders, delta: totalDelta },
      pending:      { count: pending,          delta: pendingDelta },
      pendingStock: { count: pendingStock,      delta: pendingStockDelta },
      returned:     { count: returned,          delta: returnedDelta },
      abandoned:    { count: abandoned,         delta: abandonedDelta },
      stockBreakdown: {
        pending:     sbPending,  partial:     sbPartial,    complete:    sbComplete,
        pendingPct:  n ? Math.round((sbPending  / n) * 1000) / 10 : 0,
        partialPct:  n ? Math.round((sbPartial  / n) * 1000) / 10 : 0,
        completePct: n ? Math.round((sbComplete / n) * 1000) / 10 : 0
      }
    };
  }

  // ─── Mobile card helpers ──────────────────────────────────────────────────

  /**
   * Returns a CSS class for the coloured avatar bubble.
   * Matches against the exact status strings produced by normalizeOrder().
   */
  getOrderAvatarClass(order: any): string {
    const s = (order.status || '').toLowerCase();
    if (s.includes('deliver') || s.includes('fulfil') || s === 'processed') return 'order-avatar--delivered';
    if (s.includes('dispatch') && s.includes('partial'))                    return 'order-avatar--dispatched';
    if (s.includes('dispatch') || s.includes('ship'))                       return 'order-avatar--dispatched';
    if (s.includes('confirm'))                                              return 'order-avatar--confirmed';
    if (s.includes('return') || s.includes('cancel'))                       return 'order-avatar--returned';
    if (s === 'draft')                                                      return 'order-avatar--cancelled';
    if (s.includes('pending') || s.includes('process') || s.includes('new') || s.includes('await')) return 'order-avatar--pending';
    return 'order-avatar--default';
  }

  /**
   * 1–2 uppercase initials from customerName, or last 2 chars of the order id.
   */
  getOrderInitials(order: any): string {
    const name = String(order.customerName || '').trim().replace(/^—$/, '');
    if (name) {
      const parts = name.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      return name.substring(0, 2).toUpperCase();
    }
    return String(order.id || '??').slice(-2).toUpperCase();
  }

  /**
   * Returns a CSS class for the status pill in row 3 of each card.
   */
  getOrderStatusClass(order: any): string {
    const s = (order.status || '').toLowerCase();
    if (s.includes('deliver') || s.includes('fulfil') || s === 'processed') return 'status--delivered';
    if (s.includes('dispatch') && s.includes('partial'))                    return 'status--dispatched';
    if (s.includes('dispatch') || s.includes('ship'))                       return 'status--dispatched';
    if (s.includes('confirm'))                                              return 'status--confirmed';
    if (s.includes('return'))                                               return 'status--returned';
    if (s.includes('cancel') || s === 'draft')                              return 'status--cancelled';
    return 'status--pending';
  }

  /**
   * Returns payment status pill class.
   */
  getPaymentStatusClass(order: any): string {
    const label = (order.paymentStatusLabel || '').toLowerCase();
    if (label === 'paid')            return 'pay-status--paid';
    if (label.includes('partial'))   return 'pay-status--partial';
    return 'pay-status--pending';
  }

  // ─── Route helper for action menu ─────────────────────────────────────────
  getActionRoute(action: any, order: any): string | null {
    return action.route ? action.route(order) : null;
  }

  // ─────────────────────────────────────────────────────────────────────────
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
    const status  = (order.status  || '').toLowerCase();
    const channel = (order.channel || '').toLowerCase();
    return status.includes('abandon') || channel.includes('abandon');
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }

  navigateToView(orderId: string) {
  // 'view' matches the path in your orderRoutes: { path: 'view/:id', ... }
  this.router.navigate(['view', orderId], { relativeTo: this.route });
}

}