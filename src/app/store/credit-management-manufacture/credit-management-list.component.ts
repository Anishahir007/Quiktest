import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Firestore, collection, getDocs, query, limit } from '@angular/fire/firestore';
import { CreditManagementService, CreditAccount } from './credit-management.service';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';

const WARNING_THRESHOLD = 85; // above 85% = warning zone
const BREACH_THRESHOLD = 100;

@Component({
  selector: 'app-credit-management-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, DynamicTableComponent],
  templateUrl: './credit-management-list.component.html',
  styleUrls: ['./credit-management-list.component.css'],
})
export class CreditManagementListComponent implements OnInit {
  storeId = '';
  loading = true;
  accounts: CreditAccount[] = [];
  filteredAccounts: CreditAccount[] = [];
  tableColumns = [
    { label: 'Customer Details', field: 'customerDetails' },
    { label: 'Limit', field: 'limitDisplay' },
    { label: 'Utilization', field: 'utilizationDisplay' },
    { label: 'Available', field: 'availableDisplay' },
    { label: 'Status', field: 'statusLabel' }
  ];
  tableFilters = [{ field: 'statusLabel', label: 'Status', type: 'select' as const, options: ['BREACHED', 'WARNING', 'HEALTHY'] }];
  tableActions = [{ label: 'View', icon: 'bi bi-arrow-right', click: (row: any) => this.goToDetail(row), class: 'text-primary' }];
  get allocateCreditTableButton() {
    return {
      label: 'Request New Credit',
      icon: 'bi bi-plus-lg',
      class: 'btn btn-primary',
      requireSelection: false,
      click: () => this.openAllocateModal()
    };
  }
  showAllocateModal = false;
  allocateLoading = false;
  userRole: string | null = null;
  userId: string | null = null;
  canApproveRequests = false;

