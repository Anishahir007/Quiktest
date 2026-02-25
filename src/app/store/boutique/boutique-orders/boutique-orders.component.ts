import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Firestore,
  collection,
  collectionData,
  query,
  orderBy,
} from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { BoutiqueInvoiceService, BoutiqueInvoiceData } from '../services';
import { BOUTIQUE_ORDER_STATUSES } from '../boutique.constants';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

@Component({
  selector: 'app-boutique-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './boutique-orders.component.html',
  styleUrls: ['./boutique-orders.component.css'],
})
export class BoutiqueOrdersComponent implements OnInit, OnDestroy {
  storeId = '';
  orders: any[] = [];
  itemsPerPage = 10;
  private sub?: Subscription;

  tableColumns = [
    { label: 'Order No', field: 'orderNumber' },
    { label: 'Date', field: 'createdAtStr' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Payment', field: 'paymentMethod' },
    { label: 'Total (₹)', field: 'total' },
    { label: 'Item stages', field: 'itemStagesSummary' },
    { label: 'Items', field: 'itemCount' },
  ];

  orderFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange';
    options?: string[];
  }[] = [];

  /** Row click (including order number) navigates to view boutique order */
  rowRouteBase = '';
  downloadAction?: (row: any) => void;
  viewAction?: (row: any) => void;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private boutiqueInvoice: BoutiqueInvoiceService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.router.navigate(['/not-found']);
      return;
    }
    this.storeId = slug;
    this.rowRouteBase = `stores/${this.storeId}/boutique/orders/view`;
    this.downloadAction = (row) => this.downloadInvoice(row);
    this.viewAction = (row) => this.router.navigate([`/stores/${this.storeId}/boutique/orders/view/${row.id}`]);
    this.loadOrders();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  loadOrders(): void {
    const colRef = collection(this.firestore, `stores/${this.storeId}/boutiqueOrders`);
    const q = query(colRef, orderBy('createdAt', 'desc'));
    this.sub = collectionData(q, { idField: 'id' }).subscribe((raw: any[]) => {
      this.orders = raw.map((o) => this.normalizeOrder(o));
      this.buildFilters();
    });
  }

  normalizeOrder(o: any): any {
    const createdAt = o.createdAt?.toDate?.() ?? (o.createdAt instanceof Date ? o.createdAt : new Date());
    const name = [o.firstName, o.lastName].filter(Boolean).join(' ').trim() || '—';
    const items = Array.isArray(o.items) ? o.items.map((i: any) => ({ ...i, stage: i.stage || 'Pending' })) : [];
    const itemCount = items.length;
    const total = Number(o.total ?? o.subtotal ?? 0);
    const createdAtStr = createdAt instanceof Date ? createdAt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : String(createdAt);
    const itemStagesSummary = this.getItemStagesSummary(items);
    return {
      ...o,
      id: o.id,
      orderNumber: o.orderNumber || o.id,
      createdAt,
      createdAtStr,
      customerName: name,
      phone: o.phone,
      email: o.email,
      address: o.address,
      city: o.city,
      state: o.state,
      pin: o.pin,
      items,
      itemCount,
      itemStagesSummary,
      total: Math.round(total * 100) / 100,
      status: o.status || 'Pending',
    };
  }

  getItemStagesSummary(items: any[]): string {
    if (!items?.length) return '—';
    const counts: Record<string, number> = {};
    items.forEach((i) => {
      const s = i.stage || 'Pending';
      counts[s] = (counts[s] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([stage, n]) => `${stage}: ${n}`)
      .join(', ');
  }

  buildFilters(): void {
    const statuses = [...BOUTIQUE_ORDER_STATUSES];
    this.orderFilters = [
      { field: 'status', label: 'Status', type: 'select', options: statuses },
      { field: 'customerName', label: 'Customer', type: 'text' },
      { field: 'orderNumber', label: 'Order No', type: 'text' },
      { field: 'createdAt', label: 'Date', type: 'dateRange' },
    ];
  }

  async downloadInvoice(row: any): Promise<void> {
    const data: BoutiqueInvoiceData = {
      orderId: row.id,
      orderNumber: row.orderNumber || row.id,
      date: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
      customer: {
        name: row.customerName || '—',
        phone: row.phone,
        email: row.email,
        address: row.address,
        city: row.city,
        state: row.state,
        pin: row.pin,
      },
      items: (row.items || []).map((i: any) => ({
        productName: i.productName || '—',
        quantity: i.quantity || 1,
        unitPrice: i.price || 0,
        total: i.total || 0,
        measurements: i.measurements || [],
        details: i.details || '',
        trialDate: i.trialDate || undefined,
        deliveryDate: i.deliveryDate || undefined,
        managementNotes: i.managementNotes || undefined,
      })),
      subtotal: row.subtotal ?? row.total ?? 0,
      total: row.total ?? 0,
      paymentMethod: row.paymentMethod,
      status: row.status,
      advancePaid: row.advancePaid,
      amountPaidNow: row.amountPaidNow,
      pendingAmount: row.pendingAmount,
    };
    await this.boutiqueInvoice.downloadInvoice(data, this.storeId);
  }

  get orderSummary(): { 
    total: number; 
    pending: number; 
    completed: number; 
    inProgress: number;
    totalRevenue: number;
    pendingPayments: number;
  } {
    const total = this.orders.length;
    
    // Count orders by item stages (not order status)
    const pending = this.orders.filter(o => 
      (o.items || []).some((item: any) => 
        !['delivered', 'cancelled'].includes((item.stage || '').toLowerCase())
      )
    ).length;
    
    const completed = this.orders.filter(o => 
      (o.items || []).length > 0 && 
      (o.items || []).every((item: any) => 
        ['delivered', 'cancelled'].includes((item.stage || '').toLowerCase())
      )
    ).length;
    
    const inProgress = this.orders.filter(o => 
      (o.items || []).some((item: any) => 
        (item.stage || '').toLowerCase() === 'in progress'
      )
    ).length;
    
    // Revenue calculations
    const totalRevenue = this.orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    
    // Orders with pending payments (balance due > 0)
    const pendingPayments = this.orders.filter(o => {
      const total = Number(o.total || 0);
      const advance = Number(o.advancePaid || 0);
      const paidNow = Number(o.amountPaidNow || 0);
      const additionalPayments = (o.additionalPayments || [])
        .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
      const totalPaid = advance + paidNow + additionalPayments;
      return totalPaid < total;
    }).length;
    
    return { total, pending, completed, inProgress, totalRevenue, pendingPayments };
  }
}
