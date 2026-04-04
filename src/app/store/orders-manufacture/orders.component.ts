import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, collectionData, query, orderBy, doc, getDoc } from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './orders.component.html',
  styleUrls: ['./orders.component.css']
})
export class OrdersComponent implements OnInit, OnDestroy {
  storeId = '';
  orders: any[] = [];
  itemsPerPage = 10;
  kpiFilter: 'all' | 'pending' | 'pendingStock' = 'all';
  orderSummary = {
    total: { count: 0, delta: 0 },
    pending: { count: 0, delta: 0 },
    pendingStock: { count: 0, delta: 0 },
    returned: { count: 0, delta: 0 },
    abandoned: { count: 0, delta: 0 },
    /** Pending vs partial dispatch vs fulfilled (manufacturer stock view). */
    stockBreakdown: {
      pending: 0,
      partial: 0,
      complete: 0,
      pendingPct: 0,
      partialPct: 0,
      completePct: 0
    }
  };

  rowRouteBase = '';
  addOrderRoute = '';

  get displayOrders(): any[] {
    if (this.kpiFilter === 'pendingStock') {
      return this.orders.filter((o) => this.hasPendingStockFlag(o));
    }
    if (this.kpiFilter === 'pending') {
      return this.orders.filter((o) =>
        this.isPendingStatus((o.status || '').toLowerCase())
      );
    }
    return this.orders;
  }

  setKpiFilter(filter: 'all' | 'pending' | 'pendingStock'): void {
    this.kpiFilter = filter;
  }

  /** Pending Stock KPI: stockPending flag or Partially Dispatched status. */
  hasPendingStockFlag(order: any): boolean {
    if (!!order.stockPending) return true;
    const s = (order.status || '').toLowerCase();
    return s.includes('partially dispatch');
  }

  private sub?: Subscription;
  userRole: string | null = null;
  storeType: 'retailer' | 'manufacturer' | 'wholesaler' | string = 'retailer';
  
  // ❌ REMOVED: Tax rate constants

  /** ==================== Table Columns ==================== **/
  tableColumns: Array<{ label: string; field: string }> = [
    { label: 'Order ID', field: 'id' },
    { label: 'Date', field: 'createdAt' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Channel', field: 'channel' },
    { label: 'Payment Method', field: 'paymentMethod' },
    { label: 'Subtotal (₹)', field: 'subtotal' }, // Displays NET Subtotal (Tax Exclusive)
    { label: 'Discount (₹)', field: 'discount' },
    { label: 'Tax (₹)', field: 'taxTotal' },
    { label: 'Total (₹)', field: 'total' }, // Displays Grand Total (Tax Inclusive)
    { label: 'Status', field: 'status' },
    { label: 'Items', field: 'itemCount' }
  ];

  orderFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange' | 'multiselect';
    options?: string[];
  }[] = [];
  // Requested default view: keep these selected; others (agent/channel/payment/discount/tax) off by default.
  defaultOrderVisibleColumns: string[] = [
    'id',
    'createdAt',
    'customerName',
    'subtotal',
    'total',
    'status',
    'dispatchProgress',
    'itemCount'
  ];

  // Custom actions for orders table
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
    private router: Router,
    private firestore: Firestore,
    private authSvc: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;

    this.rowRouteBase = `stores/${this.storeId}/orders/view`;
    this.addOrderRoute = `/stores/${this.storeId}/orders/add`;

    // Setup custom actions for orders table
    this.setupOrderActions();

