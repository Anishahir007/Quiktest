import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData, doc, getDoc, setDoc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
import { AuthService } from '../../../services/auth.service';
import { normalizeStoreUserRole } from '../../payment-approvals/payment-approvals-role.guard';

@Component({
  selector: 'app-manufacture-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './agent.component.html',
  styleUrl: './agent.component.css'
})
export class ManufactureAgentComponent implements OnInit {
  storeId: string = '';
  agents: any[] = [];
  filteredAgents: any[] = [];
  pendingAgentRequests: any[] = [];
  loading: boolean = true;
  approvingRequestId: string | null = null;
  rejectingRequestId: string | null = null;
  currentUserId: string | null = null;
  currentUserRoleResolved = '';
  searchTerm = '';
  selectedAgentNameFilter = '';
  statusFilter: 'all' | 'active' | 'inactive' = 'all';
  commissionTypeFilter: 'all' | 'percentage' | 'fixed' | 'tiered' | 'category' = 'all';
  cityFilter = '';
  dateFrom = '';
  dateTo = '';
  activeKpi: 'total' | 'active' | 'inactive' | 'orders' | 'qty' | 'revenue' | 'buyers' | '' = '';

  private rawPurchases: any[] = [];
  private rawSalesOrders: any[] = [];
  private rawOrders: any[] = [];

  summary = {
    total: { count: 0, delta: 0 },
    active: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 },
    topByOrders: { name: '—', value: 0 },
    topByQty: { name: '—', value: 0 },
    topByRevenue: { name: '—', value: 0 },
    topByBuyers: { name: '—', value: 0 }
  };

  // Table columns for agent list
  tableColumns = [
    {
      label: 'Photo',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Agent Name',
      field: 'name'
    },
    {
      label: 'Contact',
      field: 'contact'
    },
    {
      label: 'City',
      field: 'city'
    },
    {
      label: 'State',
      field: 'state'
    },
    {
      label: 'Commission Type',
      field: 'commissionTypeDisplay'
    },
    {
      label: 'Commission Rate',
      field: 'commissionRateDisplay'
    },
    {
      label: 'Total Sales',
      field: 'totalSalesDisplay'
    },
    {
      label: 'Total Commission',
      field: 'totalCommissionDisplay'
    },
    {
      label: 'Status',
      field: 'status'
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    await this.loadCurrentUserRoleContext();
    this.loadAgents();
    this.loadAgentKpiSources();
    this.loadPendingAgentRequests();
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      this.currentUserId = uid || null;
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

  get canCreateAgentRequest(): boolean {
    const r = this.currentUserRoleResolved;
    return (
      r === 'account manager' ||
      r === 'accounts manager' ||
      r === 'account executive' ||
      r === 'accounts executive' ||
      r === 'accounts'
    );
  }

  get canCreateAgentDirectly(): boolean {
    const r = this.currentUserRoleResolved;
    return r === 'admin' || r === 'store admin' || r === 'store owner';
  }

  get canOpenAddAgentForm(): boolean {
    return this.canCreateAgentDirectly || this.canCreateAgentRequest;
  }

  get addAgentButtonLabel(): string {
    return this.canCreateAgentDirectly ? 'Add Agent' : 'Request Agent';
  }

  get canApproveAgentRequests(): boolean {
    const r = this.currentUserRoleResolved;
    return r === 'admin' || r === 'store admin' || r === 'store owner';
  }

  loadAgents(): void {
    this.loading = true;
    const agentRef = collection(this.firestore, `stores/${this.storeId}/agents`);
    collectionData(agentRef, { idField: 'id' }).subscribe({
      next: (data: any[]) => {
        // Pre-shape data for the table
        this.agents = (data || []).map(a => ({
          ...a,
          contact: a.phone ? a.phone : (a.email || ''),
          createdAtDate: this.toDate(a.createdAt),
          totalSales: Number(a.totalSales || 0),
          totalCommissionEarned: Number(a.totalCommissionEarned || 0),
          totalCommissionPaid: Number(a.totalCommissionPaid || 0),
          active: a.status === 'active',
          commissionTypeDisplay: this.getCommissionTypeDisplay(a.commissionType),
          commissionRateDisplay: this.getCommissionRateDisplay(a),
          totalSalesDisplay: this.currency(a.totalSales || 0),
          totalCommissionDisplay: this.currency(a.totalCommissionEarned || 0)
        }));
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.toast.show('Failed to load agents', 'error');
        this.loading = false;
      }
    });
  }

  loadAgentKpiSources(): void {
    const purchaseRef = collection(this.firestore, `stores/${this.storeId}/purchases`);
    collectionData(purchaseRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.rawPurchases = rows || [];
        this.computeSummary();
      },
      error: () => {
        this.rawPurchases = [];
        this.computeSummary();
      }
    });

    const salesOrderRef = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
    collectionData(salesOrderRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.rawSalesOrders = rows || [];
        this.computeSummary();
      },
      error: () => {
        this.rawSalesOrders = [];
        this.computeSummary();
      }
    });

    const orderRef = collection(this.firestore, `stores/${this.storeId}/orders`);
    collectionData(orderRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.rawOrders = rows || [];
        this.computeSummary();
      },
      error: () => {
        this.rawOrders = [];
        this.computeSummary();
      }
    });
  }

  loadPendingAgentRequests(): void {
    const reqRef = collection(this.firestore, `stores/${this.storeId}/agentApprovalRequests`);
    collectionData(reqRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.pendingAgentRequests = (rows || [])
          .filter((r) => String(r?.requestStatus || '').toLowerCase() === 'pending')
          .map((r) => ({
            ...r,
            requestedAtDate: this.toDate(r?.requestedAt),
            requestedAtLabel: this.toDate(r?.requestedAt)?.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) || '—'
          }))
          .sort((a, b) => (b.requestedAtDate?.getTime?.() || 0) - (a.requestedAtDate?.getTime?.() || 0));
      },
      error: () => {
        this.pendingAgentRequests = [];
      }
    });
  }

  async approveAgentRequest(request: any): Promise<void> {
    if (!this.canApproveAgentRequests) return;
    const requestId = String(request?.id || '');
    if (!requestId || !this.storeId) return;
    this.approvingRequestId = requestId;
    try {
      const reqRef = doc(this.firestore, `stores/${this.storeId}/agentApprovalRequests/${requestId}`);
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) {
        this.toast.show('Request not found', 'error');
        return;
      }
      const reqData: any = reqSnap.data();
      if (String(reqData?.requestStatus || '').toLowerCase() !== 'pending') {
        this.toast.show('Request is already processed', 'error');
        return;
      }
      const agentId = String(reqData?.agentId || requestId);
      const baseAgent = (reqData?.agent || {}) as any;
      const agentRef = doc(this.firestore, `stores/${this.storeId}/agents/${agentId}`);
      await setDoc(agentRef, {
        ...baseAgent,
        status: baseAgent?.status || 'active',
        totalSales: Number(baseAgent?.totalSales || 0),
        totalCommissionEarned: Number(baseAgent?.totalCommissionEarned || 0),
        totalCommissionPaid: Number(baseAgent?.totalCommissionPaid || 0),
        approvedAt: new Date(),
        approvedByUserId: this.currentUserId || null,
        approvedByRole: this.currentUserRoleResolved || null,
        updatedAt: new Date(),
        createdAt: baseAgent?.createdAt || new Date()
      } as any, { merge: true });
      await updateDoc(reqRef, {
        requestStatus: 'approved',
        approvedAt: new Date(),
        approvedByUserId: this.currentUserId || null,
        approvedByRole: this.currentUserRoleResolved || null
      } as any);
      this.toast.show('Agent approved successfully', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to approve agent request', 'error');
    } finally {
      this.approvingRequestId = null;
    }
  }

  async rejectAgentRequest(request: any): Promise<void> {
    if (!this.canApproveAgentRequests) return;
    const requestId = String(request?.id || '');
    if (!requestId || !this.storeId) return;
    this.rejectingRequestId = requestId;
    try {
      const reqRef = doc(this.firestore, `stores/${this.storeId}/agentApprovalRequests/${requestId}`);
      await updateDoc(reqRef, {
        requestStatus: 'rejected',
        rejectedAt: new Date(),
        rejectedByUserId: this.currentUserId || null,
        rejectedByRole: this.currentUserRoleResolved || null
      } as any);
      this.toast.show('Agent request rejected', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to reject agent request', 'error');
    } finally {
      this.rejectingRequestId = null;
    }
  }

  private getCommissionTypeDisplay(type: string): string {
    const types: Record<string, string> = {
      'percentage': 'Percentage',
      'fixed': 'Fixed Amount',
      'tiered': 'Tiered',
      'category': 'Category-Based'
    };
    return types[type] || '—';
  }

  private getCommissionRateDisplay(agent: any): string {
    if (agent.commissionType === 'percentage') {
      return `${agent.commissionRate || 0}%`;
    } else if (agent.commissionType === 'fixed') {
      return `₹${(agent.fixedAmount || 0).toFixed(2)}`;
    } else if (agent.commissionType === 'tiered') {
      return 'Tiered';
    } else if (agent.commissionType === 'category') {
      return 'Category-Based';
    }
    return '—';
  }

  private currency(n: number): string {
    return `₹${(Number(n) || 0).toFixed(2)}`;
  }

  onFiltersChange(): void {
    this.applyFilters();
  }

  get agentNameOptions(): string[] {
    return Array.from(
      new Set(
        this.agents
          .map((a) => String(a?.name || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }

  onKpiCardClick(type: 'total' | 'active' | 'inactive' | 'orders' | 'qty' | 'revenue' | 'buyers'): void {
    if (this.activeKpi === type) {
      this.activeKpi = '';
      this.selectedAgentNameFilter = '';
      if (type === 'active' || type === 'inactive') this.statusFilter = 'all';
      this.applyFilters();
      return;
    }

    this.activeKpi = type;
    if (type === 'total') {
      this.statusFilter = 'all';
      this.selectedAgentNameFilter = '';
    } else if (type === 'active') {
      this.statusFilter = 'active';
      this.selectedAgentNameFilter = '';
    } else if (type === 'inactive') {
      this.statusFilter = 'inactive';
      this.selectedAgentNameFilter = '';
    } else {
      const topName =
        type === 'orders' ? this.summary.topByOrders.name :
        type === 'qty' ? this.summary.topByQty.name :
        type === 'revenue' ? this.summary.topByRevenue.name :
        this.summary.topByBuyers.name;
      this.selectedAgentNameFilter = topName && topName !== '—' ? topName : '';
    }
    this.applyFilters();
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.selectedAgentNameFilter = '';
    this.statusFilter = 'all';
    this.commissionTypeFilter = 'all';
    this.cityFilter = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.activeKpi = '';
    this.applyFilters();
  }

  private applyFilters(): void {
    const q = this.searchTerm.trim().toLowerCase();
    const city = this.cityFilter.trim().toLowerCase();
    const from = this.dateFrom ? new Date(`${this.dateFrom}T00:00:00`) : null;
    const to = this.dateTo ? new Date(`${this.dateTo}T23:59:59`) : null;

    this.filteredAgents = this.agents.filter((a) => {
      const matchesSearch = !q || [a.name, a.contact, a.email, a.phone].some((v: any) => String(v || '').toLowerCase().includes(q));
      const matchesAgentName = !this.selectedAgentNameFilter || String(a?.name || '').trim() === this.selectedAgentNameFilter;
      const matchesStatus =
        this.statusFilter === 'all'
          ? true
          : this.statusFilter === 'active'
            ? String(a.status || '').toLowerCase() === 'active'
            : String(a.status || '').toLowerCase() === 'inactive';
      const matchesCommission =
        this.commissionTypeFilter === 'all'
          ? true
          : String(a.commissionType || '').toLowerCase() === this.commissionTypeFilter;
      const matchesCity = !city || String(a.city || '').toLowerCase().includes(city);
      const createdAt = this.toDate(a.createdAt);
      const matchesDate = (!from || (createdAt && createdAt >= from)) && (!to || (createdAt && createdAt <= to));
      return matchesSearch && matchesAgentName && matchesStatus && matchesCommission && matchesCity && matchesDate;
    });
    this.computeSummary();
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.searchTerm.trim()) count++;
    if (this.selectedAgentNameFilter) count++;
    if (this.statusFilter !== 'all') count++;
    if (this.commissionTypeFilter !== 'all') count++;
    if (this.cityFilter.trim()) count++;
    if (this.dateFrom) count++;
    if (this.dateTo) count++;
    return count;
  }

  private computeSummary() {
    const hasScopedFilters = this.activeFilterCount > 0 || this.activeKpi !== '';
    const list = hasScopedFilters ? this.filteredAgents : this.agents;
    const total = list.length;
    const totalDelta = list.filter(a => this.isWithinDays(a.createdAtDate, 7)).length;

    const active = list.filter(a => a.active !== false && a.status === 'active').length;
    const activeDelta = list.filter(a =>
      (a.active !== false && a.status === 'active') && this.isWithinDays(a.createdAtDate, 7)
    ).length;

    const inactive = list.filter(a => a.status === 'inactive' || a.active === false).length;
    const inactiveDelta = list.filter(a =>
      (a.status === 'inactive' || a.active === false) && this.isWithinDays(a.createdAtDate, 7)
    ).length;

    const allowedAgentNames = new Set(list.map((a) => String(a.name || '').trim()).filter(Boolean));
    const statsByAgent = new Map<string, { orders: number; qty: number; revenue: number; buyers: Set<string> }>();
    const from = this.dateFrom ? new Date(`${this.dateFrom}T00:00:00`) : null;
    const to = this.dateTo ? new Date(`${this.dateTo}T23:59:59`) : null;

    const ensure = (name: string) => {
      if (!statsByAgent.has(name)) {
        statsByAgent.set(name, { orders: 0, qty: 0, revenue: 0, buyers: new Set<string>() });
      }
      return statsByAgent.get(name)!;
    };
    const withinDateRange = (value: any): boolean => {
      if (!from && !to) return true;
      const d = this.toDate(value);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    };

    this.rawPurchases.forEach((p: any) => {
      if (!withinDateRange(p?.createdAt || p?.invoiceDate)) return;
      const rawName = String(p?.agentName || '').trim();
      if (!rawName) return;
      if (allowedAgentNames.size > 0 && !allowedAgentNames.has(rawName)) return;
      const orderQty = Array.isArray(p?.items)
        ? p.items.reduce((sum: number, it: any) => {
            const sq = Array.isArray(it?.sizeQuantities)
              ? it.sizeQuantities.reduce((s: number, q: any) => s + Number(q?.qty || 0), 0)
              : 0;
            return sum + sq;
          }, 0)
        : 0;
      const revenue = Number(p?.total || 0);
      const buyerLike = String(p?.vendorName || p?.buyerName || p?.buyerEntity || '').trim();
      const stat = ensure(rawName);
      stat.orders += 1;
      stat.qty += Number(orderQty || 0);
      stat.revenue += Number(revenue || 0);
      if (buyerLike) stat.buyers.add(buyerLike.toLowerCase());
    });

    this.rawSalesOrders.forEach((o: any) => {
      if (!withinDateRange(o?.createdAt || o?.orderDate)) return;
      const rawName = String(o?.agentName || o?.responsibleMerchant || o?.merchant || '').trim();
      if (!rawName) return;
      if (allowedAgentNames.size > 0 && !allowedAgentNames.has(rawName)) return;
      const qty = Number(o?.orderQty || 0);
      const rev = Number(o?.totalRevenue || (Number(o?.negotiatedPricePerPiece || 0) * qty) || 0);
      const buyer = String(o?.buyerName || o?.buyerEntity || '').trim();
      const stat = ensure(rawName);
      stat.orders += 1;
      stat.qty += qty;
      stat.revenue += rev;
      if (buyer) stat.buyers.add(buyer.toLowerCase());
    });

    this.rawOrders.forEach((o: any) => {
      if (!withinDateRange(o?.createdAt || o?.orderDate)) return;
      const rawName = String(o?.agentName || o?.assignedToName || o?.assignedTo || o?.salesPersonName || '').trim();
      if (!rawName) return;
      if (allowedAgentNames.size > 0 && !allowedAgentNames.has(rawName)) return;
      const qty = Array.isArray(o?.items)
        ? o.items.reduce((sum: number, it: any) => sum + Number(it?.quantity || it?.qty || 0), 0)
        : 0;
      const rev = Number(o?.total || 0);
      const buyer = String(
        o?.buyerName ||
        o?.buyerEntity ||
        `${o?.firstName || ''} ${o?.lastName || ''}`.trim() ||
        o?.customerName ||
        ''
      ).trim();
      const stat = ensure(rawName);
      stat.orders += 1;
      stat.qty += qty;
      stat.revenue += rev;
      if (buyer) stat.buyers.add(buyer.toLowerCase());
    });

    const topBy = (selector: (v: { orders: number; qty: number; revenue: number; buyers: Set<string> }) => number) => {
      let bestName = '—';
      let bestValue = 0;
      statsByAgent.forEach((v, k) => {
        const val = selector(v);
        if (val > bestValue) {
          bestValue = val;
          bestName = k;
        }
      });
      return { name: bestName, value: bestValue };
    };

    const topByOrders = topBy((v) => v.orders);
    const topByQty = topBy((v) => v.qty);
    const topByRevenue = topBy((v) => v.revenue);
    const topByBuyers = topBy((v) => v.buyers.size);

    this.summary = {
      total: { count: total, delta: totalDelta },
      active: { count: active, delta: activeDelta },
      inactive: { count: inactive, delta: inactiveDelta },
      topByOrders,
      topByQty,
      topByRevenue,
      topByBuyers
    };
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') {
      try { return v.toDate(); } catch { return null; }
    }
    const parsed = new Date(v);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private isWithinDays(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }
}

