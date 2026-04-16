import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  doc,
  getDoc,
  deleteDoc,
} from '@angular/fire/firestore';
import { InvoiceService, InvoiceData } from '../../../pos-manufacture/services/invoice.service';
import { AuthService } from '../../../../services/auth.service';
import { normalizeStoreUserRole } from '../../../payment-approvals/payment-approvals-role.guard';
import { getGstRate } from '../../../../utils/gst-slab.util';

@Component({
  selector: 'app-draft-orders',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './draft-orders.component.html',
  styleUrls: ['./draft-orders.component.css'],
})
export class DraftOrdersComponent implements OnInit {
  storeId = '';
  drafts: Array<{
    id: string;
    orderNumber: string;
    salesOrderNumber: number | null;
    customerName: string;
    total: number;
    paidAmount: number;
    balance: number;
    paymentStatus: string;
    createdAt: any;
    itemCount: number;
  }> = [];
  loading = true;
  deletingId: string | null = null;
  downloadingId: string | null = null;
  currentUserRoleResolved = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private invoiceService: InvoiceService,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    await this.loadCurrentUserRoleContext();
    this.loadDrafts();
  }

  /** All store users can resume/delete draft orders from this page. */
  get canManageDraftOrders(): boolean {
    return true;
  }

  /** Delete draft remains accounts roles only. */
  get canDeleteDraft(): boolean {
    const r = this.currentUserRoleResolved;
    return (
      r === 'admin' ||
      r === 'store admin' ||
      r === 'account manager' ||
      r === 'accounts manager' ||
      r === 'account executive' ||
      r === 'accounts executive' ||
      r === 'accounts'
    );
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      let resolved = await this.authService.getCurrentUserRole();
      if (uid && this.storeId) {
        const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${uid}`);
        const storeUserSnap = await getDoc(storeUserRef);
        if (storeUserSnap.exists()) {
          const d: any = storeUserSnap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRoleResolved = normalizeStoreUserRole(resolved);
    } catch {
      this.currentUserRoleResolved = '';
    }
  }

  async loadDrafts(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      const q = query(ref, orderBy('createdAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      this.drafts = snap.docs.map((d) => {
        const data = d.data() as any;
        const first = (data.firstName || '').trim();
        const last = (data.lastName || '').trim();
        const customerName = [first, last].filter(Boolean).join(' ') || (data.phone || '—') || 'Guest';
        const items = Array.isArray(data.items) ? data.items : [];
        const total = Number(data.total) || 0;
        const paidFromEntries = Array.isArray(data.payments)
          ? data.payments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0)
          : 0;
        const paid = Number(data.paidAmount);
        const paidAmount = Math.max(Number.isFinite(paid) ? paid : 0, Number(paidFromEntries || 0));
        const bal = Number(data.balance);
        const balance = Number.isFinite(bal) ? bal : Math.max(0, total - paidAmount);
        const so = Number(data.salesOrderNumber);
        return {
          id: d.id,
          orderNumber: data.orderNumber || d.id.slice(0, 8),
          salesOrderNumber: Number.isFinite(so) && so > 0 ? so : null,
          customerName,
          total,
          paidAmount,
          balance,
          paymentStatus: String(data.paymentStatus || 'draft'),
          createdAt: data.createdAt,
          itemCount: items.length,
        };
      });
    } catch (e) {
      console.error(e);
      this.drafts = [];
    } finally {
      this.loading = false;
    }
  }

  formatDate(createdAt: any): string {
    if (!createdAt) return '—';
    try {
      const date = createdAt?.toDate?.() ?? new Date(createdAt);
      return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '—';
    }
  }

  editInPos(draftId: string): void {
    if (!this.canManageDraftOrders) return;
    this.router.navigate(['/stores', this.storeId, 'pos'], { queryParams: { draftId, mode: 'edit' } });
  }

  openDraftView(draftId: string): void {
    if (!this.storeId || !draftId) return;
    this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', draftId]);
  }

  /**
   * GST vs non-GST invoice settings (`settings/invoices`) — same as POS / view-order.
   */
  private resolveDraftInvoiceFormat(raw: unknown): 'format1' | 'format3' {
    const s = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (s === 'format3' || s === 'non-gst' || s === 'nongst') return 'format3';
    return 'format1';
  }

  /** Leading segment of POS `selectedSize` / option label: `"black · Set S–L"` → `black`. */
  private colorFromDraftSelectedLabel(item: any): string {
    const label = String(item?.selectedSize || '').trim();
    if (!label) return '';
    const parts = label.split(/\s*·\s*/);
    const head = parts.length >= 2 ? parts[0].trim() : '';
    if (head && !/^set\b/i.test(head)) return head;
    return '';
  }

  /** Same rules as `pos-manufacture` `resolvePosInvoiceItemColor` (incl. `cvset:` set lines). */
  private resolveDraftLineColor(item: any, meta: any): string {
    const direct = String(item?.color || item?.colorName || '').trim();
    if (direct) return direct;

    const fromLabel = this.colorFromDraftSelectedLabel(item);
    if (fromLabel) return fromLabel;

    let vid = String(item?.variantId || '').trim();
    if (!vid && item?.selectedOptionId) {
      const so = String(item.selectedOptionId);
      let m = so.match(/^cvset:([^:]+):/);
      if (m) vid = m[1];
      if (!vid) {
        m = so.match(/^cv:([^:]+):/);
        if (m) vid = m[1];
      }
    }
    if (vid && meta?.useColorVariants && Array.isArray(meta.colorVariants)) {
      const v = meta.colorVariants.find((x: any) => String(x?.id) === vid);
      if (v) {
        return String(v.colorName || v.name || v.label || v.color || '').trim();
      }
    }
    if (meta && !meta.useColorVariants && String(meta.color || '').trim()) {
      return String(meta.color).trim();
    }
    return '';
  }

  /** Align draft lines with `mapOrderItemsToInvoicePayload` / POS invoice (color, set grid, GST rate). */
  private mapDraftItemsToInvoicePayload(
    rawItems: any[],
    productMap: Record<string, any>,
    format: 'format1' | 'format3'
  ): InvoiceData['items'] {
    return rawItems.map((item) => {
      const setSizes: string[] = Array.isArray(item.selectedSizes)
        ? item.selectedSizes.map((s: any) => String(s).trim()).filter(Boolean)
        : [];
      const isSetItem = !!item.isSet || setSizes.length > 1;
      let pieceCount = Number(item.pieceCount) || 1;
      if (pieceCount <= 1 && setSizes.length > 1) pieceCount = setSizes.length;
      const pid = String(item.productId || item.id || '').trim();
      const meta = productMap[pid];
      const basePrice = Number(meta?.price ?? item.unitPrice ?? 0) || 0;
      const taxRate = format === 'format1' ? getGstRate(basePrice, pieceCount) * 100 : 0;
      const color = this.resolveDraftLineColor(item, meta);
      const metaSku = String(meta?.sku || '').trim();
      const lineSizes = setSizes.length ? setSizes : undefined;
      return {
        name: item.name || 'Item',
        sku: String(item.sku || item.skuBase || item.article || '').trim() || metaSku || '',
        color,
        size: item.selectedSize || (setSizes.length ? setSizes.join(', ') : ''),
        sizes: lineSizes,
        selectedSetSizes: lineSizes,
        isSet: isSetItem,
        pieceCount,
        sizeQuantities: Array.isArray(item.sizeQuantities) ? item.sizeQuantities : undefined,
        hsn: item.hsn || '621142',
        quantity: Number(item.quantity) || 0,
        unitPrice: Number(item.unitPrice) || 0,
        total: Number(item.total) || 0,
        taxRate,
      };
    });
  }

  private buildDraftInvoiceCustomer(data: any, customerName: string): InvoiceData['customer'] {
    const shipName = customerName || 'Guest';
    const receiverGst = String(data.gstin || '').trim();
    const shipTo = {
      name: shipName,
      phone: String(data.phone || ''),
      email: String(data.email || ''),
      address: String(data.address || ''),
      city: String(data.city || ''),
      state: String(data.state || ''),
      pin: String(data.pin || ''),
      gstin: receiverGst,
    };
    const ba = data.billingAddress;
    const useBilling =
      ba &&
      typeof ba === 'object' &&
      (String(ba.firstName || '').trim() ||
        String(ba.lastName || '').trim() ||
        String(ba.address || '').trim() ||
        String(ba.gstin || '').trim());
    const billFirst = useBilling
      ? String(ba.firstName || data.firstName || '').trim()
      : String(data.firstName || '').trim();
    const billLast = useBilling
      ? String(ba.lastName || data.lastName || '').trim()
      : String(data.lastName || '').trim();
    const billName = (`${billFirst} ${billLast}`.trim() || shipName).toString().trim();
    const billTo = {
      name: billName,
      phone: String(useBilling ? ba.phone || data.phone || '' : data.phone || ''),
      email: String(useBilling ? ba.email || data.email || '' : data.email || ''),
      address: String(useBilling ? ba.address || data.address || '' : data.address || ''),
      city: String(useBilling ? ba.city || data.city || '' : data.city || ''),
      state: String(useBilling ? ba.state || data.state || '' : data.state || ''),
      pin: String(useBilling ? ba.pin || data.pin || '' : data.pin || ''),
      gstin: String(useBilling ? (ba.gstin || '').trim() || receiverGst : receiverGst),
    };
    const c: InvoiceData['customer'] = {
      name: shipTo.name,
      phone: shipTo.phone,
      email: shipTo.email,
      address: shipTo.address,
      city: shipTo.city,
      state: shipTo.state,
      pin: shipTo.pin,
      gstin: billTo.gstin,
      billTo,
      shipTo,
    };
    const agentName = String(data.agentName || '').trim();
    if (agentName) (c as any).agentName = agentName;
    return c;
  }

  async deleteDraft(draftId: string): Promise<void> {
    if (!this.canDeleteDraft) return;
    if (!this.storeId) return;
    this.deletingId = draftId;
    try {
      await deleteDoc(doc(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}`));
      this.drafts = this.drafts.filter((d) => d.id !== draftId);
    } catch (e) {
      console.error(e);
    } finally {
      this.deletingId = null;
    }
  }

  async downloadDraftInvoice(draftId: string): Promise<void> {
    if (!this.storeId) return;
    if (this.downloadingId === draftId) return;
    this.downloadingId = draftId;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}`);
      const draftSnap = await getDoc(draftRef);
      if (!draftSnap.exists()) {
        return;
      }
      const data = draftSnap.data() as any;
      const items = Array.isArray(data.items) ? data.items : [];
      const customerName = `${(data.firstName || '').trim()} ${(data.lastName || '').trim()}`.trim() || 'Guest';
      const tax = data.tax && typeof data.tax === 'object' ? data.tax : { cgst: 0, sgst: 0, igst: 0, total: data.tax ?? 0 };
      const orderNumber = data.orderNumber || draftId.slice(0, 8);
      const createdAt = data.createdAt?.toDate?.() ?? new Date(data.createdAt || Date.now());

      let storeProfile: any = null;
      let storeCustomisation: any = null;
      let storeDoc: any = null;
      try {
        const profileSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/profile`));
        if (profileSnap.exists()) storeProfile = profileSnap.data();
        const customSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/customisation`));
        if (customSnap.exists()) storeCustomisation = customSnap.data();
        const storeSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}`));
        if (storeSnap.exists()) storeDoc = storeSnap.data();
      } catch (_) {}

      const productIds: string[] = [
        ...new Set<string>(
          items
            .map((i: any) => String(i?.productId || i?.id || '').trim())
            .filter((id: string): id is string => id.length > 0)
        ),
      ];
      const productMap: Record<string, any> = {};
      await Promise.all(
        productIds.map(async (pid: string) => {
          try {
            const ps = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${pid}`));
            if (ps.exists()) productMap[pid] = ps.data();
          } catch {
            /* skip */
          }
        })
      );

      const format = this.resolveDraftInvoiceFormat(data.invoiceFormat);
      const location = data.location || null;
      const invoiceItems = this.mapDraftItemsToInvoicePayload(items, productMap, format);

      const paid = Number(data.paidAmount) || 0;
      const bal = Number(data.balance);
      const totalNum = Number(data.total) || 0;
      const balanceNum = Number.isFinite(bal) ? bal : Math.max(0, totalNum - paid);
      const ps = String(data.paymentStatus || 'draft');
      const paymentLabel =
        ps === 'draft'
          ? 'Draft (unpaid)'
          : `Paid ₹${paid.toFixed(2)} · Balance ₹${balanceNum.toFixed(2)}`;

      const soNum = Number(data.salesOrderNumber);
      const invoiceData: InvoiceData = {
        orderId: draftId,
        orderNumber,
        ...(Number.isFinite(soNum) && soNum > 0 ? { salesOrderNumber: soNum } : {}),
        invoiceTitle: 'SALES ORDER',
        date: createdAt,
        customer: this.buildDraftInvoiceCustomer(data, customerName),
        items: invoiceItems,
        subtotal: Number(data.subtotal) || 0,
        shipping: Number(data.shipping) || 0,
        tax: Number(tax.total) || 0,
        discount: Number(data.discount) || 0,
        cgst: Number(tax.cgst) || 0,
        sgst: Number(tax.sgst) || 0,
        igst: Number(tax.igst) || 0,
        total: totalNum,
        paymentMethod: paymentLabel,
        storeName: location?.name || storeProfile?.brandName || storeCustomisation?.storeName || storeDoc?.name || 'Store',
        storeAddress: location?.address || storeProfile?.address || storeDoc?.address || '',
        storePhone: location?.phone || storeProfile?.contactNo || storeDoc?.contactNo || storeDoc?.phone || '',
        storeEmail: location?.email || storeProfile?.email || storeDoc?.email || '',
        storeLogo: storeCustomisation?.logo || '',
        storeGstin: location?.gstin || storeProfile?.gstNo || '',
        storeState: location?.state || storeProfile?.state || '',
        storeStateCode: storeProfile?.stateCode || '',
        bankName: storeProfile?.bankName || '',
        bankAccount: storeProfile?.bankAccount || '',
        bankIfsc: storeProfile?.bankIfsc || '',
        bankBranch: storeProfile?.bankBranch || '',
        pricingMode: (data.pricingMode || 'inclusive') as 'inclusive' | 'exclusive',
      };

      await this.invoiceService.downloadInvoice(invoiceData, format, this.storeId, 'manufacturer');
    } catch (e) {
      console.error(e);
    } finally {
      this.downloadingId = null;
    }
  }
}
