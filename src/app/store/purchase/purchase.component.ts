import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, getDocs, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { ToastService } from '../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { PurchaseInvoiceService, PurchaseInvoiceData } from './services/purchase-invoice.service';
import { migratePurchaseGstin } from '../../utils/migrate-purchase-gstin';
import { BarcodeLabelPrintService } from '../settings/barcode-labels/barcode-label-print.service';
import { BarcodeLabelPdfItem } from '../settings/barcode-labels/barcode-label.types';
import { resolvePurchaseInvoiceStore } from '../utils/resolve-purchase-invoice-store';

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
export class PurchaseComponent implements OnInit {
  storeId = '';
  purchases: any[] = [];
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

  get gstinMigrationTableButton() {
    return {
      label: this.migrating ? 'Migrating...' : 'Fix GSTIN Migration',
      icon: this.migrating ? 'bi bi-arrow-repeat spin' : 'bi bi-database-fill-gear',
      class: 'btn-warning',
      requireSelection: false,
      click: () => this.migrateGstinToPurchases(),
      visible: () => true,
    };
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseInvoiceService: PurchaseInvoiceService,
    private functions: Functions,
    private barcodeLabelPrint: BarcodeLabelPrintService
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

  private async loadPurchases() {
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/purchases`);
      const snap = await getDocs(ref);
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.purchases = rows.map((raw: PurchaseDoc) => this.mapRow(raw));
      this.showDeliveryReminders(this.purchases);
      this.computeSummary();
      this.loading = false;
    } catch {
      this.toast.show('Failed to load purchases', 'error');
      this.loading = false;
    }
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

  private async loadStoreAndVendor(purchase: any): Promise<[any, any, any]> {
    const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
    const storeRootRef = doc(this.firestore, `stores/${this.storeId}`);
    const [storeProfileSnap, storeRootSnap] = await Promise.all([
      getDoc(storeProfileRef),
      getDoc(storeRootRef)
    ]);
    const storeProfile = storeProfileSnap.exists() ? storeProfileSnap.data() : {};
    const storeRoot = storeRootSnap.exists() ? storeRootSnap.data() : {};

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

    return [storeProfile, vendorData, storeRoot];
  }

  private async buildInvoiceData(
    purchase: any,
    storeProfile: any,
    vendorData: any,
    storeRoot: any,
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

    const storeFields = resolvePurchaseInvoiceStore(storeProfile, storeRoot);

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
      ...storeFields,
      paidAmount,
      balancePending
    };
  }

  async downloadInvoice(purchase: any) {
    try {
      this.toast.show('Generating invoice...', 'info');
      const [storeProfile, vendorData, storeRoot] = await this.loadStoreAndVendor(purchase);
      const hasGrn = !!purchase?.grn?.items?.length;
      const invoiceData = await this.buildInvoiceData(purchase, storeProfile, vendorData, storeRoot, hasGrn);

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

      const settings = await this.barcodeLabelPrint.getSettings(this.storeId);
      const perUnit = settings.labelsPerUnit;
      const labelItems: BarcodeLabelPdfItem[] = [];
      for (const it of labelSourceItems || []) {
        const baseSku = it.sku;
        const unitPrice = Number(it.unitCost) || 0;
        const productName = String(it.productName || '').trim() || undefined;
        for (const sq of it.sizeQuantities || []) {
          const count = Math.max(Number(sq.qty || 0), 0);
          const sizeComponent =
            sq.label === 'FS' || sq.label === 'Free Size' || sq.label === '' ? '' : String(sq.label || '');
          const skuFull = [baseSku, sizeComponent].filter(Boolean).join('-');
          const one: BarcodeLabelPdfItem = {
            sku: skuFull,
            productName,
            sizeLabel: sizeComponent || undefined,
            price: unitPrice > 0 ? unitPrice : undefined
          };
          if (count <= 0) continue;
          if (perUnit) {
            for (let i = 0; i < count; i++) labelItems.push({ ...one });
          } else {
            labelItems.push({ ...one });
          }
        }
      }

      if (!labelItems.length) {
        this.toast.show('No labels to generate for this purchase.', 'info');
        return;
      }

      this.toast.show('Generating barcode labels...', 'info');
      const fname = `purchase_labels_${purchase.invoiceNo || purchase.id || ''}_${new Date()
        .toISOString()
        .slice(0, 10)}.pdf`;
      await this.barcodeLabelPrint.downloadPdf(this.storeId, labelItems, fname, settings);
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
      const [storeProfile, vendorData, storeRoot] = await this.loadStoreAndVendor(purchase);

      const vendorEmail = vendorData?.email || purchase.vendorEmail || '';
      if (!vendorEmail) {
        this.toast.show('Vendor email not found. Cannot send invoice via Email.', 'error');
        return;
      }
      const hasGrn = !!purchase?.grn?.items?.length;
      const invoiceData = await this.buildInvoiceData(purchase, storeProfile, vendorData, storeRoot, hasGrn);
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
      const storeName = resolvePurchaseInvoiceStore(storeProfile, storeRoot).storeName;
      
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
