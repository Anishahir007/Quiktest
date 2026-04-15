import { Component, OnInit, OnDestroy, signal, computed, HostListener, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmService, Lead } from '../../../services/crm.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CrmNotificationService } from '../../../services/crm-notification.service';
import { Firestore, collection, getDocs, writeBatch, doc, Timestamp, addDoc, query, limit } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-crm-leads',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './crm-leads.component.html',
  styleUrls: ['./crm-leads.component.css']
})
export class CrmLeadsComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  loading = signal(true);
  leads = signal<Lead[]>([]);
  filteredLeads = signal<Lead[]>([]);
  
  // Search and filters
  searchText = signal('');
  selectedStage = signal<string>('');
  selectedSource = signal<string>('');
  selectedAgentId = signal<string>('');
  selectedAssignedStatus = signal<string>('');
  selectedDate = signal<string>('');
  selectedActivityType = signal<string>(''); // Filter by activity type (e.g., 'dnp-activity')
  selectedActivityDate = signal<string>(''); // Filter by activity date (when activity was marked)
  /** When true, show only leads that have no DNP mark (no dnp-activity). */
  selectedExcludeDnp = signal<boolean>(false);
  
  // CSV bulk upload
  csvPreview = signal<Record<string, string>[]>([]);
  csvHeaders = signal<string[]>([]);
  showCsvModal = signal(false);
  importing = signal(false);
  progress = signal(0);
  
  // Pagination
  currentPage = signal(0);
  pageSize = signal(10);
  
  // Selection
  selectedLeads = signal<Set<string>>(new Set());
  allSelected = signal(false);
  
  // Columns visibility
  showColumns = signal(false);
  showFilters = signal(false);
  visibleColumns = signal({
    name: true,
    companyName: true,
    phone: true,
    email: true,
    city: false,
    state: false,
    source: true,
    stage: true,
    assignedTo: false,
    createdAt: false
  });
  
  // Add Lead Modal
  showAddLeadModal = signal(false);
  newLead: Partial<Lead> = {
    name: '',
    companyName: '',
    phone: '',
    email: '',
    city: '',
    state: '',
    source: '',
    stage: 'prospect',
    score: 0,
    notes: ''
  };
  savingLead = signal(false);
  
  // Edit Lead Modal
  showEditLeadModal = signal(false);
  editingLead: Lead | null = null;
  editLead: Partial<Lead> = {};
  updatingLead = signal(false);
  
  // Available filters
  stages: Lead['stage'][] = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
  sources = signal<string[]>([]);
  sourceOptions: string[] = ['Website', 'Social Media', 'WhatsApp', 'Referral', 'Offline'];

  // Get score based on stage
  getScoreByStage(stage: Lead['stage']): number {
    const stageScores: Record<Lead['stage'], number> = {
      'prospect': 20,
      'qualified': 50,
      'disqualified': 10,
      'follow-up': 60,
      'not-interested': 5,
      'may-buy-later': 40,
      'meeting-booked': 70,
      'meeting-conducted': 85,
      'interested-to-buy': 75,
      'on-negotiation': 80,
      'training-scheduled': 90
    };
    return stageScores[stage] || 20;
  }

  getLeadScore(lead: Lead): number {
    if (lead.score !== undefined && lead.score !== null) {
      return lead.score;
    }
    return this.getScoreByStage(lead.stage);
  }

  // Get DNP count for current stage only
  getDnpCountForCurrentStage(lead: Lead): number {
    if (!lead.activities || !Array.isArray(lead.activities)) return 0;
    const currentStage = lead.stage;
    return lead.activities.filter((activity: any) => 
      activity.type === 'dnp-activity' && activity.stage === currentStage
    ).length;
  }

  // Get DNP count breakdown by stage
  getDnpCountByStage(lead: Lead): Record<string, number> {
    if (!lead.activities || !Array.isArray(lead.activities)) return {};
    const breakdown: Record<string, number> = {};
    lead.activities.forEach((activity: any) => {
      if (activity.type === 'dnp-activity' && activity.stage) {
        breakdown[activity.stage] = (breakdown[activity.stage] || 0) + 1;
      }
    });
    return breakdown;
  }

  // Get total DNP count (all stages)
  getTotalDnpCount(lead: Lead): number {
    if (!lead.activities || !Array.isArray(lead.activities)) return 0;
    return lead.activities.filter((activity: any) => activity.type === 'dnp-activity').length;
  }

  async updateLeadStage(leadId: string, newStage: string): Promise<void> {
    if (!leadId) {
      console.error('Lead ID is missing');
      return;
    }
    
    // Validate stage
    if (!this.stages.includes(newStage as Lead['stage'])) {
      console.error('Invalid stage:', newStage);
      this.toastService.show('Invalid stage selected', 'error');
      return;
    }
    
    const validStage = newStage as Lead['stage'];
    
    // Special stages that require form submission
    const specialStages: Lead['stage'][] = ['follow-up', 'meeting-booked', 'meeting-conducted'];
    
    if (specialStages.includes(validStage)) {
      // Get the current lead
      const lead = this.leads().find(l => l.id === leadId);
      if (!lead) {
        this.toastService.show('Lead not found', 'error');
        return;
      }
      
      // Store original stage to revert if needed
      const originalStage = lead.stage;
      
      // Revert the dropdown to original stage (since ngModel already changed it)
      const leads = this.leads();
      const revertedLeads = leads.map(l => 
        l.id === leadId 
          ? { ...l, stage: originalStage }
          : l
      );
      this.leads.set(revertedLeads);
      this.applyFilters();
      
      // Set pending lead ID and open appropriate modal
      this.pendingLeadId.set(leadId);
      this.isFromEdit.set(false);
      
      if (validStage === 'follow-up') {
        this.openFollowUpModal();
      } else if (validStage === 'meeting-booked') {
        this.openBookingModal();
      } else if (validStage === 'meeting-conducted') {
        // For meeting-conducted, we need to check if there's a meeting first
        if (lead.meeting) {
          this.openConductionModal();
        } else {
          this.toastService.show('Please book a meeting first', 'error');
          return;
        }
      }
      
      // Don't update stage yet - let the form handle it
      return;
    }
    
    // Normal stage update for other stages
    try {
      // Auto-update score based on new stage
      const newScore = this.getScoreByStage(validStage);
      
      // Update local state immediately for instant UI feedback
      const leads = this.leads();
      const updatedLeads = leads.map(lead => 
        lead.id === leadId 
          ? { ...lead, stage: validStage, score: newScore }
          : lead
      );
      this.leads.set(updatedLeads);
      this.applyFilters();
      
      // Update in database
      await this.crmService.updateLead(leadId, {
        stage: validStage,
        score: newScore
      });

      this.toastService.show('Stage updated successfully', 'success');
    } catch (error) {
      console.error('Error updating lead stage:', error);
      this.toastService.show('Failed to update stage', 'error');
      // Revert local state on error
      const leads = this.leads();
      const original = leads.find(l => l.id === leadId);
      if (original) this.applyFilters();
    }
  }

  totalPages = computed(() => Math.ceil(this.filteredLeads().length / this.pageSize()));
  paginatedLeads = computed(() => {
    const start = this.currentPage() * this.pageSize();
    return this.filteredLeads().slice(start, start + this.pageSize());
  });

  selectedCount = computed(() => this.selectedLeads().size);

  // User context
  currentUserId: string | null = null;
  currentUserRole: string | null = null;
  canAssignLeads = computed(() => {
    return this.currentUserRole === 'admin' || this.currentUserRole === 'sales-manager';
  });
  
  // Sales associates list for assignment
  salesAssociates = signal<Array<{ id: string; name: string; email: string }>>([]);
  allUsers = signal<Array<{ id: string; name: string; email: string; role: string }>>([]);
  showAssignModal = signal(false);
  selectedAssignTo = signal<string>('');

  // Meeting Booking & Conduction (for edit/add modals)
  showBookingModal = signal(false);
  showConductionModal = signal(false);
  bookingData = signal({
    date: '',
    time: '',
    mode: 'online' as 'online' | 'offline' | 'phone',
    link: '',
    location: ''
  });
  conductionData = signal({
    rating: 0,
    feedback: '',
    paymentStatus: 'not-applicable' as 'pending' | 'paid' | 'partial' | 'not-applicable',
    paymentAmount: 0
  });
  savingMeeting = signal(false);
  pendingLeadId = signal<string | null>(null); // Store lead ID when booking/conducting from edit/add
  isFromEdit = signal(false); // Track if meeting form opened from edit modal

  // Follow-up Scheduling
  showFollowUpModal = signal(false);
  followUpData = signal({
    date: '',
    time: '',
    notes: ''
  });
  savingFollowUp = signal(false);

  private leadsSub?: Subscription;
  private routeSub?: Subscription;

  constructor(
    private crmService: CrmService,
    private toastService: ToastService,
    private authService: AuthService,
    private firestore: Firestore,
    private crmNotifService: CrmNotificationService,
    private route: ActivatedRoute
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserContext();
    await this.loadSalesAssociates();

    const stageParam = this.route.snapshot.queryParams['stage'];
    if (stageParam && this.stages.includes(stageParam as Lead['stage'])) {
      this.selectedStage.set(stageParam);
      const stageLabel = this.getStageLabel(stageParam);
      this.toastService.show(`Showing leads in "${stageLabel}" stage`, 'info');
    } else {
      // Restore saved filter state when returning from View Lead (or any navigation without stage param)
      const saved = this.crmService.getLeadsFilterState();
      if (saved) {
        this.searchText.set(saved.searchText ?? '');
        this.selectedStage.set(saved.selectedStage ?? '');
        this.selectedSource.set(saved.selectedSource ?? '');
        this.selectedAgentId.set(saved.selectedAgentId ?? '');
        this.selectedAssignedStatus.set(saved.selectedAssignedStatus ?? '');
        this.selectedDate.set(saved.selectedDate ?? '');
        this.selectedActivityType.set(saved.selectedActivityType ?? '');
        this.selectedActivityDate.set(saved.selectedActivityDate ?? '');
        this.selectedExcludeDnp.set(saved.excludeDnp ?? false);
      }
    }

    this.routeSub = this.route.queryParams.subscribe(params => {
      const newStageParam = params['stage'];
      if (newStageParam && this.stages.includes(newStageParam as Lead['stage'])) {
        if (this.selectedStage() !== newStageParam) {
          this.selectedStage.set(newStageParam);
          const stageLabel = this.getStageLabel(newStageParam);
          this.toastService.show(`Showing leads in "${stageLabel}" stage`, 'info');
          this.applyFilters();
        }
      }
    });

    this.loadLeads();
  }

  async loadUserContext(): Promise<void> {
    this.currentUserId = await this.authService.getCurrentUserId();
    this.currentUserRole = await this.authService.getCurrentUserRole();
  }

  async loadSalesAssociates(): Promise<void> {
    try {
      const usersRef = collection(this.firestore, 'Users');
      const usersSnapshot = await getDocs(query(usersRef, limit(500)));
      const associates: Array<{ id: string; name: string; email: string }> = [];
      const allUsersList: Array<{ id: string; name: string; email: string; role: string }> = [];
      
      usersSnapshot.forEach((userDoc) => {
        const data = userDoc.data() as any;
        
        // Filter: Only include role-based users (admin, sales-manager, sales-associate)
        // Exclude store-created users (those with 'slug' field)
        const hasSlug = data.slug || data.storeId || data.storeSlug;
        const userRole = data.userRole || data.role || '';
        
        // Only show users that:
        // 1. Have a valid role (sales-manager, sales-associate) - admin excluded
        // 2. Don't have a slug field (not store-created)
        const isValidRole = ['sales-manager', 'sales-associate'].includes(userRole);
        
        if (isValidRole && !hasSlug) {
          const userName = data.name || data.firstName || 
                          (data.firstName && data.lastName ? `${data.firstName} ${data.lastName}`.trim() : '') ||
                          data.displayName || data.email || 'Unknown';
          const userEmail = data.email || '';
          
          const userInfo = {
            id: userDoc.id,
            name: userName,
            email: userEmail,
            role: userRole
          };
          
          // Add to all users list (for filter dropdown)
          allUsersList.push(userInfo);
          
          // Add to sales associates (for assignment dropdown)
          if (userRole === 'sales-associate') {
            associates.push({
              id: userDoc.id,
              name: userName,
              email: userEmail
            });
          }
        }
      });
      
      this.salesAssociates.set(associates);
      this.allUsers.set(allUsersList);
    } catch (error) {
      console.error('Error loading users:', error);
    }
  }

  getAssignedUserName(assignedToId: string | undefined): string {
    if (!assignedToId) return '-';
    const user = this.allUsers().find(u => u.id === assignedToId);
    return user ? user.name : 'Unknown';
  }

  loadLeads(): void {
    this.leadsSub?.unsubscribe(); // cancel any previous in-flight fetch
    this.loading.set(true);
    this.crmService.getLeads().then(leads$ => {
      this.leadsSub = leads$.subscribe({
        next: (leads) => {
          this.leads.set(leads);
          this.extractSources(leads);
          this.applyFilters();
          this.loading.set(false);
        },
        error: (error) => {
          console.error('Error loading leads:', error);
          this.toastService.show('Failed to load leads', 'error');
          this.loading.set(false);
        }
      });
    });
  }

  extractSources(leads: Lead[]): void {
    const uniqueSources = new Set<string>();
    leads.forEach(lead => {
      if (lead.source) {
        uniqueSources.add(lead.source);
      }
    });
    this.sources.set(Array.from(uniqueSources));
  }

  onActivityTypeChange(value: string): void {
    this.selectedActivityType.set(value || '');
    if (!value) this.selectedActivityDate.set('');
    this.applyFilters();
  }

  applyFilters(): void {
    let filtered = [...this.leads()];
    
    // Search filter
    const search = this.searchText().toLowerCase().trim();
    if (search) {
      filtered = filtered.filter(lead =>
        lead.name.toLowerCase().includes(search) ||
        lead.phone.includes(search) ||
        lead.email.toLowerCase().includes(search) ||
        lead.city.toLowerCase().includes(search) ||
        lead.state.toLowerCase().includes(search)
      );
    }
    
    // Stage filter
    const stage = this.selectedStage();
    if (stage) {
      filtered = filtered.filter(lead => lead.stage === stage);
    }
    
    // Source filter
    const source = this.selectedSource();
    if (source) {
      filtered = filtered.filter(lead => lead.source === source);
    }

    // Agent filter (Assigned To)
    const agentId = this.selectedAgentId();
    if (agentId) {
      filtered = filtered.filter(lead => lead.assignedTo === agentId);
    }

    // Assigned Status filter
    const assignedStatus = this.selectedAssignedStatus();
    if (assignedStatus === 'assigned') {
      filtered = filtered.filter(lead => lead.assignedTo && lead.assignedTo.trim() !== '');
    } else if (assignedStatus === 'unassigned') {
      filtered = filtered.filter(lead => !lead.assignedTo || lead.assignedTo.trim() === '');
    }

    // Activity Type filter
    const activityType = this.selectedActivityType();
    const activityDate = this.selectedActivityDate();
    
    if (activityType) {
      filtered = filtered.filter(lead => {
        if (!lead.activities || !Array.isArray(lead.activities)) return false;
        
        // If activity date is also selected, filter by both type and date
        if (activityDate) {
          return lead.activities.some((activity: any) => {
            if (activity.type !== activityType) return false;
            
            // Check if activity timestamp matches the selected date
            if (!activity.timestamp) return false;
            
            const activityTimestamp = activity.timestamp instanceof Date 
              ? activity.timestamp 
              : (activity.timestamp as any)?.toDate?.() || new Date(activity.timestamp);
            
            const year = activityTimestamp.getFullYear();
            const month = String(activityTimestamp.getMonth() + 1).padStart(2, '0');
            const day = String(activityTimestamp.getDate()).padStart(2, '0');
            const activityDateStr = `${year}-${month}-${day}`;
            
            return activityDateStr === activityDate;
          });
        } else {
          // Only filter by activity type (no date specified)
          return lead.activities.some((activity: any) => activity.type === activityType);
        }
      });
    }

    // Date filter (for lead creation date)
    const date = this.selectedDate();
    if (date) {
      filtered = filtered.filter(lead => {
        const created = lead.createdAt instanceof Date ? lead.createdAt : (lead.createdAt as any)?.toDate?.() || new Date();
        const year = created.getFullYear();
        const month = String(created.getMonth() + 1).padStart(2, '0');
        const day = String(created.getDate()).padStart(2, '0');
        const createdDate = `${year}-${month}-${day}`;
        return createdDate === date;
      });
    }

    // Exclude DNP: show only leads with no DNP mark (no dnp-activity)
    if (this.selectedExcludeDnp()) {
      filtered = filtered.filter(lead => this.getTotalDnpCount(lead) === 0);
    }

    this.filteredLeads.set(filtered);
    this.currentPage.set(0);

    // Persist filter state so it survives navigation (e.g. View Lead → back to list)
    this.crmService.setLeadsFilterState({
      searchText: this.searchText(),
      selectedStage: this.selectedStage(),
      selectedSource: this.selectedSource(),
      selectedAgentId: this.selectedAgentId(),
      selectedAssignedStatus: this.selectedAssignedStatus(),
      selectedDate: this.selectedDate(),
      selectedActivityType: this.selectedActivityType(),
      selectedActivityDate: this.selectedActivityDate(),
      excludeDnp: this.selectedExcludeDnp()
    });
  }

  onSearchChange(): void {
    this.applyFilters();
  }

  onStageChange(): void {
    this.applyFilters();
  }

  onSourceChange(): void {
    this.applyFilters();
  }

  resetFilters(): void {
    this.searchText.set('');
    this.selectedStage.set('');
    this.selectedSource.set('');
    this.selectedAgentId.set('');
    this.selectedAssignedStatus.set('');
    this.selectedDate.set('');
    this.selectedActivityType.set('');
    this.selectedActivityDate.set('');
    this.selectedExcludeDnp.set(false);
    this.crmService.setLeadsFilterState(null); // clear persisted state
    this.applyFilters();
  }

  /** Count of currently applied filters (for badge). Filters persist until Reset or page refresh. */
  activeFilterCount = computed(() => {
    let n = 0;
    if (this.searchText().trim()) n++;
    if (this.selectedStage()) n++;
    if (this.selectedSource()) n++;
    if (this.selectedAgentId()) n++;
    if (this.selectedAssignedStatus()) n++;
    if (this.selectedActivityType()) n++;
    if (this.selectedActivityDate()) n++;
    if (this.selectedDate()) n++;
    if (this.selectedExcludeDnp()) n++;
    return n;
  });

  toggleSelectAll(): void {
    if (this.allSelected()) {
      this.selectedLeads.set(new Set());
      this.allSelected.set(false);
    } else {
      const allIds = new Set(this.paginatedLeads().map(l => l.id!));
      this.selectedLeads.set(allIds);
      this.allSelected.set(true);
    }
  }

  toggleSelectLead(leadId: string | undefined): void {
    if (!leadId) return;
    
    const selected = new Set(this.selectedLeads());
    if (selected.has(leadId)) {
      selected.delete(leadId);
    } else {
      selected.add(leadId);
    }
    this.selectedLeads.set(selected);
    this.allSelected.set(selected.size === this.paginatedLeads().length);
  }

  isSelected(leadId: string | undefined): boolean {
    return leadId ? this.selectedLeads().has(leadId) : false;
  }

  prevPage(): void {
    if (this.currentPage() > 0) {
      this.currentPage.set(this.currentPage() - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages() - 1) {
      this.currentPage.set(this.currentPage() + 1);
    }
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(0);
  }

  async bulkDelete(): Promise<void> {
    const selected = Array.from(this.selectedLeads());
    if (selected.length === 0) {
      this.toastService.show('Please select leads to delete', 'info');
      return;
    }

    if (!confirm(`Are you sure you want to delete ${selected.length} lead(s)?`)) {
      return;
    }

    try {
      await this.crmService.bulkDeleteLeads(selected);
      this.toastService.show(`Successfully deleted ${selected.length} lead(s)`, 'success');
      this.selectedLeads.set(new Set());
      this.allSelected.set(false);
      this.loadLeads();
    } catch (error) {
      console.error('Error deleting leads:', error);
      this.toastService.show('Failed to delete leads', 'error');
    }
  }

  openAssignModal(): void {
    if (!this.canAssignLeads()) {
      this.toastService.show('You do not have permission to assign leads', 'error');
      return;
    }
    const selected = Array.from(this.selectedLeads());
    if (selected.length === 0) {
      this.toastService.show('Please select leads to assign', 'info');
      return;
    }
    this.selectedAssignTo.set('');
    this.showAssignModal.set(true);
  }

  closeAssignModal(): void {
    this.showAssignModal.set(false);
    this.selectedAssignTo.set('');
  }

  async bulkAssign(): Promise<void> {
    const selected = Array.from(this.selectedLeads());
    const assignTo = this.selectedAssignTo();
    
    if (selected.length === 0) {
      this.toastService.show('Please select leads to assign', 'info');
      return;
    }

    if (!assignTo) {
      this.toastService.show('Please select a sales associate', 'error');
      return;
    }

    try {
      await this.crmService.bulkAssignLeads(selected, assignTo);
      this.toastService.show(`Successfully assigned ${selected.length} lead(s)`, 'success');
      this.selectedLeads.set(new Set());
      this.allSelected.set(false);
      this.closeAssignModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error assigning leads:', error);
      this.toastService.show('Failed to assign leads', 'error');
    }
  }

  async bulkUnassign(): Promise<void> {
    const selected = Array.from(this.selectedLeads());
    
    if (selected.length === 0) {
      this.toastService.show('Please select leads to unassign', 'info');
      return;
    }

    if (!confirm(`Are you sure you want to unassign ${selected.length} lead(s)?`)) {
      return;
    }

    try {
      await this.crmService.bulkUnassignLeads(selected);
      this.toastService.show(`Successfully unassigned ${selected.length} lead(s)`, 'success');
      this.selectedLeads.set(new Set());
      this.allSelected.set(false);
      this.loadLeads();
    } catch (error) {
      console.error('Error unassigning leads:', error);
      this.toastService.show('Failed to unassign leads', 'error');
    }
  }

  exportCSV(): void {
    const leads = this.filteredLeads();
    const headers = ['Name', 'Company Name', 'Phone', 'Email', 'City', 'State', 'Source', 'Stage', 'Score', 'Created Date'];
    const rows = leads.map(lead => [
      lead.name,
      lead.companyName || '',
      lead.phone,
      lead.email,
      lead.city,
      lead.state,
      lead.source || '',
      lead.stage,
      lead.score?.toString() || '',
      lead.createdAt ? (lead.createdAt instanceof Date ? lead.createdAt : lead.createdAt.toDate()).toLocaleDateString('en-IN') : ''
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leads_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    
    this.toastService.show('CSV exported successfully', 'success');
  }

  getStageColor(stage: Lead['stage']): string {
    const colors: Record<Lead['stage'], string> = {
      prospect: '#10b981',           // Green
      qualified: '#3b82f6',           // Blue
      disqualified: '#6b7280',        // Gray
      'follow-up': '#fbbf24',         // Amber
      'not-interested': '#f87171',    // Light Red
      'may-buy-later': '#fb923c',     // Orange
      'meeting-booked': '#8b5cf6',    // Purple
      'meeting-conducted': '#06b6d4', // Cyan
      'interested-to-buy': '#10b981', // Green
      'on-negotiation': '#ec4899',    // Pink
      'training-scheduled': '#14b8a6' // Teal
    };
    return colors[stage] || '#6b7280';
  }

  getStageLabel(stage: Lead['stage']): string {
    const labels: Record<Lead['stage'], string> = {
      prospect: 'Prospect',
      qualified: 'Qualified',
      disqualified: 'Disqualified',
      'follow-up': 'Follow-Up',
      'not-interested': 'Not Interested',
      'may-buy-later': 'May Buy Later',
      'meeting-booked': 'Meeting Booked',
      'meeting-conducted': 'Meeting Conducted',
      'interested-to-buy': 'Interested to Buy',
      'on-negotiation': 'On Negotiation',
      'training-scheduled': 'Training Scheduled'
    };
    return labels[stage] || stage.charAt(0).toUpperCase() + stage.slice(1);
  }

  formatDate(date: Date | any): string {
    if (!date) return '-';
    try {
      const dateObj = date instanceof Date ? date : date.toDate();
      return dateObj.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch (e) {
      return '-';
    }
  }

  truncateName(name: string, maxChars: number = 15): string {
    if (!name) return '';
    if (name.length <= maxChars) return name;
    return name.substring(0, maxChars) + '..';
  }

  // ================= Meeting Booking & Conduction =================
  
  openBookingModal(): void {
    const today = new Date().toISOString().split('T')[0];
    this.bookingData.set({
      date: today,
      time: '10:00',
      mode: 'online',
      link: '',
      location: ''
    });
    this.showBookingModal.set(true);
  }

  closeBookingModal(): void {
    this.showBookingModal.set(false);
    this.bookingData.set({
      date: '',
      time: '',
      mode: 'online',
      link: '',
      location: ''
    });
    this.pendingLeadId.set(null);
    this.isFromEdit.set(false);
  }

  async saveMeeting(): Promise<void> {
    const leadId = this.pendingLeadId();
    if (!leadId) return;

    const booking = this.bookingData();
    if (!booking.date || !booking.time) {
      this.toastService.show('Please select date and time', 'error');
      return;
    }

    if (booking.mode === 'online' && !booking.link) {
      this.toastService.show('Please provide meeting link for online meetings', 'error');
      return;
    }

    if (booking.mode === 'offline' && !booking.location) {
      this.toastService.show('Please provide location for offline meetings', 'error');
      return;
    }

    this.savingMeeting.set(true);

    try {
      await this.crmService.bookMeeting(leadId, {
        date: booking.date,
        time: booking.time,
        mode: booking.mode,
        link: booking.mode === 'online' ? booking.link : undefined,
        location: booking.mode === 'offline' ? booking.location : undefined
      });

      // Create notification if meeting is today
      const today = new Date().toISOString().split('T')[0];
      if (booking.date === today) {
        const lead = this.leads().find(l => l.id === leadId);
        await this.crmNotifService.createNotification({
          type: 'meeting',
          title: 'Meeting Scheduled Today',
          message: `Meeting with ${lead?.name || 'Lead'} at ${booking.time}`,
          leadId: leadId,
          leadName: lead?.name || 'Unknown',
          date: booking.date,
          time: booking.time,
          isRead: false,
          userId: lead?.assignedTo || undefined
        });
      }

      this.toastService.show('✅ Meeting booked successfully!', 'success');
      this.closeBookingModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error booking meeting:', error);
      this.toastService.show('Failed to book meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  openConductionModal(): void {
    const leadId = this.pendingLeadId();
    if (!leadId) {
      this.toastService.show('No lead selected', 'error');
      return;
    }

    const lead = this.leads().find(l => l.id === leadId);
    if (!lead) {
      this.toastService.show('Lead not found', 'error');
      return;
    }

    if (!lead.meeting) {
      this.toastService.show('No meeting found for this lead', 'error');
      return;
    }

    if (lead.meeting.status === 'completed') {
      this.toastService.show('Meeting already completed', 'info');
      return;
    }

    // Pre-fill with existing data if available
    this.conductionData.set({
      rating: lead.meeting.rating || 0,
      feedback: lead.meeting.feedback || '',
      paymentStatus: lead.meeting.paymentStatus || 'not-applicable',
      paymentAmount: lead.meeting.paymentAmount || 0
    });

    this.showConductionModal.set(true);
  }

  closeConductionModal(): void {
    this.showConductionModal.set(false);
    this.conductionData.set({
      rating: 0,
      feedback: '',
      paymentStatus: 'not-applicable',
      paymentAmount: 0
    });
    this.pendingLeadId.set(null);
    this.isFromEdit.set(false);
  }

  async completeMeeting(): Promise<void> {
    const leadId = this.pendingLeadId();
    if (!leadId) return;

    const lead = this.leads().find(l => l.id === leadId);
    if (!lead || !lead.meeting || !lead.meeting.id) {
      this.toastService.show('No meeting found', 'error');
      return;
    }

    const conduction = this.conductionData();
    if (conduction.rating < 1 || conduction.rating > 5) {
      this.toastService.show('Please provide a rating between 1 and 5', 'error');
      return;
    }

    if (!conduction.feedback || conduction.feedback.trim() === '') {
      this.toastService.show('Please provide feedback', 'error');
      return;
    }

    this.savingMeeting.set(true);

    try {
      await this.crmService.completeMeeting(leadId, lead.meeting.id, {
        rating: conduction.rating,
        feedback: conduction.feedback.trim(),
        paymentStatus: conduction.paymentStatus,
        paymentAmount: conduction.paymentAmount || 0
      });

      this.toastService.show('✅ Meeting completed successfully!', 'success');
      this.closeConductionModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error completing meeting:', error);
      this.toastService.show('Failed to complete meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  // Helper methods for template
  updateBookingDate(value: string): void {
    this.bookingData.set({ ...this.bookingData(), date: value });
  }

  updateBookingTime(value: string): void {
    this.bookingData.set({ ...this.bookingData(), time: value });
  }

  updateBookingMode(value: string): void {
    this.bookingData.set({ ...this.bookingData(), mode: value as 'online' | 'offline' | 'phone' });
  }

  updateBookingLink(value: string): void {
    this.bookingData.set({ ...this.bookingData(), link: value });
  }

  updateBookingLocation(value: string): void {
    this.bookingData.set({ ...this.bookingData(), location: value });
  }

  updateConductionRating(rating: number): void {
    this.conductionData.set({ ...this.conductionData(), rating });
  }

  updateConductionFeedback(value: string): void {
    this.conductionData.set({ ...this.conductionData(), feedback: value });
  }

  updateConductionPaymentStatus(value: string): void {
    this.conductionData.set({ ...this.conductionData(), paymentStatus: value as 'pending' | 'paid' | 'partial' | 'not-applicable' });
  }

  updateConductionPaymentAmount(value: string): void {
    this.conductionData.set({ ...this.conductionData(), paymentAmount: +value || 0 });
  }

  openAddLeadModal(event?: Event): boolean {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }
    this.newLead = {
      name: '',
      phone: '',
      email: '',
      city: '',
      state: '',
      source: '',
      stage: 'prospect',
      score: 0,
      notes: ''
    };
    this.showAddLeadModal.set(true);
    return false;
  }

  closeAddLeadModal(): void {
    this.showAddLeadModal.set(false);
    this.newLead = {
      name: '',
      phone: '',
      email: '',
      city: '',
      state: '',
      source: '',
      stage: 'prospect',
      score: 0,
      notes: ''
    };
  }

  async saveLead(): Promise<void> {
    // Validation
    if (!this.newLead.name || !this.newLead.phone || !this.newLead.email || 
        !this.newLead.city || !this.newLead.state) {
      this.toastService.show('Please fill all required fields', 'error');
      return;
    }

    // Check if stage is meeting-booked, meeting-conducted, or follow-up
    const selectedStage = this.newLead.stage || 'prospect';
    if (selectedStage === 'meeting-booked' || selectedStage === 'meeting-conducted' || selectedStage === 'follow-up') {
      // First save the lead, then open appropriate form
      this.savingLead.set(true);
      try {
        const leadId = await this.crmService.createLead({
          name: this.newLead.name!,
          companyName: this.newLead.companyName,
          phone: this.newLead.phone!,
          email: this.newLead.email!,
          city: this.newLead.city!,
          state: this.newLead.state!,
          source: this.newLead.source,
          stage: 'prospect', // Set to prospect first, will update after form submission
          score: this.newLead.score,
          notes: this.newLead.notes
        });
        
        this.pendingLeadId.set(leadId);
        this.isFromEdit.set(false);
        this.closeAddLeadModal();
        
        if (selectedStage === 'meeting-booked') {
          this.openBookingModal();
        } else if (selectedStage === 'meeting-conducted') {
          this.toastService.show('Please book a meeting first', 'error');
          // Revert to previous stage
          await this.crmService.updateLead(leadId, { stage: 'prospect' });
          this.loadLeads();
        } else if (selectedStage === 'follow-up') {
          this.openFollowUpModal();
        }
      } catch (error) {
        console.error('Error creating lead:', error);
        this.toastService.show('Failed to add lead', 'error');
      } finally {
        this.savingLead.set(false);
      }
      return;
    }

    // Normal save for other stages
    this.savingLead.set(true);
    try {
      const finalStage = this.newLead.stage || 'prospect';
      // Auto-set score based on stage
      const finalScore = this.getScoreByStage(finalStage);
      
      await this.crmService.createLead({
        name: this.newLead.name!,
        companyName: this.newLead.companyName,
        phone: this.newLead.phone!,
        email: this.newLead.email!,
        city: this.newLead.city!,
        state: this.newLead.state!,
        source: this.newLead.source,
        stage: finalStage,
        score: finalScore,
        notes: this.newLead.notes
      });
      
      this.toastService.show('Lead added successfully', 'success');
      this.closeAddLeadModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error creating lead:', error);
      this.toastService.show('Failed to add lead', 'error');
    } finally {
      this.savingLead.set(false);
    }
  }

  toggleColumn(column: 'name' | 'companyName' | 'phone' | 'email' | 'city' | 'state' | 'source' | 'stage' | 'assignedTo' | 'createdAt'): void {
    const current = this.visibleColumns();
    this.visibleColumns.set({
      ...current,
      [column]: !current[column]
    });
  }

  getVisibleColumnsCount(): number {
    return Object.values(this.visibleColumns()).filter(v => v).length;
  }

  openEditLeadModal(lead: Lead, event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }
    this.editingLead = lead;
    this.editLead = {
      name: lead.name,
      companyName: lead.companyName,
      phone: lead.phone,
      email: lead.email,
      city: lead.city,
      state: lead.state,
      source: lead.source,
      stage: lead.stage,
      score: lead.score,
      notes: lead.notes,
      assignedTo: lead.assignedTo
    };
    this.showEditLeadModal.set(true);
  }

  closeEditLeadModal(): void {
    this.showEditLeadModal.set(false);
    this.editingLead = null;
    this.editLead = {};
  }

  async updateLead(): Promise<void> {
    if (!this.editingLead?.id) return;

    // Validation
    if (!this.editLead.name || !this.editLead.phone || !this.editLead.email || 
        !this.editLead.city || !this.editLead.state) {
      this.toastService.show('Please fill all required fields', 'error');
      return;
    }

    // Check if stage changed to meeting-booked, meeting-conducted, or follow-up
    const newStage = this.editLead.stage || this.editingLead.stage;
    const oldStage = this.editingLead.stage;
    
    if (newStage === 'meeting-booked' && oldStage !== 'meeting-booked') {
      // Update other fields first, then open booking modal
      this.updatingLead.set(true);
      try {
        await this.crmService.updateLead(this.editingLead.id, {
          name: this.editLead.name!,
          companyName: this.editLead.companyName,
          phone: this.editLead.phone!,
          email: this.editLead.email!,
          city: this.editLead.city!,
          state: this.editLead.state!,
          source: this.editLead.source,
          stage: oldStage, // Keep old stage for now
          score: this.editLead.score,
          notes: this.editLead.notes,
          assignedTo: this.editLead.assignedTo || undefined
        });
        
        this.pendingLeadId.set(this.editingLead.id);
        this.isFromEdit.set(true);
        this.closeEditLeadModal();
        this.openBookingModal();
      } catch (error) {
        console.error('Error updating lead:', error);
        this.toastService.show('Failed to update lead', 'error');
      } finally {
        this.updatingLead.set(false);
      }
      return;
    }

    if (newStage === 'follow-up' && oldStage !== 'follow-up') {
      // Update other fields first, then open follow-up modal
      this.updatingLead.set(true);
      try {
        await this.crmService.updateLead(this.editingLead.id, {
          name: this.editLead.name!,
          companyName: this.editLead.companyName,
          phone: this.editLead.phone!,
          email: this.editLead.email!,
          city: this.editLead.city!,
          state: this.editLead.state!,
          source: this.editLead.source,
          stage: oldStage, // Keep old stage for now
          score: this.editLead.score,
          notes: this.editLead.notes,
          assignedTo: this.editLead.assignedTo || undefined
        });
        
        this.pendingLeadId.set(this.editingLead.id);
        this.isFromEdit.set(true);
        this.closeEditLeadModal();
        this.openFollowUpModal();
      } catch (error) {
        console.error('Error updating lead:', error);
        this.toastService.show('Failed to update lead', 'error');
      } finally {
        this.updatingLead.set(false);
      }
      return;
    }

    if (newStage === 'meeting-conducted' && oldStage !== 'meeting-conducted') {
      // Check if meeting exists
      if (!this.editingLead?.id) return;
      const editingLeadId = this.editingLead.id;
      const lead = this.leads().find(l => l.id === editingLeadId);
      if (!lead || !lead.meeting || lead.meeting.status !== 'scheduled') {
        this.toastService.show('Please book a meeting first before marking as conducted', 'error');
        return;
      }
      
      // Update other fields first, then open conduction modal
      this.updatingLead.set(true);
      try {
        await this.crmService.updateLead(this.editingLead.id, {
          name: this.editLead.name!,
          companyName: this.editLead.companyName,
          phone: this.editLead.phone!,
          email: this.editLead.email!,
          city: this.editLead.city!,
          state: this.editLead.state!,
          source: this.editLead.source,
          stage: oldStage, // Keep old stage for now
          score: this.editLead.score,
          notes: this.editLead.notes,
          assignedTo: this.editLead.assignedTo || undefined
        });
        
        if (this.editingLead?.id) {
          this.pendingLeadId.set(this.editingLead.id);
          this.isFromEdit.set(true);
          this.closeEditLeadModal();
          this.openConductionModal();
        }
      } catch (error) {
        console.error('Error updating lead:', error);
        this.toastService.show('Failed to update lead', 'error');
      } finally {
        this.updatingLead.set(false);
      }
      return;
    }

    // Normal update for other stages
    this.updatingLead.set(true);
    try {
      const finalStage = this.editLead.stage || this.editingLead.stage;
      // Auto-update score based on stage if stage changed
      let finalScore = this.editLead.score;
      if (finalStage !== oldStage) {
        finalScore = this.getScoreByStage(finalStage);
      }
      
      await this.crmService.updateLead(this.editingLead.id, {
        name: this.editLead.name!,
        companyName: this.editLead.companyName,
        phone: this.editLead.phone!,
        email: this.editLead.email!,
        city: this.editLead.city!,
        state: this.editLead.state!,
        source: this.editLead.source,
        stage: finalStage,
        score: finalScore,
        notes: this.editLead.notes,
        assignedTo: this.editLead.assignedTo || undefined
      });
      
      this.toastService.show('Lead updated successfully', 'success');
      this.closeEditLeadModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error updating lead:', error);
      this.toastService.show('Failed to update lead', 'error');
    } finally {
      this.updatingLead.set(false);
    }
  }

  // ================= Follow-up Scheduling =================
  
  openFollowUpModal(): void {
    const today = new Date().toISOString().split('T')[0];
    this.followUpData.set({
      date: today,
      time: '10:00',
      notes: ''
    });
    this.showFollowUpModal.set(true);
  }

  closeFollowUpModal(): void {
    this.showFollowUpModal.set(false);
    this.followUpData.set({
      date: '',
      time: '',
      notes: ''
    });
    this.pendingLeadId.set(null);
    this.isFromEdit.set(false);
  }

  async saveFollowUp(): Promise<void> {
    const leadId = this.pendingLeadId();
    if (!leadId) return;

    const followUp = this.followUpData();
    if (!followUp.date || !followUp.time || !followUp.notes.trim()) {
      this.toastService.show('Please fill all fields', 'error');
      return;
    }

    this.savingFollowUp.set(true);

    try {
      // Schedule follow-up
      await this.crmService.scheduleFollowUp(leadId, {
        date: followUp.date,
        time: followUp.time,
        notes: followUp.notes.trim()
      });

      // Create reminder with follow-up date and time
      const reminderDateTime = new Date(`${followUp.date}T${followUp.time}`);
      const remindersRef = collection(this.firestore, `leads/${leadId}/reminders`);
      await addDoc(remindersRef, {
        text: `Follow-up: ${followUp.notes.trim()}`,
        type: 'follow-up',
        dueDate: Timestamp.fromDate(reminderDateTime),
        createdAt: Timestamp.now()
      });

      // Create note with follow-up notes
      const notesRef = collection(this.firestore, `leads/${leadId}/notes`);
      await addDoc(notesRef, {
        text: followUp.notes.trim(),
        type: 'follow-up',
        createdAt: Timestamp.now()
      });

      // Create notification for follow-up (always create, will show for assigned user or admin)
      const lead = this.leads().find(l => l.id === leadId);
      const today = new Date().toISOString().split('T')[0];
      const isToday = followUp.date === today;
      
      // Create notification (will show for assigned user or admin)
      const notificationTitle = isToday 
        ? 'Follow-up Due Today' 
        : `Follow-up on ${followUp.date}`;
      
      try {
        await this.crmNotifService.createNotification({
          type: 'follow-up',
          title: notificationTitle,
          message: `Follow-up scheduled for ${lead?.name || 'Lead'}`,
          leadId: leadId,
          leadName: lead?.name || 'Unknown',
          date: followUp.date,
          time: followUp.time,
          isRead: false,
          userId: lead?.assignedTo || undefined
        });
        console.log('Follow-up notification created for:', followUp.date, followUp.time);
      } catch (error) {
        console.error('Error creating follow-up notification:', error);
      }

      this.toastService.show('✅ Follow-up scheduled successfully!', 'success');
      this.closeFollowUpModal();
      this.loadLeads();
    } catch (error) {
      console.error('Error scheduling follow-up:', error);
      this.toastService.show('Failed to schedule follow-up', 'error');
    } finally {
      this.savingFollowUp.set(false);
    }
  }

  // Helper methods for follow-up form
  updateFollowUpDate(value: string): void {
    this.followUpData.set({ ...this.followUpData(), date: value });
  }

  updateFollowUpTime(value: string): void {
    this.followUpData.set({ ...this.followUpData(), time: value });
  }

  updateFollowUpNotes(value: string): void {
    this.followUpData.set({ ...this.followUpData(), notes: value });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.filter-button-wrapper') && !target.closest('.columns-button-wrapper')) {
      this.showFilters.set(false);
      this.showColumns.set(false);
    }
  }

  ngOnDestroy(): void {
    this.leadsSub?.unsubscribe();
    this.routeSub?.unsubscribe();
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
        this.toastService.show('Empty CSV file', 'error');
        input.value = '';
        return;
      }

      this.csvPreview.set(rows);
      this.csvHeaders.set(Object.keys(rows[0] || []));
      this.showCsvModal.set(true);
    } catch (e) {
      console.error('CSV parse failed', e);
      this.toastService.show('CSV parse failed', 'error');
    } finally {
      input.value = '';
    }
  }

  addRowToPreview() {
    if (!this.csvHeaders().length) {
      this.csvHeaders.set([
        'name', 'companyName', 'phone', 'email', 'city', 'state', 'source', 'stage', 'score', 'notes'
      ]);
    }
    
    const newRow: Record<string, string> = {};
    this.csvHeaders().forEach(h => {
      newRow[h] = '';
    });
    
    this.csvPreview.set([...this.csvPreview(), newRow]);
  }

  deleteRowFromPreview(index: number) {
    const preview = [...this.csvPreview()];
    if (index >= 0 && index < preview.length) {
      preview.splice(index, 1);
      this.csvPreview.set(preview);
    }
  }

  hasValidationErrors(): boolean {
    return this.csvPreview().some((row) => {
      // Required fields: name, phone, email, city, state
      if (!row['name'] || !row['phone'] || !row['email'] || !row['city'] || !row['state']) return true;
      
      // Phone validation (should be numeric and at least 10 digits after cleaning)
      let phone = (row['phone'] || '').trim();
      // Clean phone number same way as in normalizeCSVRow
      phone = phone.replace(/\s+/g, '').replace(/-/g, '').replace(/\(/g, '').replace(/\)/g, '').replace(/\./g, '');
      if (!phone.startsWith('+')) {
        phone = phone.replace(/\D/g, '');
      }
      if (phone.length < 10 || (phone.startsWith('+') && phone.length < 12)) return true;
      
      // Email validation
      if (row['email'] && row['email'].trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(row['email'].trim())) return true;
      }
      
      // Stage validation (if provided, should be valid)
      if (row['stage'] && row['stage'].trim()) {
        const validStages = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
        if (!validStages.includes(row['stage'].trim().toLowerCase())) return true;
      }
      
      // Score validation (if provided, should be 0-100)
      if (row['score'] && row['score'].trim()) {
        const score = parseInt(row['score'].trim());
        if (isNaN(score) || score < 0 || score > 100) return true;
      }
      
      return false;
    });
  }

  isCellInvalid(row: Record<string, string>, header: string): boolean {
    const value = row[header] || '';
    
    if (header === 'name') {
      return !value.trim();
    }
    
    if (header === 'phone') {
      let phone = value.trim();
      // Clean phone number same way as in normalizeCSVRow
      phone = phone.replace(/\s+/g, '').replace(/-/g, '').replace(/\(/g, '').replace(/\)/g, '').replace(/\./g, '');
      if (!phone.startsWith('+')) {
        phone = phone.replace(/\D/g, '');
      }
      return !phone || phone.length < 10 || (phone.startsWith('+') && phone.length < 12);
    }
    
    if (header === 'email') {
      if (!value.trim()) return true;
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      return !emailRegex.test(value.trim());
    }
    
    if (header === 'city' || header === 'state') {
      return !value.trim();
    }
    
    if (header === 'stage' && value.trim()) {
      const validStages = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
      return !validStages.includes(value.trim().toLowerCase());
    }
    
    if (header === 'score' && value.trim()) {
      const score = parseInt(value.trim());
      return isNaN(score) || score < 0 || score > 100;
    }
    
    return false;
  }

  async confirmBulkUpload() {
    if (!this.csvPreview().length) return;
    if (this.hasValidationErrors()) {
      this.toastService.show('Please fix validation errors before importing', 'error');
      return;
    }

    try {
      this.importing.set(true);
      this.progress.set(0);
      
      const normalized = this.csvPreview().map((r) => this.normalizeCSVRow(r));
      const total = normalized.length;
      let done = 0;
      
      const colRef = collection(this.firestore, 'leads');
      let batch = writeBatch(this.firestore);
      let ops = 0;

      for (const row of normalized) {
        const docRef = doc(colRef); // Firestore will generate ID automatically
        
        // Build payload and remove undefined values (Firestore doesn't allow undefined)
        const payload: any = {
          name: row.name || '',
          phone: row.phone || '',
          email: row.email || '',
          city: row.city || '',
          state: row.state || '',
          stage: row.stage || 'prospect',
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        };
        
        // Only add optional fields if they have values
        if (row.companyName && row.companyName.trim() !== '') {
          payload.companyName = row.companyName;
        }
        if (row.source && row.source.trim() !== '') {
          payload.source = row.source;
        }
        if (row.score !== undefined && row.score !== null) {
          payload.score = row.score;
        }
        if (row.notes && row.notes.trim() !== '') {
          payload.notes = row.notes;
        }
        
        batch.set(docRef, payload);
        ops++;
        done++;
        this.progress.set(Math.round((done / total) * 100));
        
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(this.firestore);
          ops = 0;
        }
      }
      
      if (ops > 0) await batch.commit();
      
      this.toastService.show(`✅ Bulk upload complete! ${total} leads imported`, 'success');
      this.showCsvModal.set(false);
      this.csvPreview.set([]);
      this.csvHeaders.set([]);
      this.loadLeads();
    } catch (e) {
      console.error('Bulk upload failed', e);
      this.toastService.show('Bulk upload failed', 'error');
    } finally {
      this.importing.set(false);
      this.progress.set(0);
    }
  }

  cancelBulkUpload() {
    this.csvPreview.set([]);
    this.csvHeaders.set([]);
    this.showCsvModal.set(false);
  }

  private normalizeCSVRow(row: Record<string, string>): any {
    // Helper to find value by key (case-insensitive, handles spaces)
    const pick = (k: string): string => {
      // Try exact match first
      if (row[k] !== undefined && row[k] !== null && row[k].trim() !== '') {
        return row[k];
      }
      // Try lowercase
      const lowerKey = k.toLowerCase();
      if (row[lowerKey] !== undefined && row[lowerKey] !== null && row[lowerKey].trim() !== '') {
        return row[lowerKey];
      }
      // Try with spaces removed
      const noSpaceKey = lowerKey.replace(/\s+/g, '');
      if (row[noSpaceKey] !== undefined && row[noSpaceKey] !== null && row[noSpaceKey].trim() !== '') {
        return row[noSpaceKey];
      }
      // Try matching against all row keys (case-insensitive, space-insensitive)
      for (const rowKey of Object.keys(row)) {
        const normalizedRowKey = rowKey.toLowerCase().replace(/\s+/g, '');
        if (normalizedRowKey === noSpaceKey && row[rowKey] && row[rowKey].trim() !== '') {
          return row[rowKey];
        }
      }
      return '';
    };
    
    // Get stage value and normalize it
    let stageValue = pick('stage');
    if (!stageValue) {
      stageValue = 'prospect';
    }
    
    // Normalize stage: trim, lowercase, handle variations
    let stage = stageValue.trim().toLowerCase()
      .replace(/\s+/g, '-')  // Replace spaces with hyphens
      .replace(/_/g, '-');    // Replace underscores with hyphens
    
    // Handle common variations
    const stageMap: Record<string, string> = {
      'followup': 'follow-up',
      'follow up': 'follow-up',
      'notinterested': 'not-interested',
      'not interested': 'not-interested',
      'maybuylater': 'may-buy-later',
      'may buy later': 'may-buy-later',
      'meetingbooked': 'meeting-booked',
      'meeting booked': 'meeting-booked',
      'meetingconducted': 'meeting-conducted',
      'meeting conducted': 'meeting-conducted',
      'interestedtobuy': 'interested-to-buy',
      'interested to buy': 'interested-to-buy',
      'onnegotiation': 'on-negotiation',
      'on negotiation': 'on-negotiation',
      'trainingscheduled': 'training-scheduled',
      'training scheduled': 'training-scheduled'
    };
    
    if (stageMap[stage]) {
      stage = stageMap[stage];
    }
    
    const validStages = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
    const normalizedStage = validStages.includes(stage) ? stage : 'prospect';
    
    // Get phone and handle scientific notation
    let phoneValue = pick('phone') || pick('mobile') || pick('phonenumber') || pick('mobilenumber');
    
    // Clean phone number: remove spaces, dashes, parentheses, dots, and other formatting
    if (phoneValue) {
      // Handle scientific notation first
      if (this.isScientificNotation(phoneValue)) {
        phoneValue = this.convertScientificToNumber(phoneValue);
      }
      
      // Remove all spaces, dashes, parentheses, dots, and other formatting characters
      phoneValue = phoneValue.trim()
        .replace(/\s+/g, '')      // Remove all spaces
        .replace(/-/g, '')         // Remove dashes
        .replace(/\(/g, '')        // Remove opening parentheses
        .replace(/\)/g, '')        // Remove closing parentheses
        .replace(/\./g, '')        // Remove dots
        .replace(/\s/g, '');       // Remove any remaining whitespace
      
      // If it doesn't start with +, remove all non-digit characters
      if (!phoneValue.startsWith('+')) {
        phoneValue = phoneValue.replace(/\D/g, ''); // Remove all non-digits
      }
    }
    
    // Auto-set score based on stage
    const stageScore = this.getScoreByStage(normalizedStage as Lead['stage']);
    
    return {
      name: (pick('name') || '').trim(),
      companyName: (pick('companyName') || pick('company') || '').trim() || undefined,
      phone: phoneValue || '',
      email: (pick('email') || '').trim(),
      city: (pick('city') || '').trim(),
      state: (pick('state') || '').trim(),
      source: (pick('source') || '').trim() || undefined,
      stage: normalizedStage as Lead['stage'],
      score: stageScore,
      notes: (pick('notes') || '').trim() || undefined
    };
  }

  private parseCSV(text: string): Record<string, string>[] {
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length && !l.trim().startsWith('#')); // Skip comment lines
    if (!lines.length) return [];
    const headers = this.splitCSVLine(lines[0]).map((h) =>
      h.replace(/^\uFEFF/, '').trim()
    );
    const rows: Record<string, string>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = this.splitCSVLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        let value = (cells[idx] ?? '').trim();
        
        // Convert scientific notation to full number (for phone numbers)
        // Check if header is phone-related or if value looks like scientific notation
        const headerLower = h.toLowerCase().replace(/\s+/g, '');
        const isPhoneField = headerLower.includes('phone') || 
                            headerLower.includes('mobile') || 
                            headerLower.includes('contact') ||
                            headerLower === 'phone' ||
                            headerLower === 'mobile';
        
        // If it's a phone field, clean and convert scientific notation
        if (isPhoneField) {
          // Handle scientific notation first
          if (this.isScientificNotation(value)) {
            value = this.convertScientificToNumber(value);
          }
          
          // Clean phone number: remove spaces, dashes, parentheses, dots
          value = value.trim()
            .replace(/\s+/g, '')      // Remove all spaces
            .replace(/-/g, '')         // Remove dashes
            .replace(/\(/g, '')        // Remove opening parentheses
            .replace(/\)/g, '')        // Remove closing parentheses
            .replace(/\./g, '')        // Remove dots
            .replace(/\s/g, '');       // Remove any remaining whitespace
          
          // If it doesn't start with +, remove all non-digit characters
          if (!value.startsWith('+')) {
            value = value.replace(/\D/g, ''); // Remove all non-digits
          }
        } else if (this.isScientificNotation(value)) {
          // For non-phone fields that are scientific notation, just convert
          value = this.convertScientificToNumber(value);
        }
        
        row[h] = value;
      });
      rows.push(row);
    }
    return rows;
  }

  private isScientificNotation(value: string): boolean {
    // Check if value is in scientific notation (e.g., 9.14418E+11, 9.16879E+11)
    return /^[\d.]+[eE][+-]?\d+$/.test(value.trim());
  }

  private convertScientificToNumber(value: string): string {
    try {
      const num = parseFloat(value);
      if (!isNaN(num)) {
        // Convert to integer string (remove decimal if it's a whole number)
        const intNum = Math.round(num);
        return intNum.toString();
      }
    } catch (e) {
      console.error('Error converting scientific notation:', e);
    }
    return value;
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
      'name',
      'companyName',
      'phone',
      'email',
      'city',
      'state',
      'source',
      'stage',
      'score',
      'notes'
    ];

    const sample = [
      'John Doe',
      'ABC Company',
      '9876543210',
      'john.doe@example.com',
      'Mumbai',
      'Maharashtra',
      'Website',
      'prospect',
      '50',
      'Interested in product'
    ];

    const csv =
      [headers.join(','), sample.map((v) => this.escapeCSV(String(v))).join(',')].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'crm_leads_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private escapeCSV(val: string) {
    const needs = /[",\n]/.test(val);
    return needs ? `"${val.replace(/"/g, '""')}"` : val;
  }

  // Delete Lead
  async deleteLead(leadId: string | undefined, event?: Event): Promise<void> {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }

    if (!leadId) {
      this.toastService.show('Invalid lead ID', 'error');
      return;
    }

    if (!confirm('Are you sure you want to delete this lead? This action cannot be undone.')) {
      return;
    }

    try {
      await this.crmService.deleteLead(leadId);
      this.toastService.show('✅ Lead deleted successfully!', 'success');
      this.loadLeads();
    } catch (error) {
      console.error('Error deleting lead:', error);
      this.toastService.show('Failed to delete lead', 'error');
    }
  }
}

