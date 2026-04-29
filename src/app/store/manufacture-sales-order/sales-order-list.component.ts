import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, doc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { SalesOrderCreateComponent } from './sales-order-create.component';

export interface SalesOrderRecord {
  id: string;
  soNumber: string;
  orderDate: string;
  buyerName: string;
  merchant: string;
  orderQty: number;
  timeline: string;
  status: 'OPEN' | 'IN PRODUCTION' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED' | 'CLOSED';
  shipmentMode?: string;
  incoterms?: string;
  orderCategory?: string;
  currency?: string;
  priorityStrategy?: string;
  createdAt?: Date;
}

@Component({
  selector: 'app-sales-order-list',
  standalone: true,
  imports: [CommonModule, FormsModule, SalesOrderCreateComponent],
  templateUrl: './sales-order-list.component.html',
  styleUrls: ['./sales-order-list.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class SalesOrderListComponent implements OnInit {
  storeId = '';
  loading = true;
  orders: SalesOrderRecord[] = [];
  searchQuery = '';
  statusFilter: '' | 'OPEN' | 'IN PRODUCTION' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED' | 'CLOSED' = '';
  dateFrom = '';
  dateTo = '';
  showColumnsMenu = false;
  columns = [
    { id: 'orderDate', label: 'Order Date', visible: true },
    { id: 'soNumber', label: 'SO Number', visible: true },
    { id: 'buyerName', label: 'Buyer Name', visible: true },
    { id: 'merchant', label: 'Merchant', visible: true },
    { id: 'orderQty', label: 'Order Qty', visible: true },
    { id: 'timeline', label: 'Timeline', visible: true },
    { id: 'status', label: 'Status', visible: true },
    { id: 'shipmentMode', label: 'Shipment Mode', visible: false },
    { id: 'incoterms', label: 'Incoterms', visible: false },
    { id: 'orderCategory', label: 'Order Category', visible: false },
    { id: 'currency', label: 'Currency', visible: false },
    { id: 'priorityStrategy', label: 'Priority Strategy', visible: false },
  ];
  showCreateModal = false;
  showViewModal = false;
  viewOrderId: string | null = null;
  showEditModal = false;
  editOrderId: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.loadOrders();
  }

  async loadOrders(): Promise<void> {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
    try {
      const snap = await getDocs(ref);
      this.orders = snap.docs.map((d) => {
        const data = d.data() as any;
        const created = data['createdAt']?.toDate?.() ?? data['createdAt'] ?? null;
        return {
          id: d.id,
          soNumber: String(data['soNumber'] ?? ''),
          orderDate: String(data['orderDate'] ?? ''),
          buyerName: String(data['buyerName'] ?? data['buyerEntity'] ?? ''),
          merchant: String(data['merchant'] ?? data['responsibleMerchant'] ?? ''),
          orderQty: Number(data['orderQty']) || 0,
          timeline: String(data['timeline'] ?? ''),
          status: (data['status'] as any) || 'OPEN',
          shipmentMode: String(data['shipmentMode'] ?? ''),
          incoterms: String(data['incoterms'] ?? ''),
          orderCategory: String(data['orderCategory'] ?? ''),
          currency: String(data['currency'] ?? ''),
          priorityStrategy: String(data['priorityStrategy'] ?? ''),
          createdAt: created ? new Date(created) : undefined,
        };
      });
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load sales orders', 'error');
    } finally {
      this.loading = false;
    }
  }

  get filteredOrders(): SalesOrderRecord[] {
    let list = [...this.orders];

    if (this.searchQuery?.trim()) {
      const q = this.searchQuery.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.soNumber.toLowerCase().includes(q) ||
          o.buyerName.toLowerCase().includes(q) ||
          o.merchant.toLowerCase().includes(q)
      );
    }

    if (this.statusFilter) {
      list = list.filter((o) => o.status === this.statusFilter);
    }

    if (this.dateFrom) {
      list = list.filter((o) => o.orderDate >= this.dateFrom);
    }

    if (this.dateTo) {
      list = list.filter((o) => o.orderDate <= this.dateTo);
    }

    return list;
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.statusFilter = '';
    this.dateFrom = '';
    this.dateTo = '';
  }

  async changeStatus(
    order: SalesOrderRecord,
    newStatus: 'OPEN' | 'IN PRODUCTION' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED' | 'CLOSED'
  ): Promise<void> {
    if (!this.storeId) return;
    const previous = order.status;
    try {
      await updateDoc(doc(this.firestore, `stores/${this.storeId}/salesOrders/${order.id}`), {
        status: newStatus,
      });
      this.toast.show('Order status updated', 'success');
    } catch (e) {
      console.error(e);
      order.status = previous;
      this.toast.show('Failed to update status', 'error');
    }
  }

  isColumnVisible(id: string): boolean {
    return this.columns.find((c) => c.id === id)?.visible ?? false;
  }

  toggleColumnsMenu(event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    this.showColumnsMenu = !this.showColumnsMenu;
  }

  resetColumns(event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    this.columns.forEach((c) => (c.visible = true));
  }

  openCreateModal(): void {
    this.showViewModal = false;
    this.showEditModal = false;
    this.viewOrderId = null;
    this.editOrderId = null;
    this.showCreateModal = true;
  }

  closeCreateModal(): void {
    this.showCreateModal = false;
  }

  openViewModal(order: SalesOrderRecord): void {
    this.showCreateModal = false;
    this.showEditModal = false;
    this.editOrderId = null;
    this.viewOrderId = order.id;
    this.showViewModal = true;
  }

  closeViewModal(): void {
    this.showViewModal = false;
    this.viewOrderId = null;
  }

  openEditModal(order: SalesOrderRecord): void {
    this.showCreateModal = false;
    this.showViewModal = false;
    this.viewOrderId = null;
    this.editOrderId = order.id;
    this.showEditModal = true;
  }

  closeEditModal(): void {
    this.showEditModal = false;
    this.editOrderId = null;
  }

  onOrderSaved(): void {
    this.closeCreateModal();
    this.closeEditModal();
    this.loadOrders();
  }
}
