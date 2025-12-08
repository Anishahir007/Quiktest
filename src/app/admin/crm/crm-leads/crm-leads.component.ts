import { Component, OnInit, OnDestroy, signal, computed, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmService, Lead } from '../../../services/crm.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';

@Component({
  selector: 'app-crm-leads',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './crm-leads.component.html',
  styleUrls: ['./crm-leads.component.css']
})
export class CrmLeadsComponent implements OnInit, OnDestroy {
  loading = signal(true);
  leads = signal<Lead[]>([]);
  filteredLeads = signal<Lead[]>([]);
  
  // Search and filters
  searchText = signal('');
  selectedStage = signal<string>('');
  selectedSource = signal<string>('');
  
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
    phone: true,
    email: true,
    city: true,
    state: true,
    source: true,
    stage: true,
    assignedTo: true
  });
  
  // Add Lead Modal
  showAddLeadModal = signal(false);
  newLead: Partial<Lead> = {
    name: '',
    phone: '',
    email: '',
    city: '',
    state: '',
    source: '',
    stage: 'new',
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
  stages: Lead['stage'][] = ['new', 'contacted', 'qualified', 'consideration', 'negotiation', 'won'];
  sources = signal<string[]>([]);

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

  constructor(
    private crmService: CrmService,
    private toastService: ToastService,
    private authService: AuthService,
    private firestore: Firestore
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserContext();
    await this.loadSalesAssociates();
    this.loadLeads();
  }

  async loadUserContext(): Promise<void> {
    this.currentUserId = await this.authService.getCurrentUserId();
    this.currentUserRole = await this.authService.getCurrentUserRole();
  }

  async loadSalesAssociates(): Promise<void> {
    try {
      const usersRef = collection(this.firestore, 'Users');
      const usersSnapshot = await getDocs(usersRef);
      const associates: Array<{ id: string; name: string; email: string }> = [];
      const allUsersList: Array<{ id: string; name: string; email: string; role: string }> = [];
      
      usersSnapshot.forEach((userDoc) => {
        const data = userDoc.data() as any;
        const userInfo = {
          id: userDoc.id,
          name: data.name || data.email || 'Unknown',
          email: data.email || '',
          role: data.userRole || ''
        };
        
        allUsersList.push(userInfo);
        
        if (data.userRole === 'sales-associate') {
          associates.push({
            id: userDoc.id,
            name: data.name || data.email || 'Unknown',
            email: data.email || ''
          });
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
    this.loading.set(true);
    this.crmService.getLeads().then(leads$ => {
      leads$.subscribe({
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
    
    this.filteredLeads.set(filtered);
    this.currentPage.set(0);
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
    this.applyFilters();
  }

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

  exportCSV(): void {
    const leads = this.filteredLeads();
    const headers = ['Name', 'Phone', 'Email', 'City', 'State', 'Source', 'Stage', 'Score'];
    const rows = leads.map(lead => [
      lead.name,
      lead.phone,
      lead.email,
      lead.city,
      lead.state,
      lead.source || '',
      lead.stage,
      lead.score?.toString() || ''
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
      new: '#10b981',
      contacted: '#ec4899',
      qualified: '#ef4444',
      consideration: '#f97316',
      negotiation: '#8b5cf6',
      won: '#3b82f6'
    };
    return colors[stage] || '#6b7280';
  }

  getStageLabel(stage: Lead['stage']): string {
    return stage.charAt(0).toUpperCase() + stage.slice(1);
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
      stage: 'new',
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
      stage: 'new',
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

    this.savingLead.set(true);
    try {
      await this.crmService.createLead({
        name: this.newLead.name!,
        phone: this.newLead.phone!,
        email: this.newLead.email!,
        city: this.newLead.city!,
        state: this.newLead.state!,
        source: this.newLead.source,
        stage: this.newLead.stage || 'new',
        score: this.newLead.score,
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

  toggleColumn(column: 'name' | 'phone' | 'email' | 'city' | 'state' | 'source' | 'stage' | 'assignedTo'): void {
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

    this.updatingLead.set(true);
    try {
      await this.crmService.updateLead(this.editingLead.id, {
        name: this.editLead.name!,
        phone: this.editLead.phone!,
        email: this.editLead.email!,
        city: this.editLead.city!,
        state: this.editLead.state!,
        source: this.editLead.source,
        stage: this.editLead.stage || 'new',
        score: this.editLead.score,
        notes: this.editLead.notes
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

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.filter-button-wrapper') && !target.closest('.columns-button-wrapper')) {
      this.showFilters.set(false);
      this.showColumns.set(false);
    }
  }

  ngOnDestroy(): void {
    // Cleanup if needed
  }
}

