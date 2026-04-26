import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';
import {
  CreditAllocationRequest,
  CreditManagementService,
} from './credit-management.service';

@Component({
  selector: 'app-credit-approvals',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, DynamicTableComponent],
  templateUrl: './credit-approvals.component.html',
  styleUrls: ['./credit-approvals.component.css'],
})
export class CreditApprovalsComponent implements OnInit {
  storeId = '';
  loading = true;
  requests: CreditAllocationRequest[] = [];
  userRole: string | null = null;
  userId: string | null = null;
  canApprove = false;
  acting = false;

  tableColumns = [
    { label: 'Customer', field: 'customerDisplay' },
    { label: 'Agent', field: 'agentName' },
    { label: 'Requested Limit', field: 'limitDisplay' },
    { label: 'Terms', field: 'paymentTerms' },
    { label: 'Requested At', field: 'requestedAtDisplay' },
  ];

  tableFilters: Array<{ field: string; label: string; type: 'select' }> = [];

  tableActions = [
    {
      label: 'Approve',
      icon: 'bi bi-check-circle',
      class: 'text-success',
      click: (row: any) => this.approve(row),
      visible: (row: any) => this.canApprove && row?.status === 'pending',
    },
    {
      label: 'Reject',
      icon: 'bi bi-x-circle',
      class: 'text-danger',
      click: (row: any) => this.reject(row),
      visible: (row: any) => this.canApprove && row?.status === 'pending',
    },
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthService,
    private creditService: CreditManagementService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    await this.loadUserContext();
    await this.loadRequests();
  }

  private async loadUserContext(): Promise<void> {
    this.userRole = await this.authService.getCurrentUserRole();
    this.userId = await this.authService.getCurrentUserId();
    const role = String(this.userRole || '').toLowerCase();
    this.canApprove = role.includes('admin') || role.includes('account');
  }

  async loadRequests(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      this.requests = await this.creditService.getCreditAllocationRequests(this.storeId, 'pending');
    } finally {
      this.loading = false;
    }
  }

  get tableRows(): Array<
    CreditAllocationRequest & {
      customerDisplay: string;
      limitDisplay: string;
      requestedAtDisplay: string;
      statusLabel: string;
    }
  > {
    return this.requests.map((r) => ({
      ...r,
      customerDisplay: `${r.customerName} (ID: ${r.customerIdDisplay || r.customerId})`,
      limitDisplay: `₹${Number(r.limitInr || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      requestedAtDisplay: this.formatDate(r.requestedAt),
      statusLabel: String(r.status || '').toUpperCase(),
    }));
  }

  private formatDate(d: any): string {
    if (!d) return '—';
    try {
      const dt = d instanceof Date ? d : d?.toDate?.() || new Date(d);
      return dt.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return '—';
    }
  }

  async approve(row: CreditAllocationRequest): Promise<void> {
    if (!this.canApprove || !this.storeId || !row?.id || this.acting) return;
    this.acting = true;
    try {
      await this.creditService.approveCreditAllocationRequest(this.storeId, row.id, {
        userId: this.userId || undefined,
        userRole: this.userRole || undefined,
      });
      await this.loadRequests();
      alert('Credit request approved and account created.');
    } catch (e: any) {
      console.error(e);
      const msg = String(e?.message || '');
      if (msg.includes('AGENT_LIMIT_EXCEEDED')) {
        alert('Approval failed: agent limit exceeded.');
      } else if (msg.includes('ACCOUNT_ALREADY_EXISTS')) {
        alert('Approval failed: customer already has a credit account.');
      } else {
        alert('Approval failed.');
      }
      await this.loadRequests();
    } finally {
      this.acting = false;
    }
  }

  async reject(row: CreditAllocationRequest): Promise<void> {
    if (!this.canApprove || !this.storeId || !row?.id || this.acting) return;
    const reason = (window.prompt('Rejection reason (optional):', '') || '').trim();
    this.acting = true;
    try {
      await this.creditService.rejectCreditAllocationRequest(
        this.storeId,
        row.id,
        {
          userId: this.userId || undefined,
          userRole: this.userRole || undefined,
        },
        reason
      );
      await this.loadRequests();
      alert('Credit request rejected.');
    } catch (e) {
      console.error(e);
      alert('Failed to reject request.');
    } finally {
      this.acting = false;
    }
  }

  backToList(): void {
    this.router.navigate(['../'], { relativeTo: this.route });
  }
}

