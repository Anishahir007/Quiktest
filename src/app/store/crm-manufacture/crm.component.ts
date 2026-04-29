import { Component, OnInit, OnDestroy, ViewChild, ElementRef, HostListener, ViewEncapsulation } from '@angular/core';
import {
  collection,
  getDoc,
  getDocs,
  getFirestore,
  query,
  limit,
  where,
  writeBatch,
  doc,
  setDoc,
  Timestamp,
  deleteField
} from '@angular/fire/firestore';
import { Router, RouterModule } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { fetchTransportMastersForStore, CrmTransportMasterRow } from './crm-transport-masters.util';
import {
  fetchExistingNormalizedPhones,
  findExistingLeadIdWithPhone,
  normalizeLeadPhoneForUniqueness
} from './crm-phone-uniqueness.util';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { v4 as uuidv4 } from 'uuid';
import { BaseChartDirective } from 'ng2-charts';
import { ChartData, ChartOptions } from 'chart.js';
import { PincodeLookupService } from '../shared/pincode-lookup/pincode-lookup.service';

/** Persisted while the browser tab is open so returning from lead view keeps All Leads filters. */
interface CrmListFiltersSnapshot {
  v: 1;
  activeTab: 'overview' | 'all-leads' | 'reports';
  leadSearchTerm: string;
  leadStageFilter: string;
  leadSourceFilter: string;
  leadCityFilter: string;
  leadStateFilter: string;
  leadCreatedDateFilter: string;
  leadAgencyFilter: string;
  leadCustomerTypeFilter: string;
  leadActivityTypeFilter: string;
  leadActivityDateFilter: string;
  leadExcludeDnp: boolean;
}

