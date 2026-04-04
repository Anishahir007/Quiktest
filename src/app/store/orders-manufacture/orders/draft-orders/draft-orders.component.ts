import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  query,
  orderBy,
  getDocs,
  doc,
  getDoc,
  deleteDoc,
} from '@angular/fire/firestore';
import { InvoiceService, InvoiceData } from '../../../pos/services/invoice.service';
import { AuthService } from '../../../../services/auth.service';
import { normalizeStoreUserRole } from '../../../payment-approvals/payment-approvals-role.guard';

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
    customerName: string;
    total: number;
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

  /** Only these roles can resume/delete draft orders. */
  get canManageDraftOrders(): boolean {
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

  async loadDrafts(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      const q = query(ref, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      this.drafts = snap.docs.map((d) => {
        const data = d.data() as any;
        const first = (data.firstName || '').trim();
        const last = (data.lastName || '').trim();
        const customerName = [first, last].filter(Boolean).join(' ') || (data.phone || '—') || 'Guest';
        const items = Array.isArray(data.items) ? data.items : [];
        return {
          id: d.id,
          orderNumber: data.orderNumber || d.id.slice(0, 8),
          customerName,
          total: Number(data.total) || 0,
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

  resumeInPos(draftId: string): void {
    if (!this.canManageDraftOrders) return;
    this.router.navigate(['/stores', this.storeId, 'pos'], { queryParams: { draftId } });
  }

  async deleteDraft(draftId: string): Promise<void> {
    if (!this.canManageDraftOrders) return;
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

      const location = data.location || null;
      const invoiceData: InvoiceData = {
        orderId: draftId,
        orderNumber,
        date: createdAt,
        customer: {
          name: customerName,
          phone: data.phone || '',
          email: data.email || '',
          address: data.address || '',
          city: data.city || '',
          state: data.state || '',
          pin: data.pin || '',
          gstin: data.gstin || ''
        },
        items: items.map((item: any) => ({
          name: item.name || 'Item',
          sku: item.sku || '',
          size: item.selectedSize || (Array.isArray(item.selectedSizes) ? item.selectedSizes.join(', ') : ''),
          hsn: '621142',
          quantity: Number(item.quantity) || 0,
          unitPrice: Number(item.unitPrice) || 0,
          total: Number(item.total) || 0,
          taxRate: 0
        })),
        subtotal: Number(data.subtotal) || 0,
        shipping: Number(data.shipping) || 0,
        tax: Number(tax.total) || 0,
        discount: Number(data.discount) || 0,
        cgst: Number(tax.cgst) || 0,
        sgst: Number(tax.sgst) || 0,
        igst: Number(tax.igst) || 0,
        total: Number(data.total) || 0,
        paymentMethod: 'Draft (Unpaid)',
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
        pricingMode: (data.pricingMode || 'inclusive') as 'inclusive' | 'exclusive'
      };

      const format = data.invoiceFormat === 'format3' ? 'format3' : 'format1';
      const storeType = String(storeDoc?.storeType || storeDoc?.businessType || storeProfile?.storeType || storeProfile?.businessType || '');
      await this.invoiceService.downloadInvoice(invoiceData, format, this.storeId, storeType);
    } catch (e) {
      console.error(e);
    } finally {
      this.downloadingId = null;
    }
  }
}