  // Allocate form
  allocateCustomerSearch = '';
  allocateCustomerId = '';
  allocateCustomerName = '';
  allocateAgentId = '';
  allocateAgentName = '';
  allocateLimitInr: number | null = null;
  allocatePaymentTerms = '';
  allocateReviewCycle = '90';
  allocateNotes = '';
  customers: Array<{ id: string; fullName: string; phone?: string; email?: string }> = [];
  filteredCustomers: Array<{ id: string; fullName: string; phone?: string; email?: string }> = [];
  showCustomerDropdown = false;
  agents: Array<{ id: string; name: string; creditLimit: number; creditLimitUsed: number; creditLimitAvailable: number }> = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private creditService: CreditManagementService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.loadUserContext();
    this.loadAccounts();
    this.loadCustomers();
    this.loadAgents();
  }

  private async loadUserContext(): Promise<void> {
    this.userRole = await this.authService.getCurrentUserRole();
    this.userId = await this.authService.getCurrentUserId();
    const r = String(this.userRole || '').toLowerCase();
    this.canApproveRequests = r.includes('admin') || r.includes('account');
  }

  async loadAccounts(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      this.accounts = await this.creditService.getCreditAccounts(this.storeId);
      this.filteredAccounts = [...this.accounts];
    } finally {
      this.loading = false;
    }
  }

  async loadCustomers(): Promise<void> {
    if (!this.storeId) return;
    try {
      this.customers = await this.creditService.getCustomers(this.storeId);
    } catch (e) {
      console.error(e);
    }
  }

  async loadAgents(): Promise<void> {
    if (!this.storeId) return;
    try {
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(query(agentsRef, limit(100)));
      this.agents = snap.docs
        .map((d) => {
          const data = d.data() as any;
          const name = (data['name'] || '').trim() || d.id;
          const creditLimit = Math.max(0, Number(data['creditLimit'] || 0));
          const used = Math.max(0, Number(data['creditLimitUsed'] || 0));
          const available = Math.max(0, Number(data['creditLimitAvailable'] ?? (creditLimit - used)));
          return {
            id: d.id,
            name,
            creditLimit,
            creditLimitUsed: used,
            creditLimitAvailable: available,
          };
        })
        .filter((a) => a.name);
    } catch (e) {
      console.error(e);
      this.agents = [];
    }
  }

  get tableRows(): Array<CreditAccount & {
    customerDetails: string;
    limitDisplay: string;
    utilizationDisplay: string;
    availableDisplay: string;
    statusLabel: string;
  }> {
    return this.filteredAccounts.map((account) => ({
      ...account,
      customerDetails: `${account.customerName} (ID: ${account.customerIdDisplay || account.customerId})`,
      limitDisplay: `₹${account.limitInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      utilizationDisplay: `₹${account.outstandingAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (${this.getUtilizationPercent(account)}%)`,
      availableDisplay: `₹${this.getAvailableCredit(account).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      statusLabel:
        this.getStatus(account) === 'breached'
          ? 'BREACHED'
          : this.getStatus(account) === 'warning'
            ? 'WARNING'
            : 'HEALTHY'
    }));
  }

  get totalCreditDeployed(): number {
    return this.accounts.reduce((s, a) => s + a.limitInr, 0);
  }

  get totalOutstanding(): number {
    return this.accounts.reduce((s, a) => s + a.outstandingAmount, 0);
  }

  /** Total credit remaining (sum of limit - outstanding) across all accounts */
  get totalAvailableCredit(): number {
    return this.accounts.reduce((s, a) => s + this.getAvailableCredit(a), 0);
  }

  get utilizationPercent(): number {
    const total = this.totalCreditDeployed;
    if (total <= 0) return 0;
    return Math.round((this.totalOutstanding / total) * 100);
  }

  get activeBreachesCount(): number {
    return this.accounts.filter((a) => a.limitInr > 0 && (a.outstandingAmount / a.limitInr) * 100 >= BREACH_THRESHOLD).length;
  }

  get warningZoneCount(): number {
    return this.accounts.filter((a) => {
      if (a.limitInr <= 0) return false;
      const pct = (a.outstandingAmount / a.limitInr) * 100;
      return pct >= WARNING_THRESHOLD && pct < BREACH_THRESHOLD;
    }).length;
  }

  get healthyCount(): number {
    return this.accounts.filter((a) => {
      if (a.limitInr <= 0) return true;
      return (a.outstandingAmount / a.limitInr) * 100 < WARNING_THRESHOLD;
    }).length;
  }

  getStatus(account: CreditAccount): 'breached' | 'warning' | 'healthy' {
    if (account.status === 'blocked' || account.status === 'on_hold') return 'breached';
    if (account.limitInr <= 0) return 'healthy';
    const pct = (account.outstandingAmount / account.limitInr) * 100;
    if (pct >= BREACH_THRESHOLD) return 'breached';
    if (pct >= WARNING_THRESHOLD) return 'warning';
    return 'healthy';
  }

  getUtilizationPercent(account: CreditAccount): number {
    if (account.limitInr <= 0) return 0;
    return Math.round((account.outstandingAmount / account.limitInr) * 100);
  }

  getUtilizationBarWidth(account: CreditAccount): number {
    return Math.min(this.getUtilizationPercent(account), 100);
  }

  /** Remaining credit (limit - outstanding) for display */
  getAvailableCredit(account: CreditAccount): number {
    return Math.max(0, (account.limitInr || 0) - (account.outstandingAmount || 0));
  }

  getInitials(name: string): string {
    return name
      .split(/\s+/)
      .map((s) => s[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  openAllocateModal(): void {
    this.allocateCustomerSearch = '';
    this.allocateCustomerId = '';
    this.allocateCustomerName = '';
    this.allocateAgentId = '';
    this.allocateAgentName = '';
    this.allocateLimitInr = null;
    this.allocatePaymentTerms = '';
    this.allocateReviewCycle = '90';
    this.allocateNotes = '';
    this.showCustomerDropdown = false;
    this.showAllocateModal = true;
  }

  closeAllocateModal(): void {
    this.showAllocateModal = false;
  }

  onAllocateAgentChange(agentId: string): void {
    this.allocateAgentId = agentId;
    const agent = this.agents.find((a) => a.id === agentId);
    this.allocateAgentName = agent?.name ?? '';
  }

  get selectedAllocateAgent() {
    return this.agents.find((a) => a.id === this.allocateAgentId) || null;
  }

  get selectedAgentUsedLimit(): number {
    const agent = this.selectedAllocateAgent;
    if (!agent) return 0;
    if (this.accounts.length) {
      return this.accounts
        .filter((a) => a.agentId === agent.id)
        .reduce((sum, a) => sum + Number(a.limitInr || 0), 0);
    }
    return Math.max(0, Number(agent.creditLimitUsed || 0));
  }

  get selectedAgentAvailableLimit(): number {
    const agent = this.selectedAllocateAgent;
    if (!agent) return 0;
    return Math.max(0, Number(agent.creditLimit || 0) - this.selectedAgentUsedLimit);
  }

  onAllocateCustomerSearch(): void {
    const q = this.allocateCustomerSearch.trim().toLowerCase();
    if (!q) {
      this.filteredCustomers = this.customers.slice(0, 20);
    } else {
      this.filteredCustomers = this.customers.filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          (c.email || '').toLowerCase().includes(q)
      );
    }
    this.showCustomerDropdown = true;
  }

  selectAllocateCustomer(c: { id: string; fullName: string }): void {
    this.allocateCustomerId = c.id;
    this.allocateCustomerName = c.fullName;
    this.allocateCustomerSearch = c.fullName;
    this.showCustomerDropdown = false;
  }

  async confirmAllocation(): Promise<void> {
    if (!this.storeId || !this.allocateCustomerId || !this.allocateCustomerName) return;
    if (!this.allocateAgentId || !this.allocateAgentName) {
      alert('Please select an agent.');
      return;
    }
    const limit = Number(this.allocateLimitInr);
    if (!limit || limit <= 0) return;
    const selectedAgent = this.selectedAllocateAgent;
    if (!selectedAgent) {
      alert('Please select an agent.');
      return;
    }
    const totalAgentLimit = Math.max(0, Number(selectedAgent.creditLimit || 0));
    if (totalAgentLimit <= 0) {
      alert('Selected agent has no credit limit set. Please set agent credit limit first.');
      return;
    }
    const availableForAgent = this.selectedAgentAvailableLimit;
    if (limit > availableForAgent) {
      alert(`Cannot allocate ₹${limit.toLocaleString('en-IN')}. Agent has only ₹${availableForAgent.toLocaleString('en-IN')} available.`);
      return;
    }
    const customer = this.customers.find((c) => c.id === this.allocateCustomerId);
    const existing = this.accounts.find((a) => a.customerId === this.allocateCustomerId);
    if (existing) {
      alert('This customer already has a credit account. Use the detail page to adjust limit.');
      return;
    }
    this.allocateLoading = true;
    try {
      const customerIdDisplay = this.creditService.generateCustomerIdDisplay(this.storeId);
      const paymentTerms = this.allocatePaymentTerms.trim() || 'Net-30';
      await this.creditService.createCreditAllocationRequest(this.storeId, {
        customerId: this.allocateCustomerId,
        customerName: this.allocateCustomerName,
        customerPhone: customer?.phone,
        customerEmail: customer?.email,
        customerIdDisplay,
        limitInr: limit,
        paymentTerms,
        reviewCycleDays: parseInt(this.allocateReviewCycle, 10) || 90,
        internalNotes: this.allocateNotes || undefined,
        agentId: this.allocateAgentId,
        agentName: this.allocateAgentName,
        requestedById: this.userId || undefined,
        requestedByRole: this.userRole || undefined,
      });
      this.closeAllocateModal();
      alert('Credit request submitted. Admin/Accounts approval ke baad account create hoga.');
    } catch (e) {
      console.error(e);
      const msg = String((e as any)?.message || '');
      if (msg.includes('AGENT_LIMIT_EXCEEDED')) {
        alert('Request exceeds selected agent credit limit.');
      } else {
        alert('Failed to submit credit request.');
      }
    } finally {
      this.allocateLoading = false;
    }
  }

  goToApprovals(): void {
    this.router.navigate(['approvals'], { relativeTo: this.route });
  }

  goToDetail(account: CreditAccount): void {
    this.router.navigate([account.id], { relativeTo: this.route });
  }
}
