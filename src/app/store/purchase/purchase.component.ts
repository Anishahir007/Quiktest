import { Component, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, collectionData, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { ToastService } from '../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { PurchaseInvoiceService, PurchaseInvoiceData } from './services/purchase-invoice.service';
import { migratePurchaseGstin } from '../../utils/migrate-purchase-gstin';
import { Subscription } from 'rxjs';

type PurchaseDoc = {
  id?: string;
  vendorId: string;
  vendorName: string;
  agentId?: string;
  agentName?: string;
  invoiceNo?: string;
  invoiceDate?: any; // Timestamp | Date | string
  deliveryDate?: any; // Timestamp | Date | string
  expectedDeliveryDate?: any; // Timestamp | Date | string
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
export class PurchaseComponent implements OnInit, OnDestroy {
  storeId = '';
  purchases: any[] = [];
  private purchasesSub?: Subscription;
  private reminderSessionKeys = new Set<string>();
  loading = true;
  migrating = false;
  summary = {
    all: { count: 0, delta: 0 },
    cancelled: { count: 0, delta: 0 },
    returned: { count: 0, delta: 0 },
    highValue: { count: 0, delta: 0 }
  };
  readonly HIGH_VALUE_THRESHOLD = 50000;

  tableColumns = [
    { label: 'Date', field: 'invoiceDateStr' },
    { label: 'Delivery Date', field: 'deliveryDateStr' },
    { label: 'Vendor', field: 'vendorName' },
    { label: 'Agent', field: 'agentName' },
    { label: 'Invoice #', field: 'invoiceNo' },
    { label: 'Products', field: 'totalProducts' },
    { label: 'Ordered (qty)', field: 'totalOrderedQty' },
    { label: 'Received (qty)', field: 'totalReceivedQty' },
    { label: 'Rejected (qty)', field: 'totalRejectedQty' },
    { label: 'Pending (qty)', field: 'totalPendingQty' },
    { label: 'Receive status', field: 'receiveStatus' },
    { label: 'Total', field: 'totalStr' },
    { label: 'Paid', field: 'paidStr' },
    { label: 'Pending (balance)', field: 'pendingStr' },
    { label: 'Subtotal', field: 'subtotalStr' },
    { label: 'Shipping', field: 'shippingStr' },
    { label: 'Other', field: 'otherStr' },
    { label: 'Discount', field: 'discountStr' }
  ];

  customActions = [
    {
      label: 'View',
      icon: 'bi-eye',
      click: (row: any) => this.viewPurchase(row),
      class: 'btn-sm btn-outline-secondary'
    },
    {
      label: 'GRN',
      icon: 'bi-box-arrow-in-down',
      click: (row: any) => this.openGrn(row),
      class: 'btn-sm btn-outline-success',
      visible: (row: any) => row.totalPendingQty > 0 && !row.cancelled
    },
    {
      label: 'Barcode Labels',
      icon: 'bi-upc-scan',
      click: (row: any) => this.downloadLabelsForPurchase(row),
      class: 'btn-sm btn-outline-success'
    },
    {
      label: 'Create Return',
      icon: 'bi-arrow-return-left',
      click: (row: any) => this.createReturn(row),
      class: 'btn-sm btn-outline-warning'
    },
    {
      label: 'Download Invoice',
      icon: 'bi-download',
      click: (row: any) => this.downloadInvoice(row),
      class: 'btn-sm btn-outline-primary'
    },
    {
      label: 'Email Invoice',
      icon: 'bi-envelope',
      click: (row: any) => this.sharePurchaseInvoiceViaEmail(row),
      class: 'btn-sm btn-outline-primary'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseInvoiceService: PurchaseInvoiceService,
    private functions: Functions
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

  ngOnDestroy(): void {
    this.purchasesSub?.unsubscribe();
  }

  private loadPurchases() {
    this.loading = true;
    const ref = collection(this.firestore, `stores/${this.storeId}/purchases`);
    this.purchasesSub = collectionData(ref, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.purchases = rows.map((raw: PurchaseDoc) => this.mapRow(raw));
        this.showDeliveryReminders(this.purchases);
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
    const totalOrderedQty = (p.items || []).reduce(
      (sum, it) =>
        sum + (it.sizeQuantities || []).reduce((s, sq) => s + (Number(sq.qty) || 0), 0),
      0
    );
    const totalReceivedQty = typeof (p as any)?.grn?.totalReceived === 'number' && (p as any).grn.totalReceived >= 0
      ? (p as any).grn.totalReceived
      : 0;
    const totalRejectedQty = typeof (p as any)?.grn?.totalRejected === 'number' && (p as any).grn.totalRejected >= 0
      ? (p as any).grn.totalRejected
      : 0;
    const totalPendingQty = Math.max(0, totalOrderedQty - totalReceivedQty - totalRejectedQty);
    const receiveStatus = totalReceivedQty <= 0 && totalRejectedQty <= 0
      ? 'Pending'
      : totalPendingQty <= 0
        ? 'Complete'
        : 'Partial Received';

    const totalProducts = (p.items || []).length;

    const invDate = this.toDate(p.invoiceDate) || this.toDate(p.createdAt) || new Date();
    const invoiceDateStr = invDate.toLocaleDateString();
    const deliveryDate = this.toDate((p as any).deliveryDate) || this.toDate((p as any).expectedDeliveryDate);
    const deliveryDateStr = deliveryDate ? deliveryDate.toLocaleDateString() : '—';

    const subtotal = Number(p.subtotal || 0);
    const shipping = Number(p.charges?.shipping || 0);
    const other = Number(p.charges?.other || 0);
    const discount = Number(p.charges?.discount || 0);
    const total = Number(p.total || subtotal + shipping + other - discount);
    const paidAmount = typeof (p as any)?.paidAmount === 'number'
      ? (p as any).paidAmount
      : (Array.isArray((p as any)?.payments) ? (p as any).payments.reduce((s: number, x: any) => s + Number(x?.amount || 0), 0) : 0);
    const balancePending = Math.max(0, total - paidAmount);

    const createdAtDate = this.toDate(p.createdAt) || invDate;
    const statusRaw = (p as any)?.status || (p as any)?.purchaseStatus || '';
    const statusNormalized = statusRaw.toString().toLowerCase();
    const flags = this.getStatusFlags(p, statusNormalized);

    return {
      ...p,
      totalProducts,
      totalOrderedQty,
      totalReceivedQty,
      totalRejectedQty,
      totalPendingQty,
      receiveStatus,
      paidStr: this.currency(paidAmount),
      pendingStr: this.currency(balancePending),
      invoiceDateStr,
      deliveryDateStr,
      agentName: (p as any)?.agentName || '—',
      vendorEmail: (p as any)?.vendorEmail || '', // Store vendor email for email functionality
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

  private async getProductDocForInvoice(
    productId: string,
    cache: Map<string, Record<string, unknown> | null>
  ): Promise<Record<string, unknown> | null> {
    if (!productId) return null;
    if (cache.has(productId)) return cache.get(productId) ?? null;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
      const snap = await getDoc(ref);
      const data = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      cache.set(productId, data);
      return data;
    } catch {
      cache.set(productId, null);
      return null;
    }
  }

  private resolveImageUrlFromProductDoc(
    product: Record<string, unknown> | null,
    variantId: string
  ): string {
    if (!product) return '';
    const vid = String(variantId || '').trim();
    const useCv = !!product['useColorVariants'];
    if (useCv && vid) {
      const cvs = product['colorVariants'];
      if (Array.isArray(cvs)) {
        const byId = cvs.find(
          (c: { id?: string }) => String(c?.id || '').trim() === vid
        ) as { photos?: string[] } | undefined;
        if (byId?.photos?.length) {
          const u = String(byId.photos[0] || '').trim();
          if (u) return u;
        }
        if (vid.startsWith('cv-')) {
          const idx = parseInt(vid.slice(3), 10);
          if (!Number.isNaN(idx) && cvs[idx]) {
            const ph = (cvs[idx] as { photos?: string[] })?.photos;
            if (Array.isArray(ph) && ph.length) {
              const u = String(ph[0] || '').trim();
              if (u) return u;
            }
          }
        }
      }
    }
    const photos = product['photos'];
    if (Array.isArray(photos) && photos.length) {
      const u = String(photos[0] || '').trim();
      if (u) return u;
    }
    return '';
  }

  private async resolveLineImageForPdf(
    it: Record<string, unknown>,
    cache: Map<string, Record<string, unknown> | null>
  ): Promise<string> {
    const pid = String(it['productId'] || '').trim();
    if (!pid) return '';
    const p = await this.getProductDocForInvoice(pid, cache);
    return this.resolveImageUrlFromProductDoc(p, String(it['variantId'] || '').trim());
  }

  /** Build invoice items & totals, preferring GRN quantities if available. */
  private async buildInvoiceItemsFromPurchase(purchase: any) {
    const cache = new Map<string, Record<string, unknown> | null>();
    const hasGrn = !!purchase?.grn?.items?.length;

    if (hasGrn) {
      const grnItems: any[] = purchase.grn.items || [];
      const items = (
        await Promise.all(
          grnItems.map(async (it) => {
            const qty = Number(it.receivedQty || 0);
            if (qty <= 0) return null;
            const unitPrice = Number(it.unitCost || 0);
            const row = it as Record<string, unknown>;
            const imageUrl = await this.resolveLineImageForPdf(row, cache);
            return {
              name: it.productName,
              sku: it.sku || '',
              size: it.sizeLabel || '',
              quantity: qty,
              unitPrice,
              total: qty * unitPrice,
              ...(imageUrl ? { imageUrl } : {})
            };
          })
        )
      ).filter((x): x is NonNullable<typeof x> => x != null);

      const subtotal = items.reduce((s, it) => s + it.total, 0);
      return { items, subtotal };
    }

    const items: PurchaseInvoiceData['items'] = [];
    for (const item of purchase.items || []) {
      const baseRow = {
        productId: item.productId,
        variantId: item.variantId || '',
        productName: item.productName
      } as Record<string, unknown>;
      if (item.sizeQuantities && item.sizeQuantities.length > 0) {
        for (const sq of item.sizeQuantities) {
          const qty = Number(sq.qty) || 0;
          const unitPrice = Number(item.unitCost) || 0;
          const imageUrl = await this.resolveLineImageForPdf(baseRow, cache);
          items.push({
            name: item.productName,
            sku: item.sku || '',
            size: sq.label,
            quantity: qty,
            unitPrice,
            total: qty * unitPrice,
            ...(imageUrl ? { imageUrl } : {})
          });
        }
      } else {
        const imageUrl = await this.resolveLineImageForPdf(baseRow, cache);
        items.push({
          name: item.productName,
          sku: item.sku || '',
          size: '',
          quantity: 1,
          unitPrice: Number(item.unitCost) || 0,
          total: Number(item.lineTotal) || 0,
          ...(imageUrl ? { imageUrl } : {})
        });
      }
    }
    const subtotal = items.reduce((s: number, it) => s + it.total, 0);
    return { items, subtotal };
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

  private dateOnly(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private ymd(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private shouldShowReminder(purchaseId: string, type: 'today' | 'tomorrow', todayYmd: string): boolean {
    const key = `${this.storeId}:${purchaseId}:${type}:${todayYmd}`;
    if (this.reminderSessionKeys.has(key)) return false;
    try {
      const alreadyShown = localStorage.getItem(`purchase-delivery-reminder:${key}`);
      if (alreadyShown === '1') return false;
      localStorage.setItem(`purchase-delivery-reminder:${key}`, '1');
    } catch {
      // localStorage may be unavailable; session key still prevents duplicates in this tab
    }
    this.reminderSessionKeys.add(key);
    return true;
  }

  private showDeliveryReminders(rows: any[]): void {
    const today = this.dateOnly(new Date());
    const todayYmd = this.ymd(today);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const dueToday: string[] = [];
    const dueTomorrow: string[] = [];

    for (const p of rows || []) {
      const delivery = this.toDate(p?.deliveryDate) || this.toDate(p?.expectedDeliveryDate);
      if (!delivery) continue;
      if (p?.cancelled || p?.isCancelled || String(p?.status || '').toLowerCase().includes('cancel')) continue;
      const d = this.dateOnly(delivery);
      const invoiceNo = p?.invoiceNo || p?.id || 'NA';
      const vendor = p?.vendorName || 'Vendor';
      const label = `${invoiceNo} (${vendor})`;

      if (d.getTime() === today.getTime()) {
        if (this.shouldShowReminder(String(p?.id || invoiceNo), 'today', todayYmd)) {
          dueToday.push(label);
        }
      } else if (d.getTime() === tomorrow.getTime()) {
        if (this.shouldShowReminder(String(p?.id || invoiceNo), 'tomorrow', todayYmd)) {
          dueTomorrow.push(label);
        }
      }
    }

    if (dueTomorrow.length) {
      const preview = dueTomorrow.slice(0, 3).join(', ');
      const suffix = dueTomorrow.length > 3 ? ` +${dueTomorrow.length - 3} more` : '';
      this.toast.show(`Delivery reminder (tomorrow): ${preview}${suffix}`, 'info');
    }
    if (dueToday.length) {
      const preview = dueToday.slice(0, 3).join(', ');
      const suffix = dueToday.length > 3 ? ` +${dueToday.length - 3} more` : '';
      this.toast.show(`Delivery due today: ${preview}${suffix}`, 'info');
    }

    this.pushDeliveryNotifications(rows, today, tomorrow).catch((e) => {
      console.warn('Failed to push delivery notifications', e);
    });
  }

  private async pushDeliveryNotifications(rows: any[], today: Date, tomorrow: Date): Promise<void> {
    const todayYmd = this.ymd(today);
    const notificationsPath = `stores/${this.storeId}/notifications`;

    for (const p of rows || []) {
      const delivery = this.toDate(p?.deliveryDate) || this.toDate(p?.expectedDeliveryDate);
      if (!delivery) continue;
      if (p?.cancelled || p?.isCancelled || String(p?.status || '').toLowerCase().includes('cancel')) continue;

      const d = this.dateOnly(delivery);
      let reminderType: 'today' | 'tomorrow' | null = null;
      if (d.getTime() === today.getTime()) reminderType = 'today';
      else if (d.getTime() === tomorrow.getTime()) reminderType = 'tomorrow';
      if (!reminderType) continue;

      const purchaseId = String(p?.id || p?.invoiceNo || 'na');
      const notifId = `purchase_delivery_${purchaseId}_${reminderType}_${todayYmd}`;
      const invoiceNo = p?.invoiceNo || purchaseId;
      const vendorName = p?.vendorName || 'Vendor';
      const deliveryDateStr = d.toLocaleDateString();

      await setDoc(
        doc(this.firestore, `${notificationsPath}/${notifId}`),
        {
          type: 'purchase_delivery_reminder',
          title: reminderType === 'today'
            ? `Purchase delivery due today (#${invoiceNo})`
            : `Purchase delivery due tomorrow (#${invoiceNo})`,
          message: `Vendor: ${vendorName} | Delivery date: ${deliveryDateStr}`,
          purchaseId: p?.id || null,
          isRead: false,
          createdAt: new Date()
        },
        { merge: true }
      );
    }
  }

  viewPurchase(row: any) {
    if (!row?.id) {
      this.toast.show('Invalid purchase selected', 'error');
      return;
    }
    this.router.navigate([`/stores/${this.storeId}/purchase/view`, row.id]);
  }

  openGrn(row: any) {
    if (!row?.id) {
      this.toast.show('Invalid purchase selected', 'error');
      return;
    }
    this.router.navigate([`/stores/${this.storeId}/purchase/grn`, row.id]);
  }

  private currency(n: number) {
    return `₹${(Number(n) || 0).toFixed(2)}`;
  }

  private getPurchasePaidAmount(purchase: any): number {
    if (typeof purchase?.paidAmount === 'number') return purchase.paidAmount;
    if (!Array.isArray(purchase?.payments)) return 0;
    return purchase.payments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0);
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

  private round2(n: number): number {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  private async loadStoreAndVendor(purchase: any): Promise<[any, any]> {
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

    return [storeProfile, vendorData];
  }

  private async buildInvoiceData(
    purchase: any,
    storeProfile: any,
    vendorData: any,
    forGrn: boolean
  ): Promise<PurchaseInvoiceData> {
    const invoiceDate = this.toDate(purchase.invoiceDate) || this.toDate(purchase.createdAt) || new Date();
    const deliveryDate = this.toDate(purchase.deliveryDate) || this.toDate(purchase.expectedDeliveryDate) || undefined;
    const { items: invoiceItems, subtotal: grnSubtotal } = await this.buildInvoiceItemsFromPurchase(purchase);

    const originalSubtotal = Number(purchase.subtotal || 0);
    const originalTax = Number(purchase.tax?.total || 0);
    const originalShipping = Number(purchase.charges?.shipping || 0);
    const originalOther = Number(purchase.charges?.other || 0);
    const originalDiscount = Number(purchase.charges?.discount || 0);

    const hasGrnItems = !!purchase?.grn?.items?.length;

    let subtotal = originalSubtotal;
    let tax = originalTax;
    let shipping = originalShipping;
    let other = originalOther;
    let discount = originalDiscount;

    if (forGrn && hasGrnItems) {
      subtotal = grnSubtotal;
      const ratio = originalSubtotal > 0 ? grnSubtotal / originalSubtotal : 1;
      tax = this.round2(originalTax * ratio);
      shipping = this.round2(originalShipping * ratio);
      other = this.round2(originalOther * ratio);
      discount = this.round2(originalDiscount * ratio);
    }

    const total = this.round2(subtotal + tax + shipping + other - discount);
    const paidAmount = this.getPurchasePaidAmount(purchase);
    const balancePending = Math.max(0, this.round2(total - paidAmount));

    return {
      purchaseId: purchase.id || '',
      invoiceNo: purchase.invoiceNo || purchase.id || '',
      invoiceDate,
      deliveryDate,
      vendor: {
        name: vendorData.name || purchase.vendorName,
        phone: vendorData.phone || '',
        email: vendorData.email || '',
        address: vendorData.address || '',
        gstin: vendorData.gstin || ''
      },
      agent: purchase.agentName ? { name: purchase.agentName } : undefined,
      items: invoiceItems,
      subtotal,
      shipping,
      other,
      discount,
      total,
      storeName: (storeProfile as any)?.brandName || (storeProfile as any)?.companyName || 'Store',
      storeAddress: (storeProfile as any)?.address || '',
      storePhone: (storeProfile as any)?.contactNo || '',
      storeEmail: (storeProfile as any)?.email || '',
      storeGstin: (storeProfile as any)?.gstNo || '',
      storeState: (storeProfile as any)?.state || '',
      storeStateCode: (storeProfile as any)?.stateCode || '',
      paidAmount,
      balancePending
    };
  }

  async downloadInvoice(purchase: any) {
    try {
      this.toast.show('Generating invoice...', 'info');
      const [storeProfile, vendorData] = await this.loadStoreAndVendor(purchase);
      const hasGrn = !!purchase?.grn?.items?.length;
      const invoiceData = await this.buildInvoiceData(purchase, storeProfile, vendorData, hasGrn);

      await this.purchaseInvoiceService.downloadPurchaseInvoice(invoiceData, this.storeId);
      this.toast.show('Invoice downloaded successfully', 'success');
    } catch (error: any) {
      console.error('Error downloading invoice:', error);
      this.toast.show('Failed to download invoice: ' + (error.message || 'Unknown error'), 'error');
    }
  }

  // ================= Email Share Purchase Invoice =================
  createReturn(purchase: any) {
    if (!purchase || !purchase.id) {
      this.toast.show('Purchase not found', 'error');
      return;
    }
    this.router.navigate([`/stores/${this.storeId}/purchase/return/${purchase.id}`]);
  }

  // ================= Barcode labels from purchase (prefer GRN received qty) =================
  async downloadLabelsForPurchase(purchase: any): Promise<void> {
    try {
      // Reuse AddPurchase label builder by mimicking its payload shape
      const hasGrn = !!purchase?.grn?.items?.length;

      let labelSourceItems: any[] = [];
      if (hasGrn) {
        // Build items from GRN received quantities
        labelSourceItems = (purchase.grn.items || []).map((it: any) => ({
          productId: it.productId,
          productName: it.productName,
          sku: it.sku,
          unitCost: it.unitCost,
          sizeQuantities: [{ label: it.sizeLabel, qty: it.receivedQty }]
        }));
      } else {
        // Fallback: ordered quantities
        labelSourceItems = (purchase.items || []).map((it: any) => ({
          productId: it.productId,
          productName: it.productName,
          sku: it.sku,
          unitCost: it.unitCost,
          sizeQuantities: (it.sizeQuantities || []).map((sq: any) => ({ label: sq.label, qty: sq.qty }))
        }));
      }

      // Build a payload compatible with AddPurchaseComponent.buildLabelItemsFromPayload
      const payload: any = {
        vendorName: purchase.vendorName,
        invoiceNo: purchase.invoiceNo,
        invoiceDate: this.toDate(purchase.invoiceDate) || new Date(),
        items: labelSourceItems
      };

      // Inline minimal version of buildLabelItemsFromPayload just for label generation
      type LabelItem = {
        sku: string;
        textTop?: string;
        textMid?: string;
        textBottom?: string;
        price?: number;
      };

      const labelItems: LabelItem[] = [];
      for (const it of payload.items || []) {
        const baseSku = it.sku;
        const unitPrice = Number(it.unitCost) || 0;
        for (const sq of it.sizeQuantities || []) {
          const count = Math.max(Number(sq.qty || 0), 0);
          const sizeComponent =
            sq.label === 'FS' || sq.label === 'Free Size' || sq.label === '' ? '' : sq.label;
          const skuFull = [baseSku, sizeComponent].filter(Boolean).join('-');
          const one: LabelItem = {
            sku: skuFull,
            textTop: undefined,
            textMid: undefined,
            textBottom: skuFull,
            price: unitPrice > 0 ? unitPrice : undefined
          };
          if (count <= 0) continue;
          for (let i = 0; i < count; i++) {
            labelItems.push({ ...one });
          }
        }
      }

      if (!labelItems.length) {
        this.toast.show('No labels to generate for this purchase.', 'info');
        return;
      }

      // Use the same PDF layout as AddPurchase labels (small size, PDF)
      // We recreate only the PDF render part here to avoid coupling to AddPurchase component.
      this.toast.show('Generating barcode labels...', 'info');

      // Load libs
      const ensureLib = (globalName: string, src: string): Promise<void> =>
        new Promise((resolve, reject) => {
          if ((window as any)[globalName]) return resolve();
          const s = document.createElement('script');
          s.src = src;
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error(`Failed to load ${src}`));
          document.head.appendChild(s);
        });

      await ensureLib('JsBarcode', 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
      await ensureLib('jspdf', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');

      const { jsPDF } = (window as any).jspdf;
      const docPdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      const label = { w: 38, h: 21, fBot: 7, barH: 12 };
      const page = { w: 210, h: 297, margin: 6, gap: 3 };
      const innerW = page.w - page.margin * 2;
      const cols = Math.max(1, Math.floor((innerW + page.gap) / (label.w + page.gap)));
      const xStart = page.margin;
      let x = xStart,
        y = page.margin;
      const canvas = document.createElement('canvas');
      const skuRowY = label.h - 5.5;
      const priceRowY = label.h - 2;
      const barcodeAreaHeight = skuRowY - 1;
      const barcodeDrawHeight = Math.min(label.barH, barcodeAreaHeight * 0.9);
      let col = 0;

      for (let i = 0; i < labelItems.length; i++) {
        if (y + label.h + page.margin > page.h) {
          docPdf.addPage();
          y = page.margin;
          x = xStart;
          col = 0;
        }
        const it = labelItems[i];
        docPdf.setDrawColor(225);
        docPdf.setLineWidth(0.2);
        docPdf.roundedRect(x, y, label.w, label.h, 2, 2);
        try {
          const barcodeText = it.sku || 'N/A';
          (window as any).JsBarcode(canvas, barcodeText, {
            format: 'CODE128',
            displayValue: false,
            width: 1.3,
            height: barcodeDrawHeight,
            margin: 0,
            textMargin: 0
          });
          const dataUrl = canvas.toDataURL('image/png');
          const barcodeYCenter = y + barcodeAreaHeight / 2;
          docPdf.addImage(
            dataUrl,
            'PNG',
            x + 2,
            barcodeYCenter - barcodeDrawHeight / 2,
            label.w - 4,
            barcodeDrawHeight,
            undefined,
            'FAST'
          );
        } catch (err) {
          console.warn('Barcode fail', it.sku, err);
        }

        docPdf.setFontSize(label.fBot);
        docPdf.setFont('helvetica', 'bold');
        docPdf.setTextColor(20);
        const skuTxt = it.sku || '';
        const skuTxtWidth = docPdf.getTextWidth(skuTxt);
        docPdf.text(skuTxt, x + label.w / 2 - skuTxtWidth / 2, y + skuRowY);

        const priceNum = typeof it.price === 'number' ? it.price : undefined;
        if (priceNum !== undefined && !Number.isNaN(priceNum) && priceNum > 0) {
          const priceTxt = `₹${priceNum.toFixed(2)}`;
          docPdf.setFontSize(label.fBot - 1);
          docPdf.setFont('helvetica', 'normal');
          docPdf.setTextColor(55);
          const priceTxtWidth = docPdf.getTextWidth(priceTxt);
          docPdf.text(priceTxt, x + label.w / 2 - priceTxtWidth / 2, y + priceRowY);
        }

        col++;
        if (col >= cols) {
          col = 0;
          x = xStart;
          y += label.h + page.gap;
        } else {
          x += label.w + page.gap;
        }
      }

      const fname = `purchase_labels_${purchase.invoiceNo || purchase.id || ''}_${new Date()
        .toISOString()
        .slice(0, 10)}.pdf`;
      docPdf.save(fname);
      this.toast.show('Barcode labels downloaded', 'success');
    } catch (err: any) {
      console.error('Failed to generate labels for purchase', err);
      this.toast.show('Failed to generate labels: ' + (err.message || 'Unknown error'), 'error');
    }
  }

  // ================= Migration: Add Vendor GSTIN to Old Purchases =================
  async migrateGstinToPurchases() {
    if (this.migrating) {
      this.toast.show('Migration already in progress', 'info');
      return;
    }

    try {
      this.migrating = true;
      this.toast.show('Running migration dry-run...', 'info');

      // Step 1: Dry run to see what will be updated
      const dryRunResults = await migratePurchaseGstin(this.firestore, this.storeId, true);
      
      console.log('Dry run results:', dryRunResults);
      
      const message = `Migration Preview:
      
✅ Purchases to update: ${dryRunResults.updated}
⏭️ Purchases to skip: ${dryRunResults.skipped}
❌ Errors: ${dryRunResults.errors}

Skipped purchases are either:
- Already have GSTIN
- Vendor has no GSTIN
- Invalid vendor ID

Do you want to proceed with updating ${dryRunResults.updated} purchases?`;

      if (!confirm(message)) {
        this.migrating = false;
        this.toast.show('Migration cancelled', 'info');
        return;
      }

      // Step 2: Run actual migration
      this.toast.show(`Updating ${dryRunResults.updated} purchases...`, 'info');
      const results = await migratePurchaseGstin(this.firestore, this.storeId, false);
      
      console.log('Migration results:', results);
      
      const successMessage = `Migration Complete!
      
✅ Updated: ${results.updated}
⏭️ Skipped: ${results.skipped}
❌ Errors: ${results.errors}

Your purchases now have vendor GSTIN and will appear in GSTR-2A reports.`;

      alert(successMessage);
      this.toast.show(`Successfully updated ${results.updated} purchases!`, 'success');
      
      // Reload purchases to show updated data
      this.loadPurchases();

    } catch (error: any) {
      console.error('Migration error:', error);
      this.toast.show('Migration failed: ' + (error.message || 'Unknown error'), 'error');
    } finally {
      this.migrating = false;
    }
  }

  async sharePurchaseInvoiceViaEmail(purchase: any) {
    if (!purchase) {
      this.toast.show('Purchase not found', 'error');
      return;
    }

    try {
      this.toast.show('Preparing invoice...', 'info');
      const [storeProfile, vendorData] = await this.loadStoreAndVendor(purchase);

      const vendorEmail = vendorData?.email || purchase.vendorEmail || '';
      if (!vendorEmail) {
        this.toast.show('Vendor email not found. Cannot send invoice via Email.', 'error');
        return;
      }
      const hasGrn = !!purchase?.grn?.items?.length;
      const invoiceData = await this.buildInvoiceData(purchase, storeProfile, vendorData, hasGrn);
      invoiceData.vendor.email = vendorEmail;
      const invoiceDate = invoiceData.invoiceDate;

      // Generate invoice PDF as blob
      const pdfBlob = await this.purchaseInvoiceService.generatePurchaseInvoiceBlob(invoiceData, this.storeId);

      // Convert PDF blob to base64
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(pdfBlob);
      });

      // Prepare email subject and body
      const vendorName = vendorData.name || purchase.vendorName;
      const invoiceNo = purchase.invoiceNo || purchase.id || '';
      const storeName = (storeProfile as any)?.brandName || (storeProfile as any)?.companyName || 'Store';
      
      const emailSubject = `Purchase Invoice - ${invoiceNo} - ${storeName}`;
      const emailBody = `Hello ${vendorName},\n\nPlease find attached the Purchase Invoice for Invoice #${invoiceNo}.\n\nPurchase Details:\n- Invoice Number: ${invoiceNo}\n- Invoice Date: ${invoiceDate.toLocaleDateString()}\n${invoiceData.deliveryDate ? `- Delivery Date: ${invoiceData.deliveryDate.toLocaleDateString()}\n` : ''}- Total Amount: ₹${invoiceData.total.toFixed(2)}\n${purchase.agentName ? `- Agent: ${purchase.agentName}\n` : ''}\nThank you for your business!\n\nBest regards,\n${storeName}`;

      // Call Firebase Function to send email
      const sendEmailFunction = httpsCallable(this.functions, 'sendInvoiceEmail');
      const result = await sendEmailFunction({
        storeId: this.storeId,
        customerEmail: vendorEmail,
        subject: emailSubject,
        body: emailBody,
        pdfBase64: pdfBase64,
        fileName: `Purchase-Invoice-${invoiceNo}.pdf`
      });

      if (result.data && (result.data as any).success) {
        this.toast.show(`✅ Purchase Invoice sent successfully to ${vendorEmail}!`, 'success');
      } else {
        throw new Error('Email sending failed');
      }
    } catch (error: any) {
      console.error('Error sharing purchase invoice via Email:', error);
      const errorMessage = error.message || 'Failed to send purchase invoice via Email. Please try again.';
      this.toast.show(errorMessage, 'error');
    }
  }
}
