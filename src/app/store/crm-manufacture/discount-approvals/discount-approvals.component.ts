import { CommonModule, formatDate } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Firestore,
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where
} from '@angular/fire/firestore';
import { AuthService } from '../../../services/auth.service';
import { ToastService } from '../../../services/toast.service';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

type ApprovalRow = {
  customerId: string;
  customerName: string;
  phone: string;
  email: string;
  type: 'discount' | 'credit-plan';
  requestedValue: number;
  note: string;
  requestedByRole: string;
  requestedAt: Date | null;
  requestedAtDisplay: string;
  requestedValueDisplay: string;
  typeLabel: string;
  rawCustomer: any;
};

@Component({
  selector: 'app-discount-approvals',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DynamicTableComponent],
  templateUrl: './discount-approvals.component.html',
  styleUrl: './discount-approvals.component.css'
})
export class DiscountApprovalsComponent implements OnInit {
  storeId = '';
  currentUserId = '';
  currentUserRole = '';
  loading = true;
  processingId = '';
  rows: ApprovalRow[] = [];
  filteredRows: ApprovalRow[] = [];
  tableColumns = [
    { label: 'Customer', field: 'customerName' },
    { label: 'Phone', field: 'phone' },
    { label: 'Email', field: 'email' },
    { label: 'Type', field: 'typeLabel' },
    { label: 'Requested', field: 'requestedValueDisplay' },
    { label: 'Requested by', field: 'requestedByRole' },
    { label: 'When', field: 'requestedAtDisplay' },
    { label: 'Note', field: 'note' }
  ];
  get tableFilters() {
    return [
      { field: 'typeLabel', label: 'Type', type: 'select' as const, options: ['Discount', 'Credit Plan'] },
      {
        field: 'requestedByRole',
        label: 'Requested by role',
        type: 'select' as const,
        options: Array.from(new Set(this.rows.map((x) => String(x.requestedByRole || '').trim()).filter(Boolean)))
      }
    ];
  }
  tableActions = [
    { label: 'View Lead', click: (row: ApprovalRow) => this.openLead(row), class: 'text-primary' },
    { label: 'Approve', click: (row: ApprovalRow) => this.approve(row), class: 'text-success' },
    { label: 'Reject', click: (row: ApprovalRow) => this.reject(row), class: 'text-danger' }
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private authSvc: AuthService,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    let slug = this.route.parent?.parent?.parent?.snapshot?.paramMap?.get('slug') ?? null;
    if (!slug) slug = this.getSlugFromRouteTree(this.route);
    if (!slug && typeof window !== 'undefined') {
      const parts = window.location.pathname.split('/').filter(Boolean);
      const i = parts.indexOf('stores');
      if (i >= 0 && parts[i + 1]) slug = parts[i + 1];
    }
    if (!slug) {
      this.toast.show('Invalid store path', 'error');
      this.loading = false;
      return;
    }
    this.storeId = slug;

    this.currentUserId = String((await this.authSvc.getCurrentUserId()) || '');
    this.currentUserRole = await this.resolveEffectiveCurrentUserRole();
    if (!this.isAdminRole) {
      this.toast.show('Only admin can access approvals', 'error');
      this.loading = false;
      return;
    }

    await this.loadPendingApprovals();
  }

  get isAdminRole(): boolean {
    const role = this.normalizeRoleKey(this.currentUserRole);
    return role === 'store admin' || role === 'admin' || role === 'store owner';
  }

  openLead(row: ApprovalRow): void {
    if (!row?.customerId || !this.storeId) return;
    this.router.navigate(['/stores', this.storeId, 'crm', 'view', row.customerId]);
  }

  applyFilter(): void {
    this.filteredRows = [...this.rows];
  }

  formatRequestedAt(value: Date | null): string {
    if (!value) return '—';
    return formatDate(value, 'dd MMM yyyy, hh:mm a', 'en-IN');
  }

