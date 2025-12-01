import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';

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
  selector: 'app-purchase',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './purchase.component.html',
  styleUrls: ['./purchase.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class PurchaseComponent implements OnInit {
  storeId = '';
  purchases: any[] = [];
  loading = true;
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

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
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
        this.computeSummary();
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load purchases', 'error');
        this.loading = false;
      }
    });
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
    const invoiceDateStr = invDate.toLocaleDateString();

    const subtotal = Number(p.subtotal || 0);
    const shipping = Number(p.charges?.shipping || 0);
    const other = Number(p.charges?.other || 0);
    const discount = Number(p.charges?.discount || 0);
    const total = Number(p.total || subtotal + shipping + other - discount);

    const createdAtDate = this.toDate(p.createdAt) || invDate;
    const statusRaw = (p as any)?.status || (p as any)?.purchaseStatus || '';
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
}
