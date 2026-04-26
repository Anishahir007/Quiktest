import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Firestore, doc, getDoc, updateDoc, Timestamp } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { PurchaseInvoiceService, PurchaseInvoiceData } from '../services/purchase-invoice.service';
import { RouterModule } from '@angular/router';
import { resolvePurchaseInvoiceStore } from '../../utils/resolve-purchase-invoice-store';
import { WithholdingTaxService } from '../../payment-ledgers/withholding-tax.service';

export type ViewPurchaseLine = {
  productId: string;
  variantId?: string;
  productName: string;
  sku: string;
  sizeLabel: string;
  orderedQty: number;
  receivedQty: number;
  rejectedQty: number;
  pendingQty: number;
  unitCost: number;
  lineTotal: number;
};

@Component({
  selector: 'app-view-purchase',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, RouterModule, FormsModule],
  templateUrl: './view-purchase.component.html',
  styleUrls: ['./view-purchase.component.css']
})
export class ViewPurchaseComponent implements OnInit {
  storeId = '';
  purchaseId = '';
  purchase: any = null;
  viewLines: ViewPurchaseLine[] = [];
  loading = true;

  totalOrdered = 0;
  totalReceived = 0;
  totalRejected = 0;
  totalPending = 0;

  newPayment = {
    amount: 0,
    mode: '',
    transactionId: '',
    tdsEnabled: false,
    tdsInputMode: 'percent' as 'percent' | 'amount',
    tdsRatePercent: 0,
    tdsAmount: 0
  };
  savingPayment = false;