  async approve(row: ApprovalRow): Promise<void> {
    if (!this.isAdminRole || !row?.customerId) return;
    this.processingId = `${row.customerId}-${row.type}-approve`;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${row.customerId}`);
      const now = Timestamp.now();
      if (row.type === 'discount') {
        const req = Number(row.rawCustomer?.discount?.requestedPercent);
        if (Number.isNaN(req) || req <= 0 || req > 100) {
          this.toast.show('Invalid discount request', 'error');
          return;
        }
        await updateDoc(ref, {
          discountPercent: req,
          discount: {
            ...(row.rawCustomer?.discount || {}),
            approvedPercent: req,
            status: 'approved',
            approvedByRole: this.currentUserRole || 'admin',
            approvedByUserId: this.currentUserId || '',
            approvedAt: now
          }
        });
      } else {
        const req = Number(
          row.rawCustomer?.creditPlan?.requestedAdvancePercent ??
          row.rawCustomer?.creditPlan?.requestedAdvanceInr
        );
        if (Number.isNaN(req) || req < 0 || req > 100) {
          this.toast.show('Invalid credit plan request', 'error');
          return;
        }
        await updateDoc(ref, {
          creditPlan: {
            ...(row.rawCustomer?.creditPlan || {}),
            approvedAdvancePercent: req,
            status: 'approved',
            approvedByRole: this.currentUserRole || 'admin',
            approvedByUserId: this.currentUserId || '',
            approvedAt: now
          }
        });
      }
      this.toast.show('Approval completed', 'success');
      await this.loadPendingApprovals();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to approve request', 'error');
    } finally {
      this.processingId = '';
    }
  }

  async reject(row: ApprovalRow): Promise<void> {
    if (!this.isAdminRole || !row?.customerId) return;
    this.processingId = `${row.customerId}-${row.type}-reject`;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${row.customerId}`);
      const now = Timestamp.now();
      if (row.type === 'discount') {
        await updateDoc(ref, {
          discount: {
            ...(row.rawCustomer?.discount || {}),
            status: 'rejected',
            rejectedByRole: this.currentUserRole || 'admin',
            rejectedByUserId: this.currentUserId || '',
            rejectedAt: now
          }
        });
      } else {
        await updateDoc(ref, {
          creditPlan: {
            ...(row.rawCustomer?.creditPlan || {}),
            status: 'rejected',
            rejectedByRole: this.currentUserRole || 'admin',
            rejectedByUserId: this.currentUserId || '',
            rejectedAt: now
          }
        });
      }
      this.toast.show('Request rejected', 'success');
      await this.loadPendingApprovals();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to reject request', 'error');
    } finally {
      this.processingId = '';
    }
  }

  private async loadPendingApprovals(): Promise<void> {
    this.loading = true;
    try {
      const customersRef = collection(this.firestore, `stores/${this.storeId}/customers`);
      const [discountSnap, creditSnap] = await Promise.all([
        getDocs(query(customersRef, where('discount.status', '==', 'pending'))),
        getDocs(query(customersRef, where('creditPlan.status', '==', 'pending')))
      ]);

      const out: ApprovalRow[] = [];
      for (const d of discountSnap.docs) {
        const c: any = d.data();
        const req = Number(c?.discount?.requestedPercent);
        if (Number.isNaN(req) || req <= 0 || req > 100) continue;
        out.push({
          customerId: d.id,
          customerName: `${String(c.firstName || '').trim()} ${String(c.lastName || '').trim()}`.trim() || String(c.name || 'Customer'),
          phone: String(c.phone || ''),
          email: String(c.email || ''),
          type: 'discount',
          typeLabel: 'Discount',
          requestedValue: req,
          requestedValueDisplay: `${req.toFixed(2)}%`,
          note: String(c?.discount?.note || ''),
          requestedByRole: String(c?.discount?.requestedByRole || '—'),
          requestedAt: c?.discount?.requestedAt?.toDate?.() || null,
          requestedAtDisplay: this.formatRequestedAt(c?.discount?.requestedAt?.toDate?.() || null),
          rawCustomer: c
        });
      }
      for (const d of creditSnap.docs) {
        const c: any = d.data();
        const req = Number(c?.creditPlan?.requestedAdvancePercent ?? c?.creditPlan?.requestedAdvanceInr);
        if (Number.isNaN(req) || req < 0 || req > 100) continue;
        out.push({
          customerId: d.id,
          customerName: `${String(c.firstName || '').trim()} ${String(c.lastName || '').trim()}`.trim() || String(c.name || 'Customer'),
          phone: String(c.phone || ''),
          email: String(c.email || ''),
          type: 'credit-plan',
          typeLabel: 'Credit Plan',
          requestedValue: req,
          requestedValueDisplay: `Adv ${req.toFixed(2)}%`,
          note: String(c?.creditPlan?.note || ''),
          requestedByRole: String(c?.creditPlan?.requestedByRole || '—'),
          requestedAt: c?.creditPlan?.requestedAt?.toDate?.() || null,
          requestedAtDisplay: this.formatRequestedAt(c?.creditPlan?.requestedAt?.toDate?.() || null),
          rawCustomer: c
        });
      }

      this.rows = out.sort((a, b) => (b.requestedAt?.getTime() || 0) - (a.requestedAt?.getTime() || 0));
      this.applyFilter();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load pending approvals', 'error');
      this.rows = [];
      this.filteredRows = [];
    } finally {
      this.loading = false;
    }
  }

  private normalizeRoleKey(role: string | null | undefined): string {
    return String(role || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async resolveEffectiveCurrentUserRole(): Promise<string> {
    const rootRole = String((await this.authSvc.getCurrentUserRole()) || '').trim();
    if (!this.currentUserId || !this.storeId) return rootRole.toLowerCase();
    try {
      const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${this.currentUserId}`);
      const storeUserSnap = await getDoc(storeUserRef);
      if (storeUserSnap.exists()) {
        const data: any = storeUserSnap.data();
        const roleProfileName = String(data?.roleProfileName || '').trim();
        if (roleProfileName) return roleProfileName.toLowerCase();
        const storeRole = String(data?.role || '').trim();
        if (storeRole) return storeRole.toLowerCase();
      }
    } catch (e) {
      console.warn('Role resolution failed, falling back to root role', e);
    }
    return rootRole.toLowerCase();
  }

  private getSlugFromRouteTree(route: ActivatedRoute): string | null {
    let r: ActivatedRoute | null = route;
    while (r) {
      const slug = r.snapshot?.paramMap?.get('slug');
      if (slug) return slug;
      r = r.parent;
    }
    return null;
  }
}
