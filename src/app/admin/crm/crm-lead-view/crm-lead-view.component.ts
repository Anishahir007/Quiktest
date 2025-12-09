import {
  Component,
  OnInit,
  ViewEncapsulation,
  AfterViewInit,
  NgZone,
  OnDestroy,
  signal,
  computed
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  doc,
  getDoc,
  collection,
  addDoc,
  query,
  where,
  Timestamp,
  getDocs,
  updateDoc,
  deleteDoc
} from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CrmService, Lead } from '../../../services/crm.service';
import { CommonModule, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartOptions } from 'chart.js';

@Component({
  selector: 'app-crm-lead-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, BaseChartDirective],
  templateUrl: './crm-lead-view.component.html',
  styleUrls: ['./crm-lead-view.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class CrmLeadViewComponent implements OnInit, AfterViewInit, OnDestroy {
  leadId = '';
  loading = signal(true);
  lead = signal<Lead | null>(null);
  notes = signal<any[]>([]);
  reminders = signal<any[]>([]);

  // User context
  currentUserId: string | null = null;
  currentUserRole: string | null = null;
  canAssignLeads = computed(() => {
    return this.currentUserRole === 'admin' || this.currentUserRole === 'sales-manager';
  });

  // Assignment
  salesAssociates = signal<Array<{ id: string; name: string; email: string }>>([]);
  allUsers = signal<Array<{ id: string; name: string; email: string; role: string }>>([]);
  selectedAssigneeId = signal<string>('');
  selectedAssigneeIdForModal = signal<string>('');

  // Lead Score & Charts
  leadScore = signal(0);
  estCloseDays = signal(30);
  estCloseText = signal('medium confidence');

  leadGaugeData: ChartData<'doughnut'> = {
    labels: ['Score', 'Remain'],
    datasets: [{ data: [0, 100], borderWidth: 0 }]
  };
  leadGaugeOptions: ChartOptions<'doughnut'> = {
    cutout: '70%',
    rotation: -90,
    circumference: 180,
    plugins: { legend: { display: false } }
  };

  forecastBarData: ChartData<'bar'> = {
    labels: ['New', 'Contacted', 'Qualified', 'Consideration', 'Negotiation', 'Won'],
    datasets: [{ label: 'Win %', data: [10, 30, 50, 70, 85, 95] }]
  };
  forecastBarOptions: ChartOptions<'bar'> = {
    responsive: true,
    plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => `${ctx.parsed.y}%` } } },
    scales: { y: { beginAtZero: true, max: 100, ticks: { callback: (v) => `${v}%` } } }
  };

  // Notes & Reminders
  newNote = signal('');
  newReminder = signal('');
  reminderDate = signal('');
  newReminderType = signal('general');
  selectedReminder: any = null;
  selectedReminderDate = signal('');
  showNoteModal = signal(false);
  showReminderModal = signal(false);
  showAssignModal = signal(false);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService,
    private crmService: CrmService,
    private zone: NgZone
  ) {}

  async ngOnInit(): Promise<void> {
    const leadId = this.route.snapshot.paramMap.get('id');
    if (!leadId) {
      this.toast.show('Invalid lead ID', 'error');
      this.router.navigate(['/admin/crm/leads']);
      return;
    }

    this.leadId = leadId;
    await this.loadUserContext();
    await this.loadSalesAssociates();
    await this.loadLeadData();
  }

  ngAfterViewInit(): void {
    // Any view initialization logic
  }

  ngOnDestroy(): void {
    // Cleanup if needed
  }

  async loadUserContext(): Promise<void> {
    this.currentUserId = await this.authService.getCurrentUserId();
    this.currentUserRole = await this.authService.getCurrentUserRole();
  }

  async loadSalesAssociates(): Promise<void> {
    if (!this.canAssignLeads()) return;
    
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

  async loadLeadData(): Promise<void> {
    this.loading.set(true);

    try {
      const leadRef = doc(this.firestore, 'leads', this.leadId);
      const snap = await getDoc(leadRef);
      
      if (!snap.exists()) {
        this.toast.show('Lead not found', 'error');
        this.router.navigate(['/admin/crm/leads']);
        return;
      }

      const leadData = { id: snap.id, ...snap.data() } as Lead;
      this.lead.set(leadData);

      // Load notes
      const notesRef = collection(this.firestore, `leads/${this.leadId}/notes`);
      const notesSnap = await getDocs(notesRef);
      this.notes.set(notesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      // Load reminders
      const remindersRef = collection(this.firestore, `leads/${this.leadId}/reminders`);
      const remindersSnap = await getDocs(remindersRef);
      this.reminders.set(remindersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      // Calculate lead score
      this.calculateLeadScore();
      this.updateLeadGauge();
      this.updateForecastBar();

      // Set selected assignee if exists
      if (leadData.assignedTo) {
        this.selectedAssigneeId.set(leadData.assignedTo);
      }

    } catch (error) {
      console.error('Error loading lead:', error);
      this.toast.show('Error loading lead data', 'error');
    }

    this.loading.set(false);
  }

  calculateLeadScore(): void {
    const lead = this.lead();
    if (!lead) return;

    let score = 0;

    // Stage weight
    const stageWeights: Record<Lead['stage'], number> = {
      new: 20,
      contacted: 35,
      qualified: 50,
      consideration: 65,
      negotiation: 80,
      won: 95
    };
    score += stageWeights[lead.stage] || 20;

    // Score field
    if (lead.score) {
      score += Math.min(20, lead.score * 0.2);
    }

    // Engagement boost (notes + reminders)
    const engagement = this.notes().length + this.reminders().length;
    if (engagement >= 5) score += 15;
    else if (engagement >= 3) score += 10;
    else if (engagement >= 1) score += 5;

    // Recency boost
    const lastNote = this.notes().length > 0 
      ? this.notes().reduce((a, b) => {
          const dateA = a.createdAt?.toDate?.() || a.createdAt || new Date(0);
          const dateB = b.createdAt?.toDate?.() || b.createdAt || new Date(0);
          return dateA > dateB ? a : b;
        })
      : null;
    
    if (lastNote) {
      const lastDate = lastNote.createdAt?.toDate?.() || lastNote.createdAt || new Date(0);
      const daysSince = (Date.now() - new Date(lastDate).getTime()) / 86400000;
      if (daysSince <= 7) score += 10;
      else if (daysSince <= 30) score += 5;
    }

    score = Math.min(100, Math.round(score));
    this.leadScore.set(score);

    // Estimate close days
    const stageDays: Record<Lead['stage'], number> = {
      new: 45,
      contacted: 30,
      qualified: 20,
      consideration: 14,
      negotiation: 7,
      won: 0
    };
    const baseDays = stageDays[lead.stage] || 30;
    const adjustedDays = Math.max(1, baseDays - Math.floor(score / 10));
    this.estCloseDays.set(adjustedDays);

    if (score >= 80) this.estCloseText.set('high confidence');
    else if (score >= 55) this.estCloseText.set('medium confidence');
    else this.estCloseText.set('low confidence');
  }

  updateLeadGauge(): void {
    const score = this.leadScore();
    this.leadGaugeData = {
      labels: ['Score', 'Remain'],
      datasets: [{
        data: [score, Math.max(0, 100 - score)],
        backgroundColor: ['#10b981', 'rgba(16,185,129,0.15)'],
        borderWidth: 0
      }]
    };
  }

  updateForecastBar(): void {
    const lead = this.lead();
    if (!lead) return;

    const probs = { new: 10, contacted: 30, qualified: 50, consideration: 70, negotiation: 85, won: 95 };
    const labels = ['New', 'Contacted', 'Qualified', 'Consideration', 'Negotiation', 'Won'];
    const values = [probs.new, probs.contacted, probs.qualified, probs.consideration, probs.negotiation, probs.won];
    const currentStage = ['new', 'contacted', 'qualified', 'consideration', 'negotiation', 'won'].indexOf(lead.stage);

    this.forecastBarData = {
      labels,
      datasets: [{
        label: 'Win %',
        data: values,
        backgroundColor: labels.map((_, i) => i === currentStage ? '#0ea5e9' : 'rgba(14,165,233,0.25)'),
        borderWidth: 0
      }]
    };
  }

  getInitials(name: string): string {
    if (!name) return '';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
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

  async updateStage(stage: Lead['stage']): Promise<void> {
    if (!this.leadId) return;
    
    try {
      await this.crmService.updateLead(this.leadId, { stage });
      const currentLead = this.lead();
      if (currentLead) {
        this.lead.set({ ...currentLead, stage });
      }
      this.calculateLeadScore();
      this.updateLeadGauge();
      this.updateForecastBar();
      this.toast.show('Stage updated', 'success');
    } catch (error) {
      console.error('Error updating stage:', error);
      this.toast.show('Failed to update stage', 'error');
    }
  }

  async assignLead(): Promise<void> {
    const assignToId = this.selectedAssigneeId();
    if (!this.leadId) return;
    
    if (!assignToId) {
      // Unassign
      await this.unassignLead();
      return;
    }
    
    const associate = this.salesAssociates().find(a => a.id === assignToId);
    if (!associate) {
      this.toast.show('Invalid associate selected', 'error');
      return;
    }

    try {
      await this.crmService.updateLead(this.leadId, { assignedTo: assignToId });
      const currentLead = this.lead();
      if (currentLead) {
        this.lead.set({ ...currentLead, assignedTo: assignToId });
      }
      this.toast.show(`Lead assigned to ${associate.name}`, 'success');
      
      // Add note
      await this.addNoteInternal(`Lead assigned to ${associate.name}`, 'System');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error assigning lead:', error);
      this.toast.show('Failed to assign lead', 'error');
    }
  }

  async unassignLead(): Promise<void> {
    if (!this.leadId) return;

    try {
      await this.crmService.updateLead(this.leadId, { assignedTo: undefined });
      const currentLead = this.lead();
      if (currentLead) {
        this.lead.set({ ...currentLead, assignedTo: undefined });
      }
      this.selectedAssigneeId.set('');
      this.selectedAssigneeIdForModal.set('');
      this.toast.show('Lead unassigned', 'success');
      
      await this.addNoteInternal('Lead unassigned', 'System');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error unassigning lead:', error);
      this.toast.show('Failed to unassign lead', 'error');
    }
  }

  getAssignedUserName(assignedToId: string | undefined): string {
    if (!assignedToId) return 'Unassigned';
    const user = this.allUsers().find(u => u.id === assignedToId);
    return user ? user.name : 'Unknown';
  }

  formatDate(ts: any): string {
    if (!ts) return 'N/A';
    const date = ts?.toDate?.() || ts;
    return formatDate(date, 'dd MMM yyyy, h:mm a', 'en-IN');
  }

  async addNote(): Promise<void> {
    const noteText = this.newNote().trim();
    if (!noteText) return;

    try {
      await this.addNoteInternal(noteText, 'General');
      this.newNote.set('');
      this.toast.show('Note added', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error adding note:', error);
      this.toast.show('Failed to add note', 'error');
    }
  }

  private async addNoteInternal(text: string, type: string): Promise<void> {
    const notesRef = collection(this.firestore, `leads/${this.leadId}/notes`);
    await addDoc(notesRef, {
      text,
      type,
      createdAt: Timestamp.now()
    });
  }

  async addReminder(): Promise<void> {
    const reminderText = this.newReminder().trim();
    const dueDate = this.reminderDate();
    
    if (!reminderText || !dueDate) {
      this.toast.show('Please fill all fields', 'error');
      return;
    }

    try {
      const remindersRef = collection(this.firestore, `leads/${this.leadId}/reminders`);
      await addDoc(remindersRef, {
        text: reminderText,
        type: this.newReminderType(),
        dueDate: Timestamp.fromDate(new Date(dueDate)),
        createdAt: Timestamp.now()
      });
      
      this.toast.show('Reminder added', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error adding reminder:', error);
      this.toast.show('Failed to add reminder', 'error');
    }
  }

  openReminder(reminder: any): void {
    this.selectedReminder = reminder;
    this.newReminder.set(reminder.text || '');
    this.newReminderType.set(reminder.type || 'general');
    const dueDate = reminder.dueDate?.toDate?.() || reminder.dueDate;
    const dateStr = dueDate ? new Date(dueDate).toISOString().slice(0, 16) : '';
    this.reminderDate.set(dateStr);
    this.selectedReminderDate.set(dateStr);
    this.showReminderModal.set(true);
  }

  closeReminderModal(): void {
    this.showReminderModal.set(false);
    this.selectedReminder = null;
    this.newReminder.set('');
    this.reminderDate.set('');
    this.newReminderType.set('general');
  }

  async updateReminder(): Promise<void> {
    if (!this.selectedReminder?.id) return;

    try {
      const ref = doc(this.firestore, `leads/${this.leadId}/reminders/${this.selectedReminder.id}`);
      await updateDoc(ref, {
        text: this.newReminder(),
        type: this.newReminderType(),
        dueDate: Timestamp.fromDate(new Date(this.reminderDate()))
      });
      
      this.toast.show('Reminder updated', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error updating reminder:', error);
      this.toast.show('Failed to update reminder', 'error');
    }
  }

  async deleteReminder(): Promise<void> {
    if (!this.selectedReminder?.id) return;

    try {
      const ref = doc(this.firestore, `leads/${this.leadId}/reminders/${this.selectedReminder.id}`);
      await deleteDoc(ref);
      this.toast.show('Reminder deleted', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error deleting reminder:', error);
      this.toast.show('Failed to delete reminder', 'error');
    }
  }

  async snoozeReminder(reminderId: string, days: number): Promise<void> {
    try {
      const reminderRef = doc(this.firestore, `leads/${this.leadId}/reminders/${reminderId}`);
      const newDue = new Date();
      newDue.setDate(newDue.getDate() + days);
      await updateDoc(reminderRef, { dueDate: Timestamp.fromDate(newDue) });
      this.toast.show('Reminder snoozed', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error snoozing reminder:', error);
      this.toast.show('Failed to snooze reminder', 'error');
    }
  }

  leadChipClass(score: number): string {
    if (score >= 80) return 'chip-high';
    if (score >= 55) return 'chip-med';
    return 'chip-low';
  }
}