  /** Shown on purchase order PDF (Supplier ref, despatch, destination, etc.) */
  poPdfFields = {
    invoiceNo: '',
    supplierRef: '',
    otherReference: '',
    despatchThrough: '',
    destination: '',
    termsOfDelivery: ''
  };
  savingPoFields = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private purchaseInvoiceService: PurchaseInvoiceService,
    private withholdingTaxService: WithholdingTaxService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.purchaseId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.purchaseId) {
      this.toast.show('Invalid purchase ID', 'error');
      this.loading = false;
      return;
    }
    await this.loadPurchase();
  }

  private async loadPurchase(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('Purchase not found', 'error');
        this.router.navigate([`/stores/${this.storeId}/purchase`]);
        return;
      }
      const data = snap.data() as any;
      this.purchase = { id: snap.id, ...data };
      this.poPdfFields = {
        invoiceNo: String(data?.manualInvoiceNo ?? data?.invoiceNo ?? '').trim(),
        supplierRef: String(data?.supplierRef ?? '').trim(),
        otherReference: String(data?.otherReference ?? '').trim(),
        despatchThrough: String(data?.despatchThrough ?? '').trim(),
        destination: String(data?.destination ?? '').trim(),
        termsOfDelivery: String(data?.termsOfDelivery ?? '').trim()
      };
      this.purchase.payments = Array.isArray(data?.payments) ? data.payments : [];
      this.purchase.paidAmount = typeof data?.paidAmount === 'number' ? data.paidAmount : this.computePaidFromPayments(this.purchase.payments);
      this.buildViewLines();
      this.computeTotals();
    } catch (e: any) {
      console.error(e);
      this.toast.show('Failed to load purchase', 'error');
      this.router.navigate([`/stores/${this.storeId}/purchase`]);
    } finally {
      this.loading = false;
    }
  }

  private buildViewLines(): void {
    const data = this.purchase;
    const grnItemsByKey = new Map<string, { receivedQty: number; rejectedQty: number }>();
    if (data?.grn?.items?.length) {
      (data.grn.items as any[]).forEach((gi: any) => {
        const key = `${gi.productId}|${gi.variantId || ''}|${gi.sizeLabel || ''}`;
        grnItemsByKey.set(key, {
          receivedQty: Number(gi.receivedQty || 0),
          rejectedQty: Number(gi.rejectedQty || 0)
        });
      });
    }
    const lines: ViewPurchaseLine[] = [];
    (data?.items || []).forEach((it: any) => {
      (it.sizeQuantities || []).forEach((sq: any) => {
        const ordered = Number(sq.qty || 0);
        if (ordered <= 0) return;
        const key = `${it.productId}|${it.variantId || ''}|${sq.label || ''}`;
        const grn = grnItemsByKey.get(key);
        const receivedQty = grn?.receivedQty ?? 0;
        const rejectedQty = grn?.rejectedQty ?? 0;
        const pendingQty = Math.max(0, ordered - receivedQty - rejectedQty);
        const unitCost = Number(it.unitCost || 0);
        const lineTotal = (receivedQty || ordered) * unitCost;
        lines.push({
          productId: it.productId,
          variantId: it.variantId ? String(it.variantId) : '',
          productName: it.productName,
          sku: it.sku || '',
          sizeLabel: sq.label || '',
          orderedQty: ordered,
          receivedQty,
          rejectedQty,
          pendingQty,
          unitCost,
          lineTotal
        });
      });
    });
    this.viewLines = lines;
  }

  private computeTotals(): void {
    this.totalOrdered = this.viewLines.reduce((s, r) => s + r.orderedQty, 0);
    this.totalReceived = this.viewLines.reduce((s, r) => s + r.receivedQty, 0);
    this.totalRejected = this.viewLines.reduce((s, r) => s + r.rejectedQty, 0);
    this.totalPending = this.viewLines.reduce((s, r) => s + r.pendingQty, 0);
  }

  private computePaidFromPayments(payments: any[]): number {
    if (!Array.isArray(payments)) return 0;
    return payments.reduce((s, p) => s + Number(p?.amount || 0), 0);
  }

  get purchaseTotal(): number {
    return Number(this.purchase?.total ?? this.purchase?.subtotal ?? 0);
  }

  get paidAmount(): number {
    return Number(this.purchase?.paidAmount ?? this.computePaidFromPayments(this.purchase?.payments ?? []));
  }

  get balancePending(): number {
    return Math.max(0, this.purchaseTotal - this.paidAmount);
  }

  get payments(): any[] {
    return Array.isArray(this.purchase?.payments) ? this.purchase.payments : [];
  }

  get paymentTdsPreview(): { tdsAmount: number; netPayable: number } {
    const mode = this.newPayment.tdsInputMode === 'amount' ? 'amount' : 'percent';
    const c = this.withholdingTaxService.compute({
      partyType: 'vendor',
      grossAmount: this.newPayment.amount,
      enabled: this.newPayment.tdsEnabled === true,
      ratePercent: mode === 'percent' ? this.newPayment.tdsRatePercent : 0,
      amount: mode === 'amount' ? this.newPayment.tdsAmount : 0,
      note: '',
      referenceId: this.purchaseId,
      referenceType: 'purchase-view-payment'
    });
    return { tdsAmount: c.taxAmount, netPayable: c.netPayable };
  }

  async recordPayment(): Promise<void> {
    const { amount, mode } = this.newPayment;
    if (!amount || amount <= 0 || !mode) {
      this.toast.show('Enter amount and payment mode', 'error');
      return;
    }
    const pending = this.balancePending;
    if (amount > pending) {
      this.toast.show(`Amount cannot exceed pending ₹${pending.toFixed(2)}`, 'error');
      return;
    }
    this.savingPayment = true;
    try {
      const entry = {
        amount: Number(amount),
        grossAmount: Number(amount),
        netPayable: this.paymentTdsPreview.netPayable,
        mode: mode.trim(),
        transactionId: (this.newPayment.transactionId || '').trim(),
        tdsEnabled: this.newPayment.tdsEnabled === true,
        tdsInputMode: this.newPayment.tdsInputMode,
        tdsRatePercent: this.newPayment.tdsInputMode === 'percent'
          ? this.withholdingTaxService.percent(this.newPayment.tdsRatePercent)
          : this.withholdingTaxService.percent(
              Number(amount) > 0 ? (this.paymentTdsPreview.tdsAmount / Number(amount)) * 100 : 0
            ),
        tdsAmount: this.paymentTdsPreview.tdsAmount,
        withholdingTax: this.withholdingTaxService.compute({
          partyType: 'vendor',
          grossAmount: amount,
          enabled: this.newPayment.tdsEnabled === true,
          ratePercent: this.newPayment.tdsInputMode === 'percent' ? this.newPayment.tdsRatePercent : 0,
          amount: this.newPayment.tdsInputMode === 'amount' ? this.newPayment.tdsAmount : 0,
          note: '',
          referenceId: this.purchaseId,
          referenceType: 'purchase-view-payment'
        }),
        createdAt: Timestamp.now()
      };
      const updatedPayments = [...this.payments, entry];
      const paidAmount = this.computePaidFromPayments(updatedPayments);
      const ref = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      await updateDoc(ref, { payments: updatedPayments, paidAmount });
      this.purchase.payments = updatedPayments;
      this.purchase.paidAmount = paidAmount;
      this.newPayment = {
        amount: 0,
        mode: '',
        transactionId: '',
        tdsEnabled: false,
        tdsInputMode: 'percent',
        tdsRatePercent: 0,
        tdsAmount: 0
      };
      this.toast.show('Payment recorded', 'success');
    } catch (e: any) {
      console.error(e);
      this.toast.show('Failed to record payment', 'error');
    } finally {
      this.savingPayment = false;
    }
  }

  get receiveStatus(): string {
    if (this.totalReceived <= 0 && this.totalRejected <= 0) return 'Pending';
    if (this.totalPending <= 0) return 'Complete';
    return 'Partial Received';
  }

  get grnReceivedAt(): Date | null {
    const createdAt = this.purchase?.grn?.createdAt;
    if (!createdAt) return null;
    try {
      return createdAt?.toDate ? createdAt.toDate() : new Date(createdAt);
    } catch {
      return null;
    }
  }

  get grnBatches(): any[] {
    return Array.isArray(this.purchase?.grn?.batches) ? this.purchase.grn.batches : [];
  }

  getBatchReceivedQty(batch: any): number {
    return (batch?.items || []).reduce(
      (s: number, it: any) => s + Number(it?.receivedQty || it?.quantity || 0),
      0
    );
  }

  formatDate(v: any): string {
    if (!v) return '—';
    try {
      const d = v?.toDate ? v.toDate() : new Date(v);
      return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '—';
    }
  }

  currency(n: number): string {
    return `₹${(Number(n) || 0).toFixed(2)}`;
  }

  private poReferenceFieldsForPdf(): Pick<
    PurchaseInvoiceData,
    'supplierRef' | 'otherReference' | 'despatchThrough' | 'destination' | 'termsOfDelivery'
  > {
    const t = (v: string) => (v ?? '').trim();
    return {
      supplierRef: t(this.poPdfFields.supplierRef) || undefined,
      otherReference: t(this.poPdfFields.otherReference) || undefined,
      despatchThrough: t(this.poPdfFields.despatchThrough) || undefined,
      destination: t(this.poPdfFields.destination) || undefined,
      termsOfDelivery: t(this.poPdfFields.termsOfDelivery) || undefined
    };
  }

  async savePoPdfFields(): Promise<void> {
    if (!this.purchaseId) return;
    this.savingPoFields = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/purchases/${this.purchaseId}`);
      const payload = {
        manualInvoiceNo: this.poPdfFields.invoiceNo.trim(),
        supplierRef: this.poPdfFields.supplierRef.trim(),
        otherReference: this.poPdfFields.otherReference.trim(),
        despatchThrough: this.poPdfFields.despatchThrough.trim(),
        destination: this.poPdfFields.destination.trim(),
        termsOfDelivery: this.poPdfFields.termsOfDelivery.trim()
      };
      await updateDoc(ref, payload);
      Object.assign(this.purchase, payload);
      this.toast.show('PO PDF details saved', 'success');
    } catch (e: any) {
      console.error(e);
      this.toast.show('Failed to save PO details', 'error');
    } finally {
      this.savingPoFields = false;
    }
  }

  goBack(): void {
    this.router.navigate([`/stores/${this.storeId}/purchase`]);
  }

  openGrn(): void {
    this.router.navigate([`/stores/${this.storeId}/purchase/grn/${this.purchaseId}`]);
  }

  openEdit(): void {
    this.router.navigate([`/stores/${this.storeId}/purchase/add/${this.purchaseId}`]);
  }

  createReturn(): void {
    this.router.navigate([`/stores/${this.storeId}/purchase/return/${this.purchaseId}`]);
  }

  /**
   * Pick list titles like "Product — Red" (em/en dash only). Do not split on ASCII `-`
   * or words like "A-Line" become a fake color.
   */
  private parseColorFromProductName(productName: string): string {
    const pn = String(productName || '').trim();
    if (!pn) return '';
    const parts = pn.split(/\s*[—–]\s*/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const last = parts[parts.length - 1];
      if (last.length > 0 && last.length <= 64) return last;
    }
    return '';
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

  private resolveColorFromVariant(
    product: Record<string, unknown> | null,
    variantId: string
  ): string {
    if (!product || !variantId) return '';
    const vid = String(variantId).trim();
    const cvs = product['colorVariants'];
    if (!Array.isArray(cvs)) return '';
    const byId = cvs.find(
      (c: { id?: string; color?: string }) => String(c?.id || '').trim() === vid
    ) as { color?: string } | undefined;
    if (byId?.color) return String(byId.color).trim();
    if (vid.startsWith('cv-')) {
      const idx = parseInt(vid.slice(3), 10);
      if (!Number.isNaN(idx) && cvs[idx]) {
        const c = cvs[idx] as { color?: string };
        return String(c?.color || '').trim();
      }
    }
    return '';
  }

  /** Single-color products use `color`; multi-color uses colorVariants[variantId]. */
  private resolveColorFromProductDoc(
    product: Record<string, unknown> | null,
    variantId: string
  ): string {
    if (!product) return '';
    const useCv = !!product['useColorVariants'];
    const vid = String(variantId || '').trim();
    if (useCv && vid) {
      const fromV = this.resolveColorFromVariant(product, vid);
      if (fromV) return fromV;
    }
    return String(product['color'] || '').trim();
  }

  private async resolveLineColorForPdf(
    it: Record<string, unknown>,
    cache: Map<string, Record<string, unknown> | null>
  ): Promise<string> {
    let color = String(it['colorName'] || '').trim();
    if (color) return color;
    const pid = String(it['productId'] || '');
    if (pid) {
      const p = await this.getProductDocForInvoice(pid, cache);
      color = this.resolveColorFromProductDoc(
        p,
        String(it['variantId'] || '').trim()
      );
      if (color) return color;
    }
    return this.parseColorFromProductName(String(it['productName'] || ''));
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

  async downloadInvoice(): Promise<void> {
    if (!this.purchase) return;
    try {
      this.toast.show('Generating invoice...', 'info');
      const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeRootRef = doc(this.firestore, `stores/${this.storeId}`);
      const [storeProfileSnap, storeRootSnap] = await Promise.all([
        getDoc(storeProfileRef),
        getDoc(storeRootRef)
      ]);
      const storeProfile = storeProfileSnap.exists() ? storeProfileSnap.data() : {};
      const storeRoot = storeRootSnap.exists() ? storeRootSnap.data() : {};
      const storeFields = resolvePurchaseInvoiceStore(
        storeProfile as Record<string, unknown>,
        storeRoot as Record<string, unknown>
      );
      let vendorData: any = { name: this.purchase.vendorName };
      if (this.purchase.vendorId) {
        const vendorRef = doc(this.firestore, `stores/${this.storeId}/vendors/${this.purchase.vendorId}`);
        const vendorSnap = await getDoc(vendorRef);
        if (vendorSnap.exists()) vendorData = vendorSnap.data();
      }
      const productCache = new Map<string, Record<string, unknown> | null>();
      const hasAnyReceivedQty = this.viewLines.some((l) => Number(l.receivedQty || 0) > 0);
      const invoiceItems: PurchaseInvoiceData['items'] = (
        await Promise.all(
          this.viewLines.map(async (l) => {
            const qty = hasAnyReceivedQty ? Number(l.receivedQty || 0) : Number(l.orderedQty || 0);
            if (qty <= 0) return null;
            const row = {
              productId: l.productId,
              variantId: l.variantId || '',
              productName: l.productName
            } as Record<string, unknown>;
            const imageUrl = await this.resolveLineImageForPdf(row, productCache);
            return {
              name: l.productName,
              sku: l.sku,
              size: l.sizeLabel,
              quantity: qty,
              unitPrice: l.unitCost,
              total: qty * l.unitCost,
              ...(imageUrl ? { imageUrl } : {})
            };
          })
        )
      ).filter((x): x is NonNullable<typeof x> => x != null);
      if (!invoiceItems.length) {
        this.toast.show('No quantity available for invoice', 'error');
        return;
      }
      const subtotal = invoiceItems.reduce((s: number, it: any) => s + it.total, 0);
      const invDate = this.purchase.invoiceDate?.toDate ? this.purchase.invoiceDate.toDate() : new Date(this.purchase.invoiceDate || Date.now());
      const expDel = this.purchase.expectedDeliveryDate?.toDate
        ? this.purchase.expectedDeliveryDate.toDate()
        : this.purchase.expectedDeliveryDate
          ? new Date(this.purchase.expectedDeliveryDate)
          : undefined;
      const rawItems = this.purchase.items || [];
      const purchaseLines: NonNullable<PurchaseInvoiceData['purchaseLines']> = [];
      for (const it of rawItems) {
        const row = it as Record<string, unknown>;
        const colorName = await this.resolveLineColorForPdf(row, productCache);
        const imageUrl = await this.resolveLineImageForPdf(row, productCache);
        purchaseLines.push({
          productId: String(row['productId'] || ''),
          variantId: String(row['variantId'] || ''),
          productName: String(row['productName'] || ''),
          sku: String(row['sku'] || ''),
          colorName,
          unitCost: Number(row['unitCost'] || 0),
          sizeQuantities: Array.isArray(row['sizeQuantities'])
            ? (row['sizeQuantities'] as any[]).map((s: any) => ({
                label: s.label,
                qty: Number(s.qty || 0)
              }))
            : [],
          lineTotal: Number(row['lineTotal'] || 0),
          ...(imageUrl ? { imageUrl } : {})
        });
      }

      const storedTotal = Number(this.purchase.total);
      const computedTotal =
        subtotal +
        Number(this.purchase.charges?.shipping || 0) +
        Number(this.purchase.charges?.other || 0) -
        Number(this.purchase.charges?.discount || 0);
      const taxObj = this.purchase.tax || {};
      const manualInvoiceNo = this.poPdfFields.invoiceNo.trim();

      const invoiceData: PurchaseInvoiceData = {
        purchaseId: this.purchaseId,
        invoiceNo: manualInvoiceNo || this.purchase.grn?.invoiceNo || this.purchase.invoiceNo || this.purchaseId,
        invoiceDate: invDate,
        deliveryDate: expDel,
        expectedDeliveryDate: expDel,
        notes: this.purchase.notes || '',
        vendor: {
          name: vendorData.name || this.purchase.vendorName,
          phone: vendorData.phone || '',
          email: vendorData.email || '',
          address: vendorData.address || '',
          gstin: vendorData.gstin || '',
          state: vendorData.state || '',
          stateCode: vendorData.stateCode || ''
        },
        agent: this.purchase.agentName ? { name: this.purchase.agentName } : undefined,
        items: invoiceItems,
        purchaseLines,
        subtotal,
        shipping: Number(this.purchase.charges?.shipping || 0),
        other: Number(this.purchase.charges?.other || 0),
        discount: Number(this.purchase.charges?.discount || 0),
        total: storedTotal > 0 ? storedTotal : computedTotal,
        tax: {
          cgst: Number(taxObj.cgst || 0),
          sgst: Number(taxObj.sgst || 0),
          igst: Number(taxObj.igst || 0),
          total: Number(taxObj.total || 0)
        },
        ...storeFields,
        paidAmount: this.paidAmount,
        balancePending: this.balancePending,
        ...this.poReferenceFieldsForPdf()
      };
      await this.purchaseInvoiceService.downloadPurchaseInvoice(invoiceData, this.storeId);
      this.toast.show('Purchase order PDF downloaded', 'success');
    } catch (err: any) {
      console.error(err);
      this.toast.show('Failed to download invoice', 'error');
    }
  }

  async downloadBatchInvoice(batch: any): Promise<void> {
    if (!this.purchase || !batch) return;
    try {
      this.toast.show('Generating GRN invoice...', 'info');
      const storeProfileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const storeRootRef = doc(this.firestore, `stores/${this.storeId}`);
      const [storeProfileSnap, storeRootSnap] = await Promise.all([
        getDoc(storeProfileRef),
        getDoc(storeRootRef)
      ]);
      const storeProfile = storeProfileSnap.exists() ? storeProfileSnap.data() : {};
      const storeRoot = storeRootSnap.exists() ? storeRootSnap.data() : {};
      const storeFields = resolvePurchaseInvoiceStore(
        storeProfile as Record<string, unknown>,
        storeRoot as Record<string, unknown>
      );
      let vendorData: any = { name: this.purchase.vendorName };
      if (this.purchase.vendorId) {
        const vendorRef = doc(this.firestore, `stores/${this.storeId}/vendors/${this.purchase.vendorId}`);
        const vendorSnap = await getDoc(vendorRef);
        if (vendorSnap.exists()) vendorData = vendorSnap.data();
      }

      const batchCache = new Map<string, Record<string, unknown> | null>();
      const invoiceItems = (
        await Promise.all(
          (batch.items || []).map(async (it: any) => {
            const quantity = Number(it.receivedQty || 0);
            if (quantity <= 0) return null;
            const row = it as Record<string, unknown>;
            const imageUrl = await this.resolveLineImageForPdf(row, batchCache);
            return {
              name: it.productName,
              sku: it.sku || '',
              size: it.sizeLabel || '',
              quantity,
              unitPrice: Number(it.unitCost || 0),
              total: Number(it.lineTotal || quantity * Number(it.unitCost || 0)),
              ...(imageUrl ? { imageUrl } : {})
            };
          })
        )
      ).filter((x): x is NonNullable<typeof x> => x != null);

      const subtotal = batch.subtotal ?? invoiceItems.reduce((s: number, it: any) => s + it.total, 0);
      const invDate = batch.createdAt?.toDate ? batch.createdAt.toDate() : new Date(batch.createdAt || this.purchase.invoiceDate || Date.now());

      const totalWithTax = batch.total ?? subtotal;

      const paidAmount = this.paidAmount;
      const balancePending = Math.max(0, this.purchaseTotal - paidAmount);

      const plFromBatch: NonNullable<PurchaseInvoiceData['purchaseLines']> = [];
      for (const it of batch.items || []) {
        const row = it as Record<string, unknown>;
        const colorName = await this.resolveLineColorForPdf(row, batchCache);
        const imageUrl = await this.resolveLineImageForPdf(row, batchCache);
        plFromBatch.push({
          productId: String(row['productId'] || ''),
          variantId: String(row['variantId'] || ''),
          productName: String(row['productName'] || ''),
          sku: String(row['sku'] || ''),
          colorName,
          unitCost: Number(row['unitCost'] || 0),
          sizeQuantities: [
            { label: String(row['sizeLabel'] || 'Qty'), qty: Number(row['receivedQty'] || 0) }
          ],
          lineTotal: Number(row['lineTotal'] || 0),
          ...(imageUrl ? { imageUrl } : {})
        });
      }

      const invoiceData: PurchaseInvoiceData = {
        purchaseId: this.purchaseId,
        invoiceNo: this.poPdfFields.invoiceNo.trim() || batch.invoiceNo || this.purchase.grn?.invoiceNo || this.purchase.invoiceNo || this.purchaseId,
        invoiceDate: invDate,
        vendor: {
          name: vendorData.name || this.purchase.vendorName,
          phone: vendorData.phone || '',
          email: vendorData.email || '',
          address: vendorData.address || '',
          gstin: vendorData.gstin || '',
          state: vendorData.state || '',
          stateCode: vendorData.stateCode || ''
        },
        agent: this.purchase.agentName ? { name: this.purchase.agentName } : undefined,
        items: invoiceItems,
        purchaseLines: plFromBatch,
        subtotal,
        shipping: 0,
        other: 0,
        discount: 0,
        total: totalWithTax,
        tax: {
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: Number(batch.taxTotal || 0)
        },
        ...storeFields,
        paidAmount,
        balancePending,
        ...this.poReferenceFieldsForPdf()
      };

      await this.purchaseInvoiceService.downloadPurchaseInvoice(invoiceData, this.storeId);
      this.toast.show('GRN invoice downloaded', 'success');
    } catch (err: any) {
      console.error(err);
      this.toast.show('Failed to download GRN invoice', 'error');
    }
  }
}