@Component({
  selector: 'app-crm',
  standalone: true,
  imports: [FormsModule, CommonModule, RouterModule, DynamicTableComponent, BaseChartDirective],
  templateUrl: './crm.component.html',
  styleUrl: './crm.component.css',
  encapsulation: ViewEncapsulation.None
})
export class CrmComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  storeId!: string;
  customers: any[] = [];
  loading = true;

  userRole: string | null = null; // 👈 Track user role
  currentUserId: string | null = null; // 👈 Track user ID
  currentUserName = '';
  managerTeamUserIds = new Set<string>();
  allowedModules: Set<string> | null = null;

  // CSV modal state
  csvPreview: Record<string, string>[] = [];
  csvHeaders: string[] = [];
  showCsvModal = false;
  importing = false;
  progress = 0;
  leadSummary = {
    total: { count: 0, delta: 0 },
    converted: { count: 0, delta: 0 },
    lost: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 }
  };

  customerFilters: {
    field: string;
    label: string;
    type: 'select' | 'text' | 'dateRange';
    options?: string[];
  }[] = [];

  tableColumns = [
    { field: 'fullName', label: 'Name' },
    { field: 'assignedToName', label: 'Assigned To' },
    { field: 'phone', label: 'Phone' },
    { field: 'email', label: 'Email' },
    { field: 'stage', label: 'Stage' },
    { field: 'leadScore', label: 'Score' },
    { field: 'city', label: 'City' },
    { field: 'state', label: 'State' },
    { field: 'source', label: 'Source' }, 
    { field: 'createdAt', label: 'Joined', type: 'date' }
  ];
  activeTab: 'overview' | 'all-leads' | 'reports' = 'overview';
  readonly stageOptions = ['new', 'contacted', 'qualified', 'won', 'lost'];
  readonly leadSourceOptions = [
    'Online Store',
    'Offline',
    'WhatsApp',
    'Meta',
    'YouTube',
    'Referral',
    'Exhibition'
  ];
  readonly customerTypeDropdownOptions = [
    'Retailer',
    'Wholesaler',
    'Family Store',
    'E-commerce',
    'Chain Store',
    'Website'
  ];
  leadSearchTerm = '';
  leadStageFilter = '';
  leadSourceFilter = '';
  leadCityFilter = '';
  leadStateFilter = '';
  leadCreatedDateFilter = '';
  /** Manufacturer only: filter leads by agent (stores/agents) */
  leadAgencyFilter = '';
  /** Manufacturer only: filter leads by customer type */
  leadCustomerTypeFilter = '';
  /** Filter by CRM activity type on lead (e.g. dnp-activity) — same model as admin CRM */
  leadActivityTypeFilter = '';
  /** When activity type is set: optional date (YYYY-MM-DD) when activity was recorded */
  leadActivityDateFilter = '';
  /** Show only leads with no DNP / dnp-activity marks */
  leadExcludeDnp = false;
  storeType: 'retailer' | 'manufacturer' | 'wholesaler' | string = 'retailer';
  agentsList: Array<{ id: string; name: string }> = [];
  transportMastersList: CrmTransportMasterRow[] = [];
  selectedLeadIds = new Set<string>();

  /** Store users for bulk assign (same source as lead view → Assign owner). */
  assignableStoreUsers: Array<{ id: string; name: string; email?: string }> = [];
  showBulkAssignModal = false;
  bulkAssignSelectedUserId = '';
  showEditLeadModal = false;
  editLeadId: string | null = null;
  editLeadForm: any = {
    firstName: '',
    lastName: '',
    companyName: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    anniversaryDate: '',
    city: '',
    state: '',
    pin: '',
    source: '',
    referralDetails: '',
    stage: 'new',
    transporterName: '',
    customerGstNumber: '',
    gstNumber: '',
    gstPercent: '',
    transportMasterId: '',
    customerType: '',
    agencyName: '',
    agencyId: ''
  };
  showFilters = false;
  showColumns = false;
  private lastResolvedEditPin = '';
  editPinLookupError = '';
  visibleColumns: Record<string, boolean> = {
    name: true,
    assignedToName: true,
    companyName: true,
    phone: true,
    email: true,
    source: true,
    stage: true,
    score: true,
    city: false,
    state: false,
    createdAt: false,
    agency: false,
    customerType: false
  };

  stageBarData: ChartData<'bar'> = {
    labels: ['New', 'Contacted', 'Qualified', 'Won', 'Lost'],
    datasets: [{ data: [0, 0, 0, 0, 0], label: 'Leads by Stage', backgroundColor: '#16a34a' }]
  };
  stageBarOptions: ChartOptions<'bar'> = {
    responsive: true,
    plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true } }
  };

  sourceDoughnutData: ChartData<'doughnut'> = {
    labels: [],
    datasets: [{ data: [] }]
  };
  sourceDoughnutOptions: ChartOptions<'doughnut'> = {
    plugins: { legend: { position: 'bottom' } }
  };

  // ===== Reports (Admin-like, store-data driven) =====
  leadTrendData: ChartData<'line'> = { labels: [], datasets: [] };
  leadTrendOptions: ChartOptions<'line'> = {
    responsive: true,
    plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
  };

  scoreBucketData: ChartData<'doughnut'> = { labels: [], datasets: [{ data: [] }] };
  scoreBucketOptions: ChartOptions<'doughnut'> = { plugins: { legend: { position: 'bottom' } } };

  topSources: Array<{ source: string; count: number; pct: number }> = [];
  stageConversionRows: Array<{ stage: string; count: number; pct: number }> = [];

  constructor(
    private router: Router,
    private authSvc: AuthService,
    private toast: ToastService,
    private firestore: Firestore,
    private pincodeLookup: PincodeLookupService
  ) {}

  async ngOnInit(): Promise<void> {
    const pathParts = location.pathname.split('/');
    this.storeId = pathParts.includes('stores') ? pathParts[pathParts.indexOf('stores') + 1] : '';
    
    if (!this.storeId) {
      alert('Invalid store ID');
      return;
    }

    // 1. Load user role and ID before loading customers
    await this.loadUserContext();
    await this.loadStoreTypeAndAgents();
    await this.loadAssignableStoreUsers();

    this.restoreLeadListFiltersFromSession();
    this.loadCustomers();
  }

  ngOnDestroy(): void {
    this.saveLeadListFiltersToSession();
  }

  private leadListFiltersStorageKey(): string {
    return `crmListFilters:v1:${this.storeId || ''}`;
  }

  private saveLeadListFiltersToSession(): void {
    if (!this.storeId || typeof sessionStorage === 'undefined') return;
    try {
      const snap: CrmListFiltersSnapshot = {
        v: 1,
        activeTab: this.activeTab,
        leadSearchTerm: this.leadSearchTerm,
        leadStageFilter: this.leadStageFilter,
        leadSourceFilter: this.leadSourceFilter,
        leadCityFilter: this.leadCityFilter,
        leadStateFilter: this.leadStateFilter,
        leadCreatedDateFilter: this.leadCreatedDateFilter,
        leadAgencyFilter: this.leadAgencyFilter,
        leadCustomerTypeFilter: this.leadCustomerTypeFilter,
        leadActivityTypeFilter: this.leadActivityTypeFilter,
        leadActivityDateFilter: this.leadActivityDateFilter,
        leadExcludeDnp: this.leadExcludeDnp,
      };
      sessionStorage.setItem(this.leadListFiltersStorageKey(), JSON.stringify(snap));
    } catch {
      /* ignore quota / private mode */
    }
  }

  private restoreLeadListFiltersFromSession(): void {
    if (!this.storeId || typeof sessionStorage === 'undefined') return;
    try {
      const raw = sessionStorage.getItem(this.leadListFiltersStorageKey());
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<CrmListFiltersSnapshot>;
      if (data.v !== 1) return;
      if (typeof data.leadSearchTerm === 'string') this.leadSearchTerm = data.leadSearchTerm;
      if (typeof data.leadStageFilter === 'string') this.leadStageFilter = data.leadStageFilter;
      if (typeof data.leadSourceFilter === 'string') this.leadSourceFilter = data.leadSourceFilter;
      if (typeof data.leadCityFilter === 'string') this.leadCityFilter = data.leadCityFilter;
      if (typeof data.leadStateFilter === 'string') this.leadStateFilter = data.leadStateFilter;
      if (typeof data.leadCreatedDateFilter === 'string') this.leadCreatedDateFilter = data.leadCreatedDateFilter;
      if (typeof data.leadAgencyFilter === 'string') this.leadAgencyFilter = data.leadAgencyFilter;
      if (typeof data.leadCustomerTypeFilter === 'string') this.leadCustomerTypeFilter = data.leadCustomerTypeFilter;
      if (typeof data.leadActivityTypeFilter === 'string') this.leadActivityTypeFilter = data.leadActivityTypeFilter;
      if (typeof data.leadActivityDateFilter === 'string') this.leadActivityDateFilter = data.leadActivityDateFilter;
      if (typeof data.leadExcludeDnp === 'boolean') this.leadExcludeDnp = data.leadExcludeDnp;
      if (data.activeTab === 'overview' || data.activeTab === 'all-leads' || data.activeTab === 'reports') {
        this.activeTab = data.activeTab;
      }
    } catch {
      /* ignore corrupt JSON */
    }
  }

  private clearLeadListFiltersSession(): void {
    if (!this.storeId || typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.removeItem(this.leadListFiltersStorageKey());
    } catch {
      /* ignore */
    }
  }

  get isManufacturerStore(): boolean {
    return this.storeType === 'manufacturer';
  }

  private async loadStoreTypeAndAgents(): Promise<void> {
    try {
      const db = getFirestore();
      const storeSnap = await getDoc(doc(db, 'stores', this.storeId));
      if (storeSnap.exists()) {
        const info: any = storeSnap.data();
        const type = String(info?.type || '').toLowerCase();
        if (type.includes('manufactur')) this.storeType = 'manufacturer';
        else if (type.includes('wholesale')) this.storeType = 'wholesaler';
        else if (type.includes('retail')) this.storeType = 'retailer';
        else this.storeType = 'retailer';
      }
    } catch {
      this.storeType = 'retailer';
    }

    if (!this.isManufacturerStore) {
      this.agentsList = [];
      this.transportMastersList = [];
      return;
    }

    try {
      const db = getFirestore();
      const agentsRef = collection(db, 'stores', this.storeId, 'agents');
      const snap = await getDocs(agentsRef);
      this.agentsList = snap.docs
        .map((d) => {
          const data: any = d.data();
          const name = String(data?.name || data?.fullName || '').trim();
          return { id: d.id, name };
        })
        .filter((a) => !!a.name)
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      this.agentsList = [];
    }

    try {
      this.transportMastersList = await fetchTransportMastersForStore(this.firestore, this.storeId);
    } catch {
      this.transportMastersList = [];
    }
  }

  async loadUserContext(): Promise<void> {
    const uid = await this.authSvc.getCurrentUserId();
    this.currentUserId = uid || null;
    const rootRole = await this.authSvc.getCurrentUserRole();
    let resolvedRole = this.normalizeRole(rootRole);

    if (this.currentUserId) {
      try {
        const db = getFirestore();
        const userRef = doc(db, 'stores', this.storeId, 'users', this.currentUserId);
        const userSnap = await getDoc(userRef);
        let userData: any = null;

        if (userSnap.exists()) {
          userData = userSnap.data();
        } else {
          // Fallback for older stores where user doc id is not auth uid
          const usersRef = collection(db, 'stores', this.storeId, 'users');
          const byAuthUid = await getDocs(query(usersRef, where('authUid', '==', this.currentUserId), limit(1)));
          if (!byAuthUid.empty) {
            userData = byAuthUid.docs[0].data();
          } else {
            const byUidField = await getDocs(query(usersRef, where('uid', '==', this.currentUserId), limit(1)));
            if (!byUidField.empty) {
              userData = byUidField.docs[0].data();
            }
          }
        }

        if (userData) {
          this.currentUserName = String(userData?.name || userData?.fullName || userData?.email || '').trim();
          const roleProfileName = String(userData?.roleProfileName || '').trim();
          const storeRole = String(userData?.role || '').trim();
          resolvedRole = this.normalizeRole(roleProfileName || storeRole || resolvedRole);
          const roleProfileId = String(userData?.roleProfileId || '').trim();
          if (roleProfileId) {
            const roleSnap = await getDoc(doc(db, 'stores', this.storeId, 'roles', roleProfileId));
            if (roleSnap.exists()) {
              const modules = (roleSnap.data() as any)?.modules;
              this.allowedModules = new Set(Array.isArray(modules) ? modules : []);
            } else {
              this.allowedModules = null;
            }
          } else {
            this.allowedModules = null;
          }
          await this.loadManagerTeamMembers(this.currentUserId, this.currentUserName, resolvedRole);
        }
      } catch {
        // keep root role fallback
        this.allowedModules = null;
        this.managerTeamUserIds = new Set<string>();
      }
    }

    this.userRole = resolvedRole;
    if (!this.isSalesManagerRole) {
      this.managerTeamUserIds = new Set<string>();
    }
  }

  private async loadManagerTeamMembers(
    managerUserId: string | null,
    managerName: string,
    resolvedRole: string
  ): Promise<void> {
    if (!managerUserId) {
      this.managerTeamUserIds = new Set<string>();
      return;
    }
    if (this.normalizeRole(resolvedRole) !== 'sales manager') {
      this.managerTeamUserIds = new Set<string>();
      return;
    }
    try {
      const db = getFirestore();
      const usersRef = collection(db, 'stores', this.storeId, 'users');
      const snap = await getDocs(usersRef);
      const teamIds = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((u) => {
          const mappedManagerId = String(u?.managerUserId || '').trim();
          const mappedManagerName = String(u?.managerUserName || '').trim().toLowerCase();
          const roleName = this.normalizeRole(String(u?.roleProfileName || u?.role || ''));
          const isSalesPerson = roleName === 'sales person';
          if (!isSalesPerson) return false;
          if (mappedManagerId && mappedManagerId === managerUserId) return true;
          if (!mappedManagerId && mappedManagerName && managerName && mappedManagerName === managerName.toLowerCase()) return true;
          return false;
        })
        .map((u) => String(u.id || '').trim())
        .filter(Boolean);
      this.managerTeamUserIds = new Set(teamIds);
    } catch {
      this.managerTeamUserIds = new Set<string>();
    }
  }

  private normalizeRole(role: string | null | undefined): string {
    return String(role || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private get isRestrictedOwnLeadsRole(): boolean {
    const role = this.normalizeRole(this.userRole);
    return role === 'sales person' || role === 'sales manager';
  }

  private get isSalesManagerRole(): boolean {
    return this.normalizeRole(this.userRole) === 'sales manager';
  }

  private get isSalesPersonRole(): boolean {
    return this.normalizeRole(this.userRole) === 'sales person';
  }

  /** Team members that can receive lead assignment (aligned with `view.component` loadTeam). */
  async loadAssignableStoreUsers(): Promise<void> {
    try {
      const db = getFirestore();
      const ref = collection(db, 'stores', this.storeId, 'users');
      const snap = await getDocs(query(ref, limit(100)));
      const allUsers = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((u) => u.active !== false);
      const filteredUsers = this.isSalesManagerRole
        ? allUsers.filter((u) => {
            const id = String(u?.id || '').trim();
            const roleName = this.normalizeRole(String(u?.roleProfileName || u?.role || ''));
            return this.managerTeamUserIds.has(id) && roleName === 'sales person';
          })
        : allUsers;
      this.assignableStoreUsers = filteredUsers
        .map((u) => ({
          id: u.id,
          name: String(u.name || u.fullName || u.email || 'User').trim(),
          email: u.email ? String(u.email) : undefined
        }))
        .filter((u) => !!u.name)
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {
      console.warn('Failed to load assignable store users', e);
      this.assignableStoreUsers = [];
    }
  }

  private get isAdminLikeRole(): boolean {
    const role = this.normalizeRole(this.userRole);
    return role === 'admin' || role === 'store admin' || role === 'store owner';
  }

  private hasModuleAccess(moduleKey: string): boolean {
    if (!this.allowedModules || this.allowedModules.size === 0) return true;
    if (this.allowedModules.has(moduleKey)) return true;
    if (moduleKey.startsWith('crm.') && this.allowedModules.has('crm')) return true;
    return false;
  }

  get canCreateLeads(): boolean {
    return this.hasModuleAccess('crm.create');
  }

  get canEditLeads(): boolean {
    return this.hasModuleAccess('crm.edit');
  }

  get canViewCrmReports(): boolean {
    return this.hasModuleAccess('crm.reports');
  }

  get canAccessTransportMaster(): boolean {
    return this.hasModuleAccess('crm.transportMaster');
  }

  /**
   * Only store-level administrators may delete leads (UI + deleteLead guard).
   * Matches typical store roles: admin, store admin, store owner.
   */
  get canDeleteLeads(): boolean {
    return this.hasModuleAccess('crm.delete') && this.isAdminLikeRole;
  }

  /** Same idea as admin CRM: only managers/admins may bulk assign or unassign. */
  get canBulkAssignLeads(): boolean {
    // Sales person is never allowed to assign/unassign leads.
    if (this.isSalesPersonRole) return false;
    return this.hasModuleAccess('crm.bulkAssign');
  }

  get selectedBulkLeadCount(): number {
    return this.selectedLeadIds.size;
  }

  get canUseBulkUpload(): boolean {
    return this.hasModuleAccess('crm.bulkUpload');
  }

  async loadCustomers() {
    this.loading = true;
    try {
      const db = getFirestore();
      const customerCollectionRef = collection(db, 'stores', this.storeId, 'customers');
      
      let customersQuery: any;

      if (this.isSalesPersonRole && this.currentUserId) {
        // Sales person: ONLY show leads assigned to self
        customersQuery = query(
          customerCollectionRef, 
          where('assignedToUserId', '==', this.currentUserId)
        );
      } else {
        // Sales manager + Admin + others: load all first
        customersQuery = customerCollectionRef;
      }
      
      const snap = await getDocs(customersQuery); // 👈 Use the constructed query
      
      let rows = snap.docs.map(doc => {
        const data: any = doc.data();
        const assignedToName = String(
          data.assignedToName ||
          data.assignedTo ||
          data.ownerName ||
          ''
        ).trim();
        const assignedToUserId = String(
          data.assignedToUserId ||
          data.assignedUserId ||
          data.ownerUserId ||
          ''
        ).trim();
        return {
          id: doc.id,
          ...data,
          assignedToName,
          assignedToUserId,
          activities: this.normalizeLeadActivities(data.activities),
          stage: String(data.stage || data.pipelineStage || 'new').toLowerCase(),
          leadScore: Number(data.leadScore ?? this.getScoreByStage(String(data.stage || data.pipelineStage || 'new').toLowerCase())),
          fullName: `${data.firstName || ''} ${data.lastName || ''}`.trim(),
          createdAt: data.createdAt?.toDate?.() || null
        };
      });

      // Sales manager: show only own assigned leads + direct team members' assigned leads.
      if (this.isSalesManagerRole) {
        const allowedAssigneeIds = new Set<string>([
          ...(this.currentUserId ? [this.currentUserId] : []),
          ...Array.from(this.managerTeamUserIds),
        ]);
        rows = rows.filter((lead: any) => {
          const assignedToUserId = String(lead?.assignedToUserId || '').trim();
          if (!assignedToUserId) return false;
          return allowedAssigneeIds.has(assignedToUserId);
        });
      }
      // Admin-like: keep all leads as-is (assigned + unassigned)
      if (this.isAdminLikeRole) {
        // no-op, explicit for clarity
      }

   this.customers = rows.sort((a, b) => {
  const aTime = a.createdAt?.getTime?.() ?? 0;
  const bTime = b.createdAt?.getTime?.() ?? 0;
  return bTime - aTime;
});

      this.generateFilterOptions();
      this.computeLeadSummary();
      this.computeCharts();
      this.computeReports();
    } catch (err) {
      console.error('Failed to load customers:', err);
      // NOTE: For security, if the sales-person query fails (e.g., due to Firestore index issues), 
      // you might want to show an error instead of falling back, or ensure robust indexing.
    } finally {
      this.loading = false;
    }
  }

  generateFilterOptions() {
    const getUnique = (field: string) =>
      [...new Set(this.customers.map(c => c[field]).filter(Boolean))];

    this.customerFilters = [
      {
        field: 'stage',
        label: 'Stage',
        type: 'select',
        options: ['new', 'contacted', 'qualified', 'won', 'lost']
      },
      {
        field: 'source',
        label: 'Source',
        type: 'select',
        options: getUnique('source')
      },
      {
        field: 'state',
        label: 'State',
        type: 'select',
        options: getUnique('state')
      },
      
      {
        field: 'city',
        label: 'City',
        type: 'select',
        options: getUnique('city')
      },
      {
        field: 'phone',
        label: 'Phone',
        type: 'text'
      },
      {
        field: 'email',
        label: 'Email',
        type: 'text'
      },
      {
        field: 'createdAt',
        label: 'Joined',
        type: 'dateRange'
      }
    ];
  }

  private computeLeadSummary() {
    const total = this.customers.length;
    let converted = 0;
    let lost = 0;
    let inactive = 0;

    let totalDelta = 0;
    let convertedDelta = 0;
    let lostDelta = 0;
    let inactiveDelta = 0;

    this.customers.forEach(customer => {
      const bucket = this.classifyLead(customer);

      const created = this.ensureDate(customer.createdAt);
      const isRecent = this.isDateWithin(created, 7);

      if (isRecent) totalDelta++;

      if (bucket === 'converted') {
        converted++;
        if (isRecent) convertedDelta++;
      } else if (bucket === 'lost') {
        lost++;
        if (isRecent) lostDelta++;
      } else if (bucket === 'inactive') {
        inactive++;
        if (isRecent) inactiveDelta++;
      }
    });

    this.leadSummary = {
      total: { count: total, delta: totalDelta },
      converted: { count: converted, delta: convertedDelta },
      lost: { count: lost, delta: lostDelta },
      inactive: { count: inactive, delta: inactiveDelta }
    };
  }

  private computeCharts() {
    const stageCounts: Record<string, number> = {
      new: 0,
      contacted: 0,
      qualified: 0,
      won: 0,
      lost: 0
    };
    const sourceCounts: Record<string, number> = {};

    this.customers.forEach((lead) => {
      const stage = String(lead.stage || 'new').toLowerCase();
      if (stageCounts[stage] !== undefined) stageCounts[stage]++;
      const src = String(lead.source || 'Unknown');
      sourceCounts[src] = (sourceCounts[src] || 0) + 1;
    });

    this.stageBarData = {
      labels: ['New', 'Contacted', 'Qualified', 'Won', 'Lost'],
      datasets: [{
        data: [
          stageCounts['new'],
          stageCounts['contacted'],
          stageCounts['qualified'],
          stageCounts['won'],
          stageCounts['lost']
        ],
        label: 'Leads by Stage',
        backgroundColor: ['#64748b', '#3b82f6', '#0ea5e9', '#16a34a', '#ef4444']
      }]
    };

    this.sourceDoughnutData = {
      labels: Object.keys(sourceCounts),
      datasets: [{ data: Object.values(sourceCounts) }]
    };
  }

  private computeReports() {
    // === Weekly trend (last 8 weeks) ===
    const weeks = 8;
    const now = new Date();
    const labels: string[] = [];
    const buckets: number[] = new Array(weeks).fill(0);

    // start from Monday of current week
    const startOfWeek = new Date(now);
    const day = (startOfWeek.getDay() + 6) % 7; // Monday=0
    startOfWeek.setDate(startOfWeek.getDate() - day);
    startOfWeek.setHours(0, 0, 0, 0);

    for (let i = weeks - 1; i >= 0; i--) {
      const d = new Date(startOfWeek);
      d.setDate(d.getDate() - i * 7);
      labels.push(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    this.customers.forEach((lead) => {
      const created = this.ensureDate(lead.createdAt);
      if (!created) return;
      const diffWeeks = Math.floor((startOfWeek.getTime() - created.getTime()) / (7 * 86400000));
      const idx = weeks - 1 - diffWeeks;
      if (idx >= 0 && idx < weeks) buckets[idx] += 1;
    });

    this.leadTrendData = {
      labels,
      datasets: [{
        data: buckets,
        label: 'New Leads',
        borderColor: '#009245',
        backgroundColor: 'rgba(0,146,69,0.12)',
        fill: true,
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 5
      }]
    };

    // === Score buckets ===
    const scoreBuckets = [
      { label: '0-20', min: 0, max: 20, count: 0, color: '#ef4444' },
      { label: '21-40', min: 21, max: 40, count: 0, color: '#f59e0b' },
      { label: '41-60', min: 41, max: 60, count: 0, color: '#06b6d4' },
      { label: '61-80', min: 61, max: 80, count: 0, color: '#3b82f6' },
      { label: '81-100', min: 81, max: 100, count: 0, color: '#16a34a' }
    ];

    this.customers.forEach((lead) => {
      const s = Math.max(0, Math.min(100, Number(lead.leadScore ?? 0) || 0));
      const b = scoreBuckets.find(x => s >= x.min && s <= x.max);
      if (b) b.count++;
    });

    this.scoreBucketData = {
      labels: scoreBuckets.map(b => b.label),
      datasets: [{
        data: scoreBuckets.map(b => b.count),
        backgroundColor: scoreBuckets.map(b => b.color),
        borderWidth: 0
      }]
    };

    // === Stage conversion ===
    const counts = this.stageCounts;
    const total = this.customers.length || 1;
    const rows = [
      { stage: 'New', count: counts.new },
      { stage: 'Contacted', count: counts.contacted },
      { stage: 'Qualified', count: counts.qualified },
      { stage: 'Won', count: counts.won },
      { stage: 'Lost', count: counts.lost }
    ].map(r => ({ ...r, pct: (r.count / total) * 100 }));
    this.stageConversionRows = rows;

    // === Top sources ===
    const sourceCounts: Record<string, number> = {};
    this.customers.forEach(l => {
      const src = String(l.source || 'Unknown');
      sourceCounts[src] = (sourceCounts[src] || 0) + 1;
    });
    this.topSources = Object.entries(sourceCounts)
      .map(([source, count]) => ({ source, count, pct: (count / total) * 100 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }

  private classifyLead(customer: any): 'converted' | 'lost' | 'inactive' | 'active' {
    const rawStatus = (customer?.stage ||
      customer?.pipelineStage ||
      customer?.status ||
      customer?.leadStatus ||
      'new').toString().toLowerCase();

    const convertedFlags = ['won', 'converted', 'customer', 'closed - won'];
    if (convertedFlags.some(flag => rawStatus.includes(flag))) {
      return 'converted';
    }

    const lostFlags = ['lost', 'closed - lost', 'disqualified', 'dead'];
    if (lostFlags.some(flag => rawStatus.includes(flag))) {
      return 'lost';
    }

    const inactiveFlags = ['inactive', 'cold', 'dormant', 'sleep', 'stale'];
    if (inactiveFlags.some(flag => rawStatus.includes(flag))) {
      return 'inactive';
    }

    const lastInteraction = this.getLastInteractionDate(customer);
    if (lastInteraction) {
      const days =
        (Date.now() - lastInteraction.getTime()) / (1000 * 60 * 60 * 24);
      if (days >= 60) return 'inactive';
    }

    return 'active';
  }

  private getScoreByStage(stage: string): number {
    const stageScores: Record<string, number> = {
      new: 20,
      contacted: 40,
      qualified: 65,
      won: 95,
      lost: 5
    };
    return stageScores[stage] ?? 20;
  }

  private getLastInteractionDate(customer: any): Date | null {
    const possibleFields = [
      'lastInteractionAt',
      'lastContactAt',
      'updatedAt',
      'createdAt'
    ];

    for (const field of possibleFields) {
      const value = customer?.[field];
      if (!value) continue;
      if (value instanceof Date) return value;
      if (typeof value?.toDate === 'function') return value.toDate();
      const date = new Date(value);
      if (!isNaN(date.getTime())) return date;
    }

    return null;
  }

  private ensureDate(value: any): Date | null {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value?.toDate === 'function') {
      try { return value.toDate(); } catch { return null; }
    }
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  /** Normalize activities array from Firestore (timestamps → Date) for filtering — aligned with admin CRM */
  private normalizeLeadActivities(raw: any): any[] {
    if (!raw || !Array.isArray(raw)) return [];
    return raw.map((activity: any) => ({
      ...activity,
      timestamp: this.ensureDate(activity?.timestamp) ?? activity?.timestamp
    }));
  }

  getTotalDnpCount(lead: any): number {
    if (!lead?.activities || !Array.isArray(lead.activities)) return 0;
    return lead.activities.filter((a: any) => a?.type === 'dnp-activity').length;
  }

  getDnpCountForCurrentStage(lead: any): number {
    if (!lead?.activities || !Array.isArray(lead.activities)) return 0;
    const stage = String(lead.stage || '').toLowerCase();
    return lead.activities.filter(
      (a: any) => a?.type === 'dnp-activity' && String(a.stage || '').toLowerCase() === stage
    ).length;
  }

  private leadMatchesActivityFilter(lead: any, activityType: string, activityDate: string): boolean {
    if (!activityType) return true;
    if (!lead?.activities || !Array.isArray(lead.activities)) return false;
    if (activityDate) {
      return lead.activities.some((activity: any) => {
        if (activity?.type !== activityType) return false;
        const ts = this.ensureDate(activity?.timestamp);
        if (!ts) return false;
        const y = ts.getFullYear();
        const m = String(ts.getMonth() + 1).padStart(2, '0');
        const d = String(ts.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}` === activityDate;
      });
    }
    return lead.activities.some((a: any) => a?.type === activityType);
  }

  onLeadActivityTypeChange(value: string): void {
    this.leadActivityTypeFilter = value || '';
    if (!this.leadActivityTypeFilter) this.leadActivityDateFilter = '';
  }

  private isDateWithin(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }

  setTab(tab: 'overview' | 'all-leads' | 'reports') {
    if (tab === 'reports' && !this.canViewCrmReports) {
      this.toast.show('You do not have access to CRM reports', 'error');
      return;
    }
    if (tab === 'reports') {
      this.goToReportsPage();
      return;
    }
    this.activeTab = tab;
  }

  goToReportsPage(): void {
    if (!this.canViewCrmReports) {
      this.toast.show('You do not have access to CRM reports', 'error');
      return;
    }
    this.router.navigate(['/stores', this.storeId, 'crm', 'reports']);
  }

  get recentLeads(): any[] {
    return [...this.customers]
      .sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0))
      .slice(0, 8);
  }

  get filteredAllLeads(): any[] {
    const q = this.leadSearchTerm.trim().toLowerCase();
    return this.customers.filter((lead) => {
      if (this.leadStageFilter && String(lead.stage || '').toLowerCase() !== this.leadStageFilter) {
        return false;
      }
      if (this.leadSourceFilter && String(lead.source || '').toLowerCase() !== this.leadSourceFilter.toLowerCase()) {
        return false;
      }
      if (this.leadCityFilter && String(lead.city || '').toLowerCase() !== this.leadCityFilter.toLowerCase()) {
        return false;
      }
      if (this.leadStateFilter && String(lead.state || '').toLowerCase() !== this.leadStateFilter.toLowerCase()) {
        return false;
      }
      if (this.leadCreatedDateFilter) {
        const created = this.ensureDate(lead.createdAt);
        if (!created) return false;
        const y = created.getFullYear();
        const m = String(created.getMonth() + 1).padStart(2, '0');
        const d = String(created.getDate()).padStart(2, '0');
        const dateValue = `${y}-${m}-${d}`;
        if (dateValue !== this.leadCreatedDateFilter) return false;
      }
      if (!this.matchesLeadAgencyFilter(lead)) return false;
      if (!this.matchesLeadCustomerTypeFilter(lead)) return false;
      if (this.leadActivityTypeFilter) {
        if (!this.leadMatchesActivityFilter(lead, this.leadActivityTypeFilter, this.leadActivityDateFilter)) {
          return false;
        }
      }
      if (this.leadExcludeDnp && this.getTotalDnpCount(lead) > 0) return false;
      if (!q) return true;
      const hay = [
        lead.fullName,
        lead.companyName,
        lead.company,
        lead.phone,
        lead.email,
        lead.source,
        this.isManufacturerStore ? lead.agencyName : '',
        this.isManufacturerStore ? lead.customerType : ''
      ]
        .map((v) => String(v || '').toLowerCase())
        .join(' ');
      return hay.includes(q);
    });
  }

  private matchesLeadAgencyFilter(lead: any): boolean {
    if (!this.isManufacturerStore || !this.leadAgencyFilter) return true;
    if (this.leadAgencyFilter === '__none__') {
      return !String(lead.agencyName || '').trim() && !String(lead.agencyId || '').trim();
    }
    const agent = this.agentsList.find((a) => a.id === this.leadAgencyFilter);
    const expectedName = agent?.name || '';
    if (String(lead.agencyId || '').trim() === this.leadAgencyFilter) return true;
    if (
      !String(lead.agencyId || '').trim() &&
      expectedName &&
      String(lead.agencyName || '').trim() === expectedName
    ) {
      return true;
    }
    return false;
  }

  private matchesLeadCustomerTypeFilter(lead: any): boolean {
    if (!this.isManufacturerStore || !this.leadCustomerTypeFilter) return true;
    if (this.leadCustomerTypeFilter === '__none__') {
      return !String(lead.customerType || '').trim();
    }
    return String(lead.customerType || '').trim().toLowerCase() === this.leadCustomerTypeFilter.toLowerCase();
  }

  /** Manufacturer reports: lead counts per configured agent */
  get selectedLeadAgencyFilterLabel(): string {
    if (!this.isManufacturerStore || !this.leadAgencyFilter) return '';
    if (this.leadAgencyFilter === '__none__') return 'No agent';
    return this.agentsList.find((a) => a.id === this.leadAgencyFilter)?.name || '';
  }

  get selectedLeadCustomerTypeFilterLabel(): string {
    if (!this.isManufacturerStore || !this.leadCustomerTypeFilter) return '';
    if (this.leadCustomerTypeFilter === '__none__') return 'No customer type';
    return this.leadCustomerTypeFilter;
  }

  get customerTypeOptions(): string[] {
    return [...new Set(this.customers.map((c) => String(c.customerType || '').trim()).filter(Boolean))].sort();
  }

  get leadsByAgentRows(): Array<{ key: string; label: string; count: number }> {
    if (!this.isManufacturerStore) return [];
    const rows: Array<{ key: string; label: string; count: number }> = [];
    for (const a of this.agentsList) {
      const count = this.customers.filter((c) => {
        if (String(c.agencyId || '').trim() === a.id) return true;
        if (!String(c.agencyId || '').trim() && String(c.agencyName || '').trim() === a.name) return true;
        return false;
      }).length;
      rows.push({ key: a.id, label: a.name, count });
    }
    const unassigned = this.customers.filter(
      (c) => !String(c.agencyId || '').trim() && !String(c.agencyName || '').trim()
    ).length;
    if (unassigned > 0) rows.push({ key: '__none__', label: 'No agent', count: unassigned });
    const knownIds = new Set(this.agentsList.map((a) => a.id));
    const knownNames = new Set(this.agentsList.map((a) => a.name));
    const other = this.customers.filter((c) => {
      const id = String(c.agencyId || '').trim();
      const name = String(c.agencyName || '').trim();
      if (!id && !name) return false;
      if (id && knownIds.has(id)) return false;
      if (!id && name && knownNames.has(name)) return false;
      return true;
    }).length;
    if (other > 0) rows.push({ key: '__other__', label: 'Other / unmatched', count: other });
    return rows.sort((a, b) => b.count - a.count);
  }

  get stageCounts() {
    return {
      new: this.customers.filter(c => c.stage === 'new').length,
      contacted: this.customers.filter(c => c.stage === 'contacted').length,
      qualified: this.customers.filter(c => c.stage === 'qualified').length,
      won: this.customers.filter(c => c.stage === 'won').length,
      lost: this.customers.filter(c => c.stage === 'lost').length
    };
  }

  get funnelStages() {
    const counts = this.stageCounts;
    return [
      { key: 'new', label: 'New', count: counts.new, width: 100, color: '#64748b' },
      { key: 'contacted', label: 'Contacted', count: counts.contacted, width: 88, color: '#3b82f6' },
      { key: 'qualified', label: 'Qualified', count: counts.qualified, width: 76, color: '#06b6d4' },
      { key: 'won', label: 'Won', count: counts.won, width: 64, color: '#16a34a' },
      { key: 'lost', label: 'Lost', count: counts.lost, width: 52, color: '#ef4444' }
    ];
  }

  get avgLeadScore(): number {
    if (!this.customers.length) return 0;
    const total = this.customers.reduce((sum, c) => sum + (Number(c?.leadScore) || 0), 0);
    return total / this.customers.length;
  }

  get qualificationRate(): number {
    if (!this.customers.length) return 0;
    return (this.stageCounts.qualified / this.customers.length) * 100;
  }

  async updateLeadStage(lead: any, stage: string) {
    if (!this.canEditLeads) {
      this.toast.show('You do not have permission to edit leads', 'error');
      return;
    }
    try {
      const db = getFirestore();
      await setDoc(
        doc(db, 'stores', this.storeId, 'customers', lead.id),
        {
          stage,
          pipelineStage: stage,
          leadScore: this.getScoreByStage(stage),
          updatedAt: Timestamp.now()
        },
        { merge: true }
      );
      lead.stage = stage;
      lead.pipelineStage = stage;
      lead.leadScore = this.getScoreByStage(stage);
      this.computeLeadSummary();
      this.computeCharts();
      this.toast.show('Lead stage updated', 'success');
    } catch (e) {
      this.toast.show('Failed to update lead stage', 'error');
    }
  }

  async deleteLead(lead: any) {
    if (!this.canDeleteLeads) {
      this.toast.show('Only Admin / Store Admin can delete leads', 'error');
      return;
    }
    const yes = confirm(`Delete lead "${lead.fullName || lead.firstName || 'this lead'}"?`);
    if (!yes) return;
    try {
      const db = getFirestore();
      const batch = writeBatch(db);
      batch.delete(doc(db, 'stores', this.storeId, 'customers', lead.id));
      await batch.commit();
      this.customers = this.customers.filter(c => c.id !== lead.id);
      this.generateFilterOptions();
      this.computeLeadSummary();
      this.computeCharts();
      this.toast.show('Lead deleted', 'success');
    } catch {
      this.toast.show('Failed to delete lead', 'error');
    }
  }

  openLead(lead: any) {
    this.router.navigate([`/stores/${this.storeId}/crm/view/${lead.id}`]);
  }

  goToAddLead() {
    if (!this.canCreateLeads) {
      this.toast.show('You do not have permission to add leads', 'error');
      return;
    }
    this.router.navigate([`/stores/${this.storeId}/crm/add`]);
  }

  goToTransportMaster() {
    if (!this.canAccessTransportMaster) {
      this.toast.show('You do not have permission to access transport master', 'error');
      return;
    }
    const url = this.router.serializeUrl(
      this.router.createUrlTree(['/stores', this.storeId, 'crm', 'transport-master'])
    );
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  openEditLead(lead: any) {
    if (!this.canEditLeads) {
      this.toast.show('You do not have permission to edit leads', 'error');
      return;
    }
    this.editLeadId = lead?.id || null;
    let agencyId = String(lead?.agencyId || '').trim();
    const agencyNameStr = String(lead?.agencyName || '').trim();
    if (!agencyId && agencyNameStr && this.agentsList.length) {
      const found = this.agentsList.find((a) => a.name === agencyNameStr);
      if (found) agencyId = found.id;
    }
    this.editLeadForm = {
      firstName: lead?.firstName ?? this.splitFullNameFirst(lead?.fullName),
      lastName: lead?.lastName ?? this.splitFullNameLast(lead?.fullName),
      companyName: lead?.companyName ?? lead?.company ?? '',
      phone: lead?.phone ?? '',
      email: lead?.email ?? '',
      dateOfBirth: lead?.dateOfBirth ?? '',
      anniversaryDate: lead?.anniversaryDate ?? '',
      city: lead?.city ?? '',
      state: lead?.state ?? '',
      pin: lead?.pin ?? '',
      source: lead?.source ?? '',
      referralDetails: lead?.referralDetails ?? '',
      stage: lead?.stage ?? lead?.pipelineStage ?? 'new',
      transporterName: lead?.transporterName ?? '',
      customerGstNumber: lead?.customerGstNumber ?? '',
      gstNumber: lead?.gstNumber ?? '',
      gstPercent: lead?.gstPercent ?? '',
      transportMasterId: lead?.transportMasterId ?? '',
      customerType: lead?.customerType ?? '',
      agencyName: agencyNameStr,
      agencyId
    };
    this.showEditLeadModal = true;
    this.editPinLookupError = '';
  }

  async onEditPinInputChange(pinValue: string): Promise<void> {
    const pin = String(pinValue || '').replace(/\D+/g, '').slice(0, 6);
    this.editLeadForm.pin = pin;
    this.editPinLookupError = '';
    if (pin.length !== 6) {
      this.lastResolvedEditPin = '';
      return;
    }
    if (this.lastResolvedEditPin === pin) return;
    try {
      const result = await this.pincodeLookup.lookupByPincode(pin);
      this.editLeadForm.state = result.state || this.editLeadForm.state || '';
      // District is mapped to city to keep CRM schema stable.
      this.editLeadForm.city = result.district || this.editLeadForm.city || '';
      this.lastResolvedEditPin = pin;
    } catch {
      this.lastResolvedEditPin = '';
      this.editPinLookupError = 'Wrong pincode';
    }
  }

  onEditTransportMasterSelect(masterId: string): void {
    const id = String(masterId || '').trim();
    this.editLeadForm.transportMasterId = id;
    if (!id) {
      this.editLeadForm.transporterName = '';
      this.editLeadForm.gstNumber = '';
      return;
    }
    const m = this.transportMastersList.find((t) => t.id === id);
    if (!m) {
      return;
    }
    this.editLeadForm.transporterName = m.name;
    this.editLeadForm.gstNumber = m.gstNumber;
  }

  onEditAgencySelect(agentId: string): void {
    const id = String(agentId || '').trim();
    if (!id) {
      this.editLeadForm.agencyName = '';
      return;
    }
    const ag = this.agentsList.find((a) => a.id === id);
    this.editLeadForm.agencyName = ag?.name || '';
  }

  closeEditLead() {
    this.showEditLeadModal = false;
    this.editLeadId = null;
  }

  private splitFullNameFirst(fullName?: string): string {
    const s = String(fullName || '').trim();
    if (!s) return '';
    return s.split(/\s+/)[0] || '';
  }

  private splitFullNameLast(fullName?: string): string {
    const s = String(fullName || '').trim();
    if (!s) return '';
    const parts = s.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return '';
    return parts.slice(1).join(' ');
  }

  async saveEditLead() {
    if (!this.canEditLeads) {
      this.toast.show('You do not have permission to edit leads', 'error');
      return;
    }
    if (!this.editLeadId) return;
    if (!this.editLeadForm.firstName || !this.editLeadForm.phone || !this.editLeadForm.city || !this.editLeadForm.state) {
      this.toast.show('Please fill required fields: Name, Phone, City, State', 'error');
      return;
    }

    const stage = String(this.editLeadForm.stage || 'new').toLowerCase();
    const source = String(this.editLeadForm.source || '').trim();
    const isReferral = source.toLowerCase() === 'referral';
    const gstPercentRaw = this.editLeadForm.gstPercent;
    const gstPercent =
      gstPercentRaw === '' || gstPercentRaw === null || gstPercentRaw === undefined ? null : Number(gstPercentRaw);

    try {
      const db = getFirestore();
      const phoneTrim = String(this.editLeadForm.phone || '').trim();
      const dupId = await findExistingLeadIdWithPhone(db, this.storeId, phoneTrim, this.editLeadId);
      if (dupId) {
        this.toast.show('This phone number already exists for another lead.', 'error');
        return;
      }

      const payload: any = {
        firstName: String(this.editLeadForm.firstName || '').trim(),
        lastName: String(this.editLeadForm.lastName || '').trim() || undefined,
        companyName: String(this.editLeadForm.companyName || '').trim() || undefined,
        phone: phoneTrim,
        email: String(this.editLeadForm.email || '').trim() || undefined,
        dateOfBirth: String(this.editLeadForm.dateOfBirth || '').trim() || deleteField(),
        anniversaryDate: String(this.editLeadForm.anniversaryDate || '').trim() || deleteField(),
        city: String(this.editLeadForm.city || '').trim() || undefined,
        state: String(this.editLeadForm.state || '').trim() || undefined,
        pin: String(this.editLeadForm.pin || '').trim() || undefined,
        source,
        referralDetails: isReferral
          ? (String(this.editLeadForm.referralDetails || '').trim() || undefined)
          : deleteField(),
        stage,
        pipelineStage: stage,
        leadScore: this.getScoreByStage(stage),
        transporterName: String(this.editLeadForm.transporterName || '').trim() || undefined,
        customerGstNumber:
          String(this.editLeadForm.customerGstNumber || '').trim() || deleteField(),
        gstNumber: String(this.editLeadForm.gstNumber || '').trim() || deleteField(),
        gstPercent,
        updatedAt: Timestamp.now()
      };

      if (this.isManufacturerStore) {
        payload.customerType = String(this.editLeadForm.customerType || '').trim() || undefined;
        const selId = String(this.editLeadForm.agencyId || '').trim();
        if (selId) {
          const ag = this.agentsList.find((a) => a.id === selId);
          payload.agencyId = selId;
          payload.agencyName = ag?.name || String(this.editLeadForm.agencyName || '').trim() || undefined;
        } else {
          payload.agencyId = deleteField();
          payload.agencyName = deleteField();
        }
        const tmId = String(this.editLeadForm.transportMasterId || '').trim();
        payload.transportMasterId = tmId ? tmId : deleteField();
      } else {
        payload.agencyName = String(this.editLeadForm.agencyName || '').trim() || undefined;
        payload.transportMasterId = deleteField();
      }

      // strip undefined (Firestore doesn't allow it)
      const cleaned = this.stripUndefinedDeep(payload);
      await setDoc(doc(db, 'stores', this.storeId, 'customers', this.editLeadId), cleaned, { merge: true });

      await this.loadCustomers();
      this.toast.show('Lead updated', 'success');
      this.closeEditLead();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to update lead', 'error');
    }
  }

  private stripUndefinedDeep<T>(value: T): T {
    if (value === undefined) return value;
    if (value === null) return value;
    if (Array.isArray(value)) return value.map((v) => this.stripUndefinedDeep(v)) as unknown as T;
    if (typeof value === 'object') {
      const proto = Object.getPrototypeOf(value);
      const isPlainObject = proto === Object.prototype || proto === null;
      if (!isPlainObject) return value;
      const out: any = {};
      for (const [k, v] of Object.entries(value as any)) {
        if (v === undefined) continue;
        out[k] = this.stripUndefinedDeep(v);
      }
      return out;
    }
    return value;
  }

  getStageLabel(stage: string): string {
    const normalized = String(stage || '').toLowerCase();
    const map: Record<string, string> = {
      new: 'New',
      contacted: 'Contacted',
      qualified: 'Qualified',
      won: 'Won',
      lost: 'Lost'
    };
    return map[normalized] || 'New';
  }

  getStageBadgeClass(stage: string): string {
    const normalized = String(stage || '').toLowerCase();
    return `stage-badge-${normalized}`;
  }

  getCompanyName(lead: any): string {
    return String(
      lead?.companyName ||
      lead?.company ||
      lead?.businessName ||
      lead?.shopName ||
      '-'
    );
  }

  toggleLeadSelection(leadId: string, checked: boolean) {
    if (checked) this.selectedLeadIds.add(leadId);
    else this.selectedLeadIds.delete(leadId);
  }

  toggleSelectAll(checked: boolean) {
    if (!checked) {
      this.selectedLeadIds.clear();
      return;
    }
    this.filteredAllLeads.forEach((lead) => this.selectedLeadIds.add(lead.id));
  }

  isLeadSelected(leadId: string): boolean {
    return this.selectedLeadIds.has(leadId);
  }

  openBulkAssignModal(): void {
    if (!this.canBulkAssignLeads) {
      this.toast.show('You do not have permission to assign leads', 'error');
      return;
    }
    if (this.selectedLeadIds.size === 0) {
      this.toast.show('Please select leads to assign', 'info');
      return;
    }
    this.bulkAssignSelectedUserId = '';
    this.showBulkAssignModal = true;
  }

  closeBulkAssignModal(): void {
    this.showBulkAssignModal = false;
    this.bulkAssignSelectedUserId = '';
  }

  async bulkAssignLeadsConfirm(): Promise<void> {
    const assigneeId = (this.bulkAssignSelectedUserId || '').trim();
    if (!assigneeId) {
      this.toast.show('Please select a team member', 'error');
      return;
    }
    const ids = Array.from(this.selectedLeadIds);
    if (!ids.length) {
      this.toast.show('Please select leads to assign', 'info');
      return;
    }
    const assignee =
      this.assignableStoreUsers.find((u) => u.id === assigneeId) ||
      ({ id: assigneeId, name: 'User' } as { id: string; name: string });
    const displayName = assignee.name || 'User';

    try {
      const db = getFirestore();
      let batch = writeBatch(db);
      let ops = 0;

      for (const id of ids) {
        const ref = doc(db, 'stores', this.storeId, 'customers', id);
        const snap = await getDoc(ref);
        if (!snap.exists()) continue;
        const data = snap.data() as any;
        const prevId = String(
          data.assignedToUserId || data.assignedUserId || data.ownerUserId || ''
        ).trim();
        const activities: any[] = Array.isArray(data.activities) ? [...data.activities] : [];
        activities.push({
          type: 'assignment-change',
          timestamp: Timestamp.now(),
          from: prevId || 'unassigned',
          to: assigneeId,
          by: this.currentUserId || 'system'
        });
        batch.update(ref, {
          assignedToUserId: assigneeId,
          assignedToName: displayName,
          assignedAt: Timestamp.now(),
          activities,
          updatedAt: Timestamp.now()
        });
        ops++;
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }

      if (ops > 0) await batch.commit();

      this.toast.show(`Successfully assigned ${ids.length} lead(s)`, 'success');
      this.selectedLeadIds.clear();
      this.closeBulkAssignModal();
      await this.loadCustomers();
    } catch (e) {
      console.error('Bulk assign failed', e);
      this.toast.show('Failed to assign leads', 'error');
    }
  }

  async bulkUnassignLeads(): Promise<void> {
    if (!this.canBulkAssignLeads) {
      this.toast.show('You do not have permission to unassign leads', 'error');
      return;
    }
    const ids = Array.from(this.selectedLeadIds);
    if (!ids.length) {
      this.toast.show('Please select leads to unassign', 'info');
      return;
    }
    if (!confirm(`Are you sure you want to unassign ${ids.length} lead(s)?`)) {
      return;
    }

    try {
      const db = getFirestore();
      let batch = writeBatch(db);
      let ops = 0;
      let unassignedCount = 0;

      for (const id of ids) {
        const ref = doc(db, 'stores', this.storeId, 'customers', id);
        const snap = await getDoc(ref);
        if (!snap.exists()) continue;
        const data = snap.data() as any;
        const prevId = String(
          data.assignedToUserId || data.assignedUserId || data.ownerUserId || ''
        ).trim();
        if (!prevId) continue;
        const activities: any[] = Array.isArray(data.activities) ? [...data.activities] : [];
        activities.push({
          type: 'assignment-change',
          timestamp: Timestamp.now(),
          from: prevId,
          to: 'unassigned',
          by: this.currentUserId || 'system'
        });
        batch.update(ref, {
          assignedToUserId: '',
          assignedToName: '',
          assignedAt: null,
          activities,
          updatedAt: Timestamp.now()
        });
        ops++;
        unassignedCount++;
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }

      if (ops > 0) await batch.commit();

      if (unassignedCount === 0) {
        this.toast.show('No assigned leads in the selection', 'info');
      } else {
        this.toast.show(`Successfully unassigned ${unassignedCount} lead(s)`, 'success');
      }
      this.selectedLeadIds.clear();
      await this.loadCustomers();
    } catch (e) {
      console.error('Bulk unassign failed', e);
      this.toast.show('Failed to unassign leads', 'error');
    }
  }

  resetLeadFilters() {
    this.leadSearchTerm = '';
    this.leadStageFilter = '';
    this.leadSourceFilter = '';
    this.leadCityFilter = '';
    this.leadStateFilter = '';
    this.leadCreatedDateFilter = '';
    this.leadAgencyFilter = '';
    this.leadCustomerTypeFilter = '';
    this.leadActivityTypeFilter = '';
    this.leadActivityDateFilter = '';
    this.leadExcludeDnp = false;
    this.clearLeadListFiltersSession();
  }

  goToLeadsByStage(stage: string) {
    this.leadStageFilter = stage;
    this.activeTab = 'all-leads';
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.leadSearchTerm.trim()) count++;
    if (this.leadStageFilter) count++;
    if (this.leadSourceFilter) count++;
    if (this.leadCityFilter) count++;
    if (this.leadStateFilter) count++;
    if (this.leadCreatedDateFilter) count++;
    if (this.isManufacturerStore && this.leadAgencyFilter) count++;
    if (this.isManufacturerStore && this.leadCustomerTypeFilter) count++;
    if (this.leadActivityTypeFilter) count++;
    if (this.leadActivityDateFilter) count++;
    if (this.leadExcludeDnp) count++;
    return count;
  }

  get sourceOptions(): string[] {
    return [...new Set(this.customers.map(c => String(c.source || '').trim()).filter(Boolean))].sort();
  }

  get cityOptions(): string[] {
    return [...new Set(this.customers.map(c => String(c.city || '').trim()).filter(Boolean))].sort();
  }

  get stateOptions(): string[] {
    return [...new Set(this.customers.map(c => String(c.state || '').trim()).filter(Boolean))].sort();
  }

  toggleColumn(columnKey: string) {
    this.visibleColumns[columnKey] = !this.visibleColumns[columnKey];
  }

  isColumnVisible(columnKey: string): boolean {
    return !!this.visibleColumns[columnKey];
  }

  exportLeadsCsv() {
    const leads = this.filteredAllLeads;
    const baseRow = (lead: any) => [
      lead.fullName || '',
      lead.assignedToName || '',
      this.getCompanyName(lead),
      lead.phone || '',
      lead.email || '',
      lead.source || '',
      this.getStageLabel(lead.stage),
      String(lead.leadScore ?? 0),
      lead.city || '',
      lead.state || '',
      this.ensureDate(lead.createdAt)?.toLocaleDateString('en-IN') || ''
    ];
    const rows = this.isManufacturerStore
      ? leads.map((lead) => [...baseRow(lead), lead.agencyName || '', lead.customerType || ''])
      : leads.map((lead) => baseRow(lead));
    const headers = this.isManufacturerStore
      ? [
          'Name',
          'Assigned To',
          'Company Name',
          'Phone',
          'Email',
          'Source',
          'Stage',
          'Score',
          'City',
          'State',
          'Created At',
          'Agent (Agency)',
          'Customer Type'
        ]
      : ['Name', 'Assigned To', 'Company Name', 'Phone', 'Email', 'Source', 'Stage', 'Score', 'City', 'State', 'Created At'];
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `store_leads_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.toast.show('CSV exported successfully', 'success');
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.filter-button-wrapper') && !target.closest('.columns-button-wrapper')) {
      this.showFilters = false;
      this.showColumns = false;
    }
  }

  // ===== CSV Bulk Upload =====
  triggerBulkUpload() {
    this.fileInput?.nativeElement?.click();
  }

  async handleBulkFile(evt: Event) {
    const input = evt.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      let rows = this.parseCSV(text);
      if (!rows.length) {
        this.toast.show('Empty CSV file', 'error');
        input.value = '';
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

  addRowToPreview() {
    if (!this.csvHeaders.length) {
      this.csvHeaders = [
        'firstName', 'lastName', 'companyName', 'phone', 'email', 'customerGstNumber',
        'address', 'apartment', 'city', 'state', 'pin',
        'transporterName', 'gstNumber', 'agencyName', 'customerType', 'referralDetails',
        'source', 'stage'
      ];
    }
    
    const newRow: Record<string, string> = {};
    this.csvHeaders.forEach(h => {
      newRow[h] = '';
    });
    
    this.csvPreview.push(newRow);
  }

  deleteRowFromPreview(index: number) {
    if (index >= 0 && index < this.csvPreview.length) {
      this.csvPreview.splice(index, 1);
    }
  }

  hasValidationErrors(): boolean {
    return this.csvPreview.some((row) => {
      // No mandatory fields in bulk upload.
      // Validate only when optional values are provided.

      // Phone validation (if provided: numeric and at least 10 digits)
      const phone = (row['phone'] || '').trim();
      if (phone && (phone.length < 10 || !/^\d+$/.test(phone.replace(/[\s\-\(\)]/g, '')))) return true;
      
      // Email validation (if provided)
      if (row['email'] && row['email'].trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(row['email'].trim())) return true;
      }
      if (row['source'] && row['source'].trim()) {
        const allowedSources = this.leadSourceOptions.map((s) => s.toLowerCase());
        if (!allowedSources.includes(row['source'].trim().toLowerCase())) return true;
      }
      if (row['customerType'] && row['customerType'].trim()) {
        const allowed = this.customerTypeDropdownOptions.map((x) => x.toLowerCase());
        if (!allowed.includes(row['customerType'].trim().toLowerCase())) return true;
      }
      
      return false;
    });
  }

  isCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = row[header] || '';

    if (header === 'phone') {
      const phone = value.trim();
      if (!phone) return false;
      return phone.length < 10 || !/^\d+$/.test(phone.replace(/[\s\-\(\)]/g, ''));
    }
    
    if (header === 'source') {
      if (!value.trim()) return false;
      const allowedSources = this.leadSourceOptions.map((s) => s.toLowerCase());
      return !allowedSources.includes(value.trim().toLowerCase());
    }

    if (header === 'stage' && value.trim()) {
      const allowed = ['new', 'contacted', 'qualified', 'won', 'lost'];
      return !allowed.includes(value.trim().toLowerCase());
    }
    
    if (header === 'email' && value.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      return !emailRegex.test(value.trim());
    }
    if (header === 'customerType' && value.trim()) {
      const allowed = this.customerTypeDropdownOptions.map((x) => x.toLowerCase());
      return !allowed.includes(value.trim().toLowerCase());
    }
    
    return false;
  }

  async confirmBulkUpload() {
    if (!this.csvPreview.length) return;
    if (this.hasValidationErrors()) {
      this.toast.show('Please fix validation errors before importing', 'error');
      return;
    }

    try {
      this.importing = true;
      this.progress = 0;
      
      const normalized = this.csvPreview.map((r) => this.normalizeCSVRow(r));
      const total = normalized.length;
      let done = 0;
      let skippedDuplicatePhone = 0;
      
      const db = getFirestore();
      const colRef = collection(db, 'stores', this.storeId, 'customers');
      const usedPhones = await fetchExistingNormalizedPhones(db, this.storeId);
      const seenInFile = new Set<string>();
      let batch = writeBatch(db);
      let ops = 0;

      for (const row of normalized) {
        const norm = normalizeLeadPhoneForUniqueness(row.phone || '');
        if (norm.length >= 10) {
          if (usedPhones.has(norm) || seenInFile.has(norm)) {
            skippedDuplicatePhone++;
            done++;
            this.progress = Math.round((done / total) * 100);
            continue;
          }
          seenInFile.add(norm);
          usedPhones.add(norm);
        }

        const id = uuidv4();
        const docRef = doc(colRef, id);
        
        const payload: any = {
          ...row,
          createdAt: Timestamp.now(),
          createdByUserId: this.currentUserId || null,
          createdByRole: this.userRole || null
        };

        if (!this.isManufacturerStore) {
          delete payload.customerType;
        }

        if (this.isRestrictedOwnLeadsRole && this.currentUserId) {
          payload.assignedToUserId = this.currentUserId;
          payload.assignedToName = 'Self';
          payload.assignedAt = Timestamp.now();
        }

        const cleanedPayload = this.stripUndefinedDeep(payload);
        batch.set(docRef, cleanedPayload);
        ops++;
        done++;
        this.progress = Math.round((done / total) * 100);
        
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      
      if (ops > 0) await batch.commit();
      
      const imported = total - skippedDuplicatePhone;
      if (imported <= 0) {
        this.toast.show(
          skippedDuplicatePhone > 0
            ? 'No rows imported: all phone numbers already exist or duplicate in file.'
            : 'No rows imported.',
          'error'
        );
      } else {
        const extra =
          skippedDuplicatePhone > 0
            ? ` Skipped ${skippedDuplicatePhone} row(s): phone already exists.`
            : '';
        this.toast.show(`Bulk upload complete. ${imported} lead(s) imported.${extra}`, 'success');
      }
      this.showCsvModal = false;
      this.csvPreview = [];
      this.csvHeaders = [];
      await this.loadCustomers();
    } catch (e) {
      console.error('Bulk upload failed', e);
      this.toast.show('Bulk upload failed', 'error');
    } finally {
      this.importing = false;
      this.progress = 0;
    }
  }

  cancelBulkUpload() {
    this.csvPreview = [];
    this.csvHeaders = [];
    this.showCsvModal = false;
  }

  private normalizeCSVRow(row: Record<string, string>): any {
    const pick = (k: string) =>
      row[k] ?? row[k.toLowerCase()] ?? row[k.toUpperCase()];
    
    return {
      firstName: (pick('firstName') || '').trim(),
      lastName: (pick('lastName') || '').trim() || undefined,
      companyName:
        String(pick('companyName') || pick('company') || '').trim() || undefined,
      phone: (pick('phone') || '').trim(),
      email: (pick('email') || '').trim() || undefined,
      address: (pick('address') || '').trim() || undefined,
      apartment: (pick('apartment') || '').trim() || undefined,
      city: (pick('city') || '').trim() || undefined,
      state: (pick('state') || '').trim() || undefined,
      pin: (pick('pin') || '').trim() || undefined,
      customerGstNumber: (pick('customerGstNumber') || '').trim() || undefined,
      transporterName: (pick('transporterName') || '').trim() || undefined,
      gstNumber: (pick('gstNumber') || pick('transporterGstNumber') || '').trim() || undefined,
      agencyName: (pick('agencyName') || '').trim() || undefined,
      customerType: (pick('customerType') || '').trim() || undefined,
      source: (pick('source') || '').trim(),
      referralDetails: (pick('referralDetails') || '').trim() || undefined,
      stage: (pick('stage') || 'new').trim().toLowerCase(),
      leadScore: this.getScoreByStage((pick('stage') || 'new').trim().toLowerCase())
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length);
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) =>
      h.replace(/^\uFEFF/, '').trim()
    );
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = (cells[idx] ?? '').trim();
      });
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
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  downloadTemplate() {
    const headers = [
      'firstName',
      'lastName',
      'companyName',
      'phone',
      'email',
      'customerGstNumber',
      'address',
      'apartment',
      'city',
      'state',
      'pin',
      'transporterName',
      'gstNumber',
      'agencyName',
      'customerType',
      'referralDetails',
      'source',
      'stage'
    ];

    const sample = [
      'John',
      'Doe',
      'Acme Retail Pvt Ltd',
      '9876543210',
      'john.doe@example.com',
      '27AAAAA0000A1Z5',
      '123 Main Street',
      'Apt 4B',
      'Mumbai',
      'Maharashtra',
      '400001',
      'FastTrack Logistics',
      '27BBBBB0000B1Z5',
      'Sunrise Logistics',
      'Retail',
      'FR-REF-102',
      'Online Store',
      'new'
    ];

    const csv =
      [headers.join(','), sample.map((v) => this.escapeCSV(String(v))).join(',')].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'crm_customers_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private escapeCSV(val: string) {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }
}