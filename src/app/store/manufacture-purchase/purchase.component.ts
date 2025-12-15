import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Firestore, collection, collectionData, doc, getDoc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { PurchaseInvoiceService, PurchaseInvoiceData } from './services/purchase-invoice.service';

type PurchaseDoc = {
  id?: string;
  vendorId: string;
  vendorName: string;
  agentId?: string;
  agentName?: string;
  invoiceNo?: string;
  invoiceDate?: any; // Timestamp | Date | string
  items: {
    productId: string;
    productName: string;
    sku?: string;
    unitCost: number;
    sizeQuantities: { label: string; qty: number }[];
    lineTotal: number;
  }[];
  charges?: { shipping?: number; other?: number; discount?: number };
  subtotal?: number;
  total?: number;
  createdAt?: any;
};

@Component({
  selector: 'app-manufacture-purchase',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DynamicTableComponent],
  templateUrl: './purchase.component.html',
  styleUrls: ['./purchase.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufacturePurchaseComponent implements OnInit {
  storeId = '';
  purchases: any[] = [];
  filteredPurchases: any[] = [];
  loading = true;
  searchQuery = '';
  summary = {
    all: { count: 0, delta: 0 },
    cancelled: { count: 0, delta: 0 },
    returned: { count: 0, delta: 0 },
    highValue: { count: 0, delta: 0 }
  };
  readonly HIGH_VALUE_THRESHOLD = 50000;

  // ✅ Added "Products" column beside "Items (qty)"
  tableColumns = [
    { label: 'Date', field: 'invoiceDateStr' },
    { label: 'Vendor', field: 'vendorName' },
    { label: 'Agent', field: 'agentName' },
    { label: 'Invoice #', field: 'invoiceNo' },
    { label: 'Products', field: 'totalProducts' },
    { label: 'Items (qty)', field: 'totalQty' },
    { label: 'Subtotal', field: 'subtotalStr' },
    { label: 'Shipping', field: 'shippingStr' },
    { label: 'Other', field: 'otherStr' },
    { label: 'Discount', field: 'discountStr' },
    { label: 'Total', field: 'totalStr' }
  ];

  // Custom actions for download invoice
  customActions = [
    {
      label: 'Download Invoice',
      icon: 'bi-download',
      click: (row: any) => this.downloadInvoice(row),
      class: 'btn-sm btn-outline-primary'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseInvoiceService: PurchaseInvoiceService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.loadPurchases();
  }

  private loadPurchases() {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/purchases`);
    collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.purchases = rows.map((raw: PurchaseDoc) => this.mapRow(raw));
        this.filteredPurchases = [...this.purchases];
        this.computeSummary();
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load purchases', 'error');
        this.loading = false;
      }
    });
  }

  filterPurchases(): void {
    if (!this.searchQuery.trim()) {
      this.filteredPurchases = [...this.purchases];
      return;
    }
    const query = this.searchQuery.toLowerCase();
    this.filteredPurchases = this.purchases.filter(p => 
      (p.invoiceNo || '').toLowerCase().includes(query) ||
      (p.vendorName || '').toLowerCase().includes(query) ||
      (p.id || '').toLowerCase().includes(query)
    );
  }

  getStatusClass(purchase: any): string {
    if (purchase.cancelled) return 'status-cancelled';
    if (purchase.returned) return 'status-returned';
    if (purchase.status === 'Received' || (purchase as any).status === 'Received') return 'status-received';
    return 'status-ordered';
  }

  getStatusIcon(purchase: any): string {
    if (purchase.cancelled) return 'bi-x-circle';
    if (purchase.returned) return 'bi-arrow-return-left';
    if (purchase.status === 'Received' || (purchase as any).status === 'Received') return 'bi-check-circle';
    return 'bi-truck';
  }

  getStatusLabel(purchase: any): string {
    if (purchase.cancelled) return 'Cancelled';
    if (purchase.returned) return 'Returned';
    if (purchase.status === 'Received' || (purchase as any).status === 'Received') return 'Received';
    return 'Ordered';
  }

  async receivePurchase(purchase: any): Promise<void> {
    try {
      this.loading = true;
      const purchaseRef = doc(this.firestore, `stores/${this.storeId}/purchases/${purchase.id}`);
      await updateDoc(purchaseRef, { status: 'Received', updatedAt: new Date() });
      this.toast.show('Purchase marked as received', 'success');
      // Reload purchases
      this.loadPurchases();
    } catch (error: any) {
      console.error('Error receiving purchase:', error);
      this.toast.show('Failed to receive purchase', 'error');
      this.loading = false;
    }
  }

  private mapRow(p: PurchaseDoc) {
    // 🧮 Count total quantity (sum of all size quantities)
    const totalQty = (p.items || []).reduce(
      (sum, it) =>
        sum + (it.sizeQuantities || []).reduce((s, sq) => s + (Number(sq.qty) || 0), 0),
      0
    );

    // 🧮 Count number of distinct products in this purchase
    const totalProducts = (p.items || []).length;

    const invDate = this.toDate(p.invoiceDate) || this.toDate(p.createdAt) || new Date();
    const invoiceDateStr = invDate.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const subtotal = Number(p.subtotal || 0);
    const shipping = Number(p.charges?.shipping || 0);
    const other = Number(p.charges?.other || 0);
    const discount = Number(p.charges?.discount || 0);
    const total = Number(p.total || subtotal + shipping + other - discount);

    const createdAtDate = this.toDate(p.createdAt) || invDate;
    const statusRaw = (p as any)?.status || (p as any)?.purchaseStatus || 'Ordered';
    const statusNormalized = statusRaw.toString().toLowerCase();
    const flags = this.getStatusFlags(p, statusNormalized);

    return {
      ...p,
      totalProducts,
      totalQty,
      invoiceDateStr,
      agentName: (p as any)?.agentName || '—',
      subtotalStr: this.currency(subtotal),
      shippingStr: this.currency(shipping),
      otherStr: this.currency(other),
      discountStr: this.currency(discount),
      totalStr: this.currency(total),
      createdAtDate,
      status: statusRaw,
      statusNormalized,
      ...flags,
      total
    };
  }

  private toDate(v: any): Date | null {
    // supports Firestore Timestamp, string, or Date
    // @ts-ignore
    if (v?.toDate) {
      try {
        return v.toDate();
      } catch {
        return null;
      }
    }
    if (typeof v === 'string') {
      const d = new Date(v);
      return isNaN(+d) ? null : d;
    }
    if (v instanceof Date) return v;
    return null;
  }

  private currency(n: number) {
    return `₹${(Number(n) || 0).toFixed(2)}`;
  }

  private getStatusFlags(p: any, statusNormalized: string) {
    const cancelled =
      statusNormalized.includes('cancel') ||
      !!p?.cancelled ||
      !!p?.isCancelled;

    const returned =
      statusNormalized.includes('return') ||
      statusNormalized.includes('rts') ||
      !!p?.returned ||
      !!p?.returnedToSupplier;

    const total = Number(p.total || p.subtotal || 0);
    const highValue = total >= this.HIGH_VALUE_THRESHOLD || !!p?.highValue;

    return { cancelled, returned, highValue };
  }

  private computeSummary() {
    const allCount = this.purchases.length;
    let cancelled = 0;
    let returned = 0;
    let highValue = 0;

    let allDelta = 0;
    let cancelledDelta = 0;
    let returnedDelta = 0;
    let highValueDelta = 0;

    this.purchases.forEach(p => {
      const isRecent = this.isWithinDays(p.createdAtDate || this.toDate(p.createdAt) || null, 7);

      if (isRecent) allDelta++;

      if (p.cancelled) {
        cancelled++;
        if (isRecent) cancelledDelta++;
      }

      if (p.returned) {
        returned++;
        if (isRecent) returnedDelta++;
      }

      if (p.highValue) {
        highValue++;
        if (isRecent) highValueDelta++;
      }
    });

    this.summary = {
      all: { count: allCount, delta: allDelta },
      cancelled: { count: cancelled, delta: cancelledDelta },
      returned: { count: returned, delta: returnedDelta },
      highValue: { count: highValue, delta: highValueDelta }
    };
  }

  private isWithinDays(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }

  async downloadInvoice(purchase: any) {
    try {
      this.toast.show('Generating invoice...', 'info');
      
      // Load store profile
      const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeProfileSnap = await getDoc(storeProfileRef);
      const storeProfile = storeProfileSnap.exists() ? storeProfileSnap.data() : {};

      // Load vendor details
      let vendorData: any = { name: purchase.vendorName };
      if (purchase.vendorId) {
        try {
          const vendorRef = doc(this.firestore, `stores/${this.storeId}/vendors/${purchase.vendorId}`);
          const vendorSnap = await getDoc(vendorRef);
          if (vendorSnap.exists()) {
            vendorData = vendorSnap.data();
          }
        } catch (e) {
          console.warn('Could not load vendor details:', e);
        }
      }

      // Prepare invoice items
      const invoiceItems = (purchase.items || []).flatMap((item: any) => {
        if (item.sizeQuantities && item.sizeQuantities.length > 0) {
          return item.sizeQuantities.map((sq: any) => ({
            name: item.productName,
            sku: item.sku || '',
            size: sq.label,
            quantity: Number(sq.qty) || 0,
            unitPrice: Number(item.unitCost) || 0,
            total: (Number(sq.qty) || 0) * (Number(item.unitCost) || 0)
          }));
        } else {
          return [{
            name: item.productName,
            sku: item.sku || '',
            size: '',
            quantity: 1,
            unitPrice: Number(item.unitCost) || 0,
            total: Number(item.lineTotal) || 0
          }];
        }
      });

      // Prepare invoice data
      const invoiceDate = this.toDate(purchase.invoiceDate) || this.toDate(purchase.createdAt) || new Date();
      const invoiceData: PurchaseInvoiceData = {
        purchaseId: purchase.id || '',
        invoiceNo: purchase.invoiceNo || purchase.id || '',
        invoiceDate: invoiceDate,
        vendor: {
          name: vendorData.name || purchase.vendorName,
          phone: vendorData.phone || '',
          email: vendorData.email || '',
          address: vendorData.address || '',
          gstin: vendorData.gstin || ''
        },
        agent: purchase.agentName ? { name: purchase.agentName } : undefined,
        items: invoiceItems,
        subtotal: Number(purchase.subtotal || 0),
        shipping: Number(purchase.charges?.shipping || 0),
        other: Number(purchase.charges?.other || 0),
        discount: Number(purchase.charges?.discount || 0),
        total: Number(purchase.total || 0),
        storeName: (storeProfile as any)?.brandName || (storeProfile as any)?.companyName || 'Store',
        storeAddress: (storeProfile as any)?.address || '',
        storePhone: (storeProfile as any)?.contactNo || '',
        storeEmail: (storeProfile as any)?.email || '',
        storeGstin: (storeProfile as any)?.gstNo || '',
        storeState: (storeProfile as any)?.state || '',
        storeStateCode: (storeProfile as any)?.stateCode || ''
      };

      await this.purchaseInvoiceService.downloadPurchaseInvoice(invoiceData, this.storeId);
      this.toast.show('Invoice downloaded successfully', 'success');
    } catch (error: any) {
      console.error('Error downloading invoice:', error);
      this.toast.show('Failed to download invoice: ' + (error.message || 'Unknown error'), 'error');
    }
  }
}