    await this.loadUserRole();
    await this.loadStoreType();
    this.configureTableColumns();
    this.loadOrders();
  }

  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }

  private async loadStoreType(): Promise<void> {
    try {
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const storeSnap = await getDoc(storeRef);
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
      { label: 'Subtotal (₹)', field: 'subtotal' },
      { label: 'Discount (₹)', field: 'discount' },
      { label: 'Tax (₹)', field: 'taxTotal' },
      { label: 'Total (₹)', field: 'total' },
      { label: 'Status', field: 'status' },
      { label: 'Items', field: 'itemCount' }
    ];
    if (this.isManufacturerStore) {
      // Keep agent close to customer context in list.
      baseColumns.splice(3, 0, { label: 'Agent', field: 'agentName' });
    }
    const statusIdx = baseColumns.findIndex((c) => c.field === 'status');
    if (statusIdx >= 0) {
      baseColumns.splice(statusIdx + 1, 0, { label: 'Dispatch', field: 'dispatchProgress' });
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
          // Show return button only for Delivered or Fulfilled orders
          const status = row.status || '';
          return status === 'Delivered' || status === 'Fulfilled' || status === 'Processed';
        }
      }
    ];
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private async loadUserRole() {
    this.userRole = await this.authSvc.getCurrentUserRole();
  }
  
  /** ==================== Helper Functions ==================== **/
  // Utility function to round to 2 decimal places (used by money())
  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
  // Utility function for money formatting consistency
  private money(n: any) { 
    return this.round(Number(n || 0)); 
  }


  /** ==================== Load & Normalize Orders ==================== **/
  loadOrders(): void {
    const orderRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    // Sort by createdAt in descending order to show newest first
    const orderQuery = query(orderRef, orderBy('createdAt', 'desc'));
    
    this.sub = collectionData(orderQuery, { idField: 'id' }).subscribe((orders: any[]) => {
      this.orders = orders.map(order => this.normalizeOrder(order));
      this.generateOrderFilters();
      this.computeOrderSummary();
    });
  }

  /** ==================== Normalization Logic (Simplified) ==================== **/
  normalizeOrder(order: any): any {
    // If manual order has nested customer object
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

    // 1. Directly use saved values, ensuring they are formatted
    const netSubtotal = this.money(order.subtotal); // Saved Net Subtotal (Tax Exclusive)
    const discount = this.money(order.discount || 0);
    const taxTotal = this.money(order.tax?.total || 0); // Saved Tax Total
    const total = this.money(order.total); // Saved Grand Total (Tax Inclusive)
    
    const itemCount = this.getItemCount(order);
    const dispatch = this.computeDispatchProgress(order);

    // Date normalization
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
      // Display saved values
      subtotal: netSubtotal,
      discount,
      taxTotal,
      total,
      itemCount,
      status: order.status || 'Pending',
      dispatchQtyTotal: dispatch.qtyTotal,
      dispatchQtyShipped: dispatch.qtyShipped,
      dispatchProgressPct: dispatch.pct
    };
  }

  /** Shipped vs ordered line quantities (manufacturer dispatch). */
  private computeDispatchProgress(order: any): {
    qtyTotal: number;
    qtyShipped: number;
    pct: number;
  } {
    const items = Array.isArray(order.items) ? order.items : [];
    let qtyTotal = 0;
    let qtyShipped = 0;
    for (const it of items) {
      qtyTotal += Math.max(0, Number(it.quantity ?? 1));
      qtyShipped += Math.max(0, Number(it.quantityDispatched ?? 0));
    }
    const st = (order.status || '').toLowerCase();
    if (qtyTotal > 0 && qtyShipped < qtyTotal && !st.includes('partially dispatch')) {
      if (
        st === 'dispatched' ||
        st.includes('delivered') ||
        st.includes('fulfilled') ||
        st === 'processed'
      ) {
        qtyShipped = qtyTotal;
      }
    }
    if (qtyShipped > qtyTotal) qtyShipped = qtyTotal;
    if (qtyTotal === 0) {
      return { qtyTotal: 0, qtyShipped: 0, pct: 0 };
    }
    const pct = Math.round((qtyShipped / qtyTotal) * 1000) / 10;
    return { qtyTotal, qtyShipped, pct };
  }

  /** ==================== Calculation Helpers (Simplified) ==================== **/
  // ❌ REMOVED: calculateGrossSubtotal
  // ❌ REMOVED: calculateTaxComponents

  getItemCount(order: any): number {
    return (
      order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0) || 0
    );
  }

  /** ==================== Filters ==================== **/
  generateOrderFilters() {
    const getUnique = (field: string) =>
      [...new Set(this.orders.map(o => o[field]).filter(Boolean))];

    const filters: {
      field: string;
      label: string;
      type: 'select' | 'text' | 'dateRange' | 'multiselect';
      options?: string[];
    }[] = [
      { field: 'status', label: 'Order Status', type: 'select', options: getUnique('status') },
      { field: 'paymentMethod', label: 'Payment Method', type: 'select', options: getUnique('paymentMethod') },
      { field: 'channel', label: 'Channel', type: 'select', options: getUnique('channel') },
      { field: 'city', label: 'City', type: 'select', options: getUnique('city') },
      { field: 'state', label: 'State', type: 'select', options: getUnique('state') },
      { field: 'createdAt', label: 'Order Date', type: 'dateRange' }
    ];
    if (this.isManufacturerStore) {
      const agents = getUnique('agentName').filter((v) => String(v).trim() && String(v).trim() !== '—');
      filters.splice(3, 0, { field: 'agentName', label: 'Agent', type: 'select', options: agents });
    }
    this.orderFilters = filters;
  }

  private computeOrderSummary() {
    const weekAgo = this.daysAgo(7);
    let totalDelta = 0;
    let pending = 0;
    let pendingDelta = 0;
    let pendingStock = 0;
    let pendingStockDelta = 0;
    let returned = 0;
    let returnedDelta = 0;
    let abandoned = 0;
    let abandonedDelta = 0;

    for (const order of this.orders) {
      const createdAt = order.createdAt instanceof Date
        ? order.createdAt
        : order.createdAt?.toDate?.() || null;
      const isRecent = !!createdAt && createdAt >= weekAgo;
      const status = (order.status || '').toLowerCase();

      const pendingFlag = this.isPendingStatus(status);
      const pendingStockFlag = this.hasPendingStockFlag(order);
      const returnedFlag = this.isReturnedOrder(order);
      const abandonedFlag = this.isAbandonedOrder(order);

      if (isRecent) {
        totalDelta++;
        if (pendingFlag) pendingDelta++;
        if (pendingStockFlag) pendingStockDelta++;
        if (returnedFlag) returnedDelta++;
        if (abandonedFlag) abandonedDelta++;
      }

      if (pendingFlag) pending++;
      if (pendingStockFlag) pendingStock++;
      if (returnedFlag) returned++;
      if (abandonedFlag) abandoned++;
    }

    let sbPending = 0;
    let sbPartial = 0;
    let sbComplete = 0;
    for (const order of this.orders) {
      if (!this.hasPendingStockFlag(order)) {
        sbComplete++;
        continue;
      }
      const waves = Array.isArray(order.dispatches) ? order.dispatches.length : 0;
      if (waves > 0) sbPartial++;
      else sbPending++;
    }
    const n = this.orders.length;
    const stockBreakdown = {
      pending: sbPending,
      partial: sbPartial,
      complete: sbComplete,
      pendingPct: n ? Math.round((sbPending / n) * 1000) / 10 : 0,
      partialPct: n ? Math.round((sbPartial / n) * 1000) / 10 : 0,
      completePct: n ? Math.round((sbComplete / n) * 1000) / 10 : 0
    };

    this.orderSummary = {
      total: { count: this.orders.length, delta: totalDelta },
      pending: { count: pending, delta: pendingDelta },
      pendingStock: { count: pendingStock, delta: pendingStockDelta },
      returned: { count: returned, delta: returnedDelta },
      abandoned: { count: abandoned, delta: abandonedDelta },
      stockBreakdown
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
    const returnTotal = Number(order.returnTotal || 0);
    return returnTotal > 0;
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