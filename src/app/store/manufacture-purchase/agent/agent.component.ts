import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, doc, getDoc, setDoc, updateDoc, writeBatch, query, limit } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';
import { AuthService } from '../../../services/auth.service';
import { RoleService } from '../../../services/role.service';
import { normalizeStoreUserRole } from '../../payment-approvals/payment-approvals-role.guard';

@Component({
  selector: 'app-manufacture-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './agent.component.html',
  styleUrl: './agent.component.css'
})
export class ManufactureAgentComponent implements OnInit {
  @ViewChild('bulkFileInput') bulkFileInput!: ElementRef<HTMLInputElement>;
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
  /** From dynamic role; `null` = unrestricted (store-admin / legacy). */
  effectiveModules: Set<string> | null = null;
  
  // CSV bulk modal state
  csvPreview: Record<string, string>[] = [];
  csvHeaders: string[] = [];
  showCsvModal = false;
  importing = false;
  progress = 0;
  readonly bulkStatusOptions: Array<'active' | 'inactive'> = ['active', 'inactive'];
  /** Shown in bulk CSV preview; bulk import still saves percentage-only agents (see validation). */
  readonly bulkCommissionTypeOptions: Array<'percentage' | 'fixed' | 'tiered' | 'category'> =
    ['percentage', 'fixed', 'tiered', 'category'];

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
      label: 'Purchaser',
      field: 'purchaserDisplay'
    },
    {
      label: 'Accounts',
      field: 'accountsDisplay'
    },
    {
      label: 'References',
      field: 'referencesDisplay'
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
  get tableFilters() {
    return [
      {
        field: 'name',
        label: 'Agent Name',
        type: 'select' as const,
        options: this.agentNameOptions
      },
      {
        field: 'status',
        label: 'Status',
        type: 'select' as const,
        options: ['active', 'inactive']
      },
      {
        field: 'commissionType',
        label: 'Commission',
        type: 'select' as const,
        options: ['percentage', 'fixed', 'tiered', 'category']
      },
      {
        field: 'city',
        label: 'City',
        type: 'text' as const
      },
      {
        field: 'createdAtDate',
        label: 'Date',
        type: 'dateRange' as const
      }
    ];
  }
  customTableActions: Array<{ label: string; icon?: string; route?: (row: any) => string; class?: string }> = [];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService,
    private roleService: RoleService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.customTableActions = [
      {
        label: 'View',
        icon: 'bi bi-eye',
        route: (row: any) => `/stores/${this.storeId}/manufacture-purchase/agent/${row?.id}/view`,
        class: 'text-primary'
      }
    ];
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

  private hasMfgAgentCreateModule(): boolean {
    if (this.effectiveModules === null) return true;
    return (
      this.effectiveModules.has('manufacture-purchase.agents.create') ||
      this.effectiveModules.has('manufacture-purchase.agents.edit')
    );
  }

  get canCreateAgentDirectly(): boolean {
    const r = this.currentUserRoleResolved;
    return r === 'admin' || r === 'store admin' || r === 'store owner';
  }

  get canOpenAddAgentForm(): boolean {
    return this.hasMfgAgentCreateModule() && !!this.currentUserId;
  }

  get addAgentButtonLabel(): string {
    return this.canCreateAgentDirectly ? 'Add Agent' : 'Request Agent';
  }

  get canApproveAgentRequests(): boolean {
    const r = this.currentUserRoleResolved;
    return r === 'admin' || r === 'store admin' || r === 'store owner';
  }

  get canUseBulkUpload(): boolean {
    return this.hasMfgAgentCreateModule() && !!this.currentUserId;
  }

  /** Row click: edit screen vs view-only. */
  get agentRowRouteSuffix(): string {
    if (this.effectiveModules === null) return '';
    if (this.effectiveModules.has('manufacture-purchase.agents.edit')) return '';
    return '/view';
  }

  async loadAgents(): Promise<void> {
    this.loading = true;
    try {
      const agentRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(agentRef);
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      // Pre-shape data for the table
      this.agents = (data || []).map(a => ({
        ...a,
        contact: a.phone ? a.phone : (a.email || ''),
        purchaserDisplay: this.formatContactLine(a.purchaserName, a.purchaserPhone),
        accountsDisplay: this.formatContactLine(a.accountsName, a.accountsPhone),
        referencesDisplay: this.formatReferencesSummary(a.referenceEntries),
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
    } catch {
      this.toast.show('Failed to load agents', 'error');
    } finally {
      this.loading = false;
    }
  }

  async loadAgentKpiSources(): Promise<void> {
    const [purchasesSnap, salesOrdersSnap, ordersSnap] = await Promise.allSettled([
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/purchases`), limit(500))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/salesOrders`), limit(500))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/orders`), limit(500)))
    ]);

    this.rawPurchases = purchasesSnap.status === 'fulfilled'
      ? purchasesSnap.value.docs.map(d => ({ id: d.id, ...d.data() as any }))
      : [];
    this.rawSalesOrders = salesOrdersSnap.status === 'fulfilled'
      ? salesOrdersSnap.value.docs.map(d => ({ id: d.id, ...d.data() as any }))
      : [];
    this.rawOrders = ordersSnap.status === 'fulfilled'
      ? ordersSnap.value.docs.map(d => ({ id: d.id, ...d.data() as any }))
      : [];

    this.computeSummary();
  }

  async loadPendingAgentRequests(): Promise<void> {
    const reqRef = collection(this.firestore, `stores/${this.storeId}/agentApprovalRequests`);
    try {
      const snap = await getDocs(reqRef);
      const rows: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      this.pendingAgentRequests = (rows || [])
        .filter((r) => String(r?.requestStatus || '').toLowerCase() === 'pending')
        .map((r) => ({
          ...r,
          requestedAtDate: this.toDate(r?.requestedAt),
          requestedAtLabel: this.toDate(r?.requestedAt)?.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) || '—'
        }))
        .sort((a, b) => (b.requestedAtDate?.getTime?.() || 0) - (a.requestedAtDate?.getTime?.() || 0));
    } catch(e) { console.error(e); this.pendingAgentRequests = []; }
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

  private formatContactLine(name?: string, phone?: string): string {
    const n = String(name || '').trim();
    const p = String(phone || '').trim();
    if (!n && !p) return '—';
    return p ? `${n} · ${p}` : n;
  }

  private formatReferencesSummary(entries: unknown): string {
    if (!Array.isArray(entries) || !entries.length) return '—';
    const list = entries as Array<Record<string, unknown>>;
    const first = list.find((e) => String(e['firmName'] || '').trim());
    const fname = String(first?.['firmName'] || '').trim();
    const n = list.length;
    if (n === 1 && fname) return fname.length > 28 ? `${fname.slice(0, 25)}…` : fname;
    if (fname) {
      const short = fname.length > 20 ? `${fname.slice(0, 17)}…` : fname;
      return n > 1 ? `${short} (+${n - 1})` : short;
    }
    return `${n} ref(s)`;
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

  onTableFilterChange(query: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string } | null): void {
    const q = query || {};
    const filters = q.columnFilters || {};
    this.searchTerm = String(q.searchText || '');
    this.selectedAgentNameFilter = String(filters['name'] || '');
    this.statusFilter = (String(filters['status'] || '').toLowerCase() as any) || 'all';
    this.commissionTypeFilter = (String(filters['commissionType'] || '').toLowerCase() as any) || 'all';
    this.cityFilter = String(filters['city'] || '');
    this.dateFrom = String(q.fromDate || '');
    this.dateTo = String(q.toDate || '');
    this.activeKpi = '';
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
      const refText = Array.isArray(a.referenceEntries)
        ? (a.referenceEntries as any[])
            .map(
              (e) =>
                `${e?.firmName || ''} ${e?.cityOrAddress || ''} ${e?.personName || ''} ${e?.contactNo || ''} ${e?.refTakenBy || ''}`
            )
            .join(' ')
        : '';
      const matchesSearch =
        !q ||
        [a.name, a.contact, a.email, a.phone, a.purchaserName, a.purchaserPhone, a.accountsName, a.accountsPhone, refText].some(
          (v: any) => String(v || '').toLowerCase().includes(q)
        );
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

  // ========= Bulk Upload =========
  triggerBulkUpload(): void {
    if (!this.canUseBulkUpload) return;
    this.bulkFileInput?.nativeElement?.click();
  }

  async handleBulkFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = this.parseCSV(text);
      if (!rows.length) {
        this.toast.show('Empty CSV file', 'error');
        return;
      }
      this.csvPreview = rows;
      this.csvHeaders = Object.keys(rows[0] || {});
      this.showCsvModal = true;
    } catch (e) {
      console.error('CSV parse failed', e);
      this.toast.show('CSV parse failed', 'error');
    } finally {
      input.value = '';
    }
  }

  cancelBulkUpload(): void {
    this.csvPreview = [];
    this.csvHeaders = [];
    this.showCsvModal = false;
    this.importing = false;
    this.progress = 0;
  }

  addRowToPreview(): void {
    if (!this.csvHeaders.length) {
      this.csvHeaders = [
        'name', 'email', 'phone', 'purchaserName', 'purchaserPhone', 'accountsName', 'accountsPhone',
        'address', 'city', 'state', 'pin', 'gstin',
        'commissionType', 'commissionRate', 'status', 'notes'
      ];
    }
    const row: Record<string, string> = {};
    this.csvHeaders.forEach((h) => row[h] = '');
    this.csvPreview.push(row);
  }

  deleteRowFromPreview(index: number): void {
    if (index >= 0 && index < this.csvPreview.length) this.csvPreview.splice(index, 1);
  }

  isDropdownField(header: string): boolean {
    return header === 'commissionType' || header === 'status';
  }

  getDropdownOptions(header: string): string[] {
    if (header === 'commissionType') return this.bulkCommissionTypeOptions;
    if (header === 'status') return this.bulkStatusOptions;
    return [];
  }

  hasBulkValidationErrors(): boolean {
    return this.csvPreview.some((row) => {
      const name = String(row['name'] || '').trim();
      if (!name) return true;
      const email = String(row['email'] || '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return true;
      const phone = String(row['phone'] || '').trim();
      if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return true;
      const cType = String(row['commissionType'] || 'percentage').trim().toLowerCase();
      if (!this.bulkCommissionTypeOptions.includes(cType as any)) return true;
      if (cType !== 'percentage') return true;
      const rate = Number(String(row['commissionRate'] || '').trim());
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) return true;
      const status = String(row['status'] || 'active').trim().toLowerCase();
      if (!this.bulkStatusOptions.includes(status as any)) return true;
      return false;
    });
  }

  isBulkCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = String(row[header] || '').trim();
    if (header === 'name') return !value;
    if (header === 'email') return !!value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    if (header === 'phone') return !!value && !/^[0-9+\-\s]{7,15}$/.test(value);
    if (header === 'commissionType') {
      const c = (value || 'percentage').trim().toLowerCase();
      return !this.bulkCommissionTypeOptions.includes(c as any) || c !== 'percentage';
    }
    if (header === 'commissionRate') {
      const n = Number(value);
      return !Number.isFinite(n) || n <= 0 || n > 100;
    }
    if (header === 'status') return !!value && !this.bulkStatusOptions.includes(value.toLowerCase() as any);
    return false;
  }

  async confirmBulkUpload(): Promise<void> {
    if (!this.csvPreview.length || !this.canUseBulkUpload) return;
    if (this.hasBulkValidationErrors()) {
      this.toast.show('Please fix validation errors before import', 'error');
      return;
    }
    this.importing = true;
    this.progress = 0;
    try {
      const normalized = this.csvPreview.map((r) => this.normalizeBulkRow(r));
      const total = normalized.length || 1;
      let done = 0;
      const batch = writeBatch(this.firestore);

      for (const row of normalized) {
        const id = doc(collection(this.firestore, `stores/${this.storeId}/agents`)).id;
        if (this.canCreateAgentDirectly) {
          const ref = doc(this.firestore, `stores/${this.storeId}/agents/${id}`);
          batch.set(ref, row as any, { merge: true });
        } else {
          const reqRef = doc(this.firestore, `stores/${this.storeId}/agentApprovalRequests/${id}`);
          batch.set(reqRef, {
            agentId: id,
            agent: row,
            requestStatus: 'pending',
            requestedAt: new Date(),
            requestedByUserId: this.currentUserId || null,
            requestedByRole: this.currentUserRoleResolved || null
          } as any, { merge: true });
        }
        done++;
        this.progress = Math.round((done / total) * 100);
      }

      await batch.commit();
      this.toast.show(
        this.canCreateAgentDirectly
          ? `Bulk upload complete: ${normalized.length} agents added`
          : `Bulk requests submitted: ${normalized.length}. Waiting for admin approval.`,
        'success'
      );
      this.cancelBulkUpload();
    } catch (e) {
      console.error('Bulk upload failed', e);
      this.toast.show('Bulk upload failed', 'error');
    } finally {
      this.importing = false;
      this.progress = 0;
    }
  }

  downloadBulkTemplate(): void {
    const headers = [
      'name', 'email', 'phone', 'purchaserName', 'purchaserPhone', 'accountsName', 'accountsPhone',
      'address', 'city', 'state', 'pin', 'gstin',
      'commissionType', 'commissionRate', 'status', 'notes'
    ];
    const sample = [
      'Rakesh Kumar', 'rakesh@example.com', '9876543210', 'Meena Patil', '9123456789', 'Amit Shah', '9988776655',
      'MG Road', 'Mumbai', 'Maharashtra', '400001', '',
      'percentage', '10', 'active', 'Top performer'
    ];
    const csv = [headers.join(','), sample.map((v) => this.escapeCSV(v)).join(',')].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'agent_bulk_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private normalizeBulkRow(row: Record<string, string>): any {
    const pick = (k: string) => String(row[k] || '').trim();
    const status = (pick('status') || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
    const commissionRate = Number(pick('commissionRate') || 0);

    return {
      name: pick('name'),
      email: pick('email'),
      phone: pick('phone'),
      purchaserName: pick('purchaserName'),
      purchaserPhone: pick('purchaserPhone'),
      accountsName: pick('accountsName'),
      accountsPhone: pick('accountsPhone'),
      referenceEntries: [],
      address: pick('address'),
      city: pick('city'),
      state: pick('state'),
      pin: pick('pin'),
      pan: pick('pan'),
      gstin: pick('gstin') || pick('gstNumber'),
      aadhaar: pick('aadhaar'),
      commissionType: 'percentage',
      commissionRate: Number.isFinite(commissionRate) ? commissionRate : 0,
      fixedAmount: 0,
      tieredRanges: [],
      categoryRates: [],
      minTransactionValue: 0,
      maxCommissionCap: 0,
      applicableCategories: [],
      status,
      joiningDate: new Date(),
      notes: pick('notes'),
      photos: [],
      totalSales: 0,
      totalCommissionEarned: 0,
      totalCommissionPaid: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length);
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => row[h] = (cells[idx] ?? '').trim());
      rows.push(row);
    }
    return rows;
  }

  private splitCSVLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; } else { inQuotes = !inQuotes; }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  private escapeCSV(val: string): string {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }
}

