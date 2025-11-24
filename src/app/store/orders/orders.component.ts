import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, collectionData, query, orderBy } from '@angular/fire/firestore';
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

  rowRouteBase = '';
  addOrderRoute = '';

  private sub?: Subscription;
  userRole: string | null = null;
  
  // ❌ REMOVED: Tax rate constants

  /** ==================== Table Columns ==================== **/
  tableColumns = [
    { label: 'Order ID', field: 'id' },
    { label: 'Date', field: 'createdAt' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Channel', field: 'channel' },
    { label: 'Payment Method', field: 'paymentMethod' },
    { label: 'Subtotal (₹)', field: 'subtotal' }, // Displays NET Subtotal (Tax Exclusive)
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
    this.loadOrders();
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
    const taxTotal = this.money(order.tax?.total || 0); // Saved Tax Total
    const total = this.money(order.total); // Saved Grand Total (Tax Inclusive)
    
    const itemCount = this.getItemCount(order);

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
      channel: order.channel || 'Manual',
      paymentMethod: order.paymentMethod || 'Unknown',
      // Display saved values
      subtotal: netSubtotal, 
      taxTotal,
      total,
      itemCount,
      status: order.status || 'Pending'
    };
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

    this.orderFilters = [
      { field: 'status', label: 'Order Status', type: 'select', options: getUnique('status') },
      { field: 'paymentMethod', label: 'Payment Method', type: 'select', options: getUnique('paymentMethod') },
      { field: 'channel', label: 'Channel', type: 'select', options: getUnique('channel') },
      { field: 'city', label: 'City', type: 'select', options: getUnique('city') },
      { field: 'state', label: 'State', type: 'select', options: getUnique('state') },
      { field: 'createdAt', label: 'Order Date', type: 'dateRange' }
    ];
  }
}