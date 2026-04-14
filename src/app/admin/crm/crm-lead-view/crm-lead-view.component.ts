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
  limit,
  Timestamp,
  getDocs,
  updateDoc,
  deleteDoc
} from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CrmService, Lead } from '../../../services/crm.service';
import { CrmNotificationService } from '../../../services/crm-notification.service';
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
  meetings = signal<any[]>([]);
  showAllMeetings = signal(false); // Toggle to show all meetings or just first 5
  
  // Meeting statistics
  totalMeetings = computed(() => this.meetings().length);
  completedMeetings = computed(() => this.meetings().filter(m => m.status === 'completed').length);
  scheduledMeetings = computed(() => this.meetings().filter(m => m.status === 'scheduled').length);
  
  // Display only first 5 meetings initially
  displayedMeetings = computed(() => {
    const allMeetings = this.meetings();
    if (this.showAllMeetings()) {
      return allMeetings;
    }
    return allMeetings.slice(0, 5);
  });
  
  hasMoreMeetings = computed(() => this.meetings().length > 5);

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

  // Meeting Booking & Conduction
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
  currentMeeting = signal<any>(null);

  // Follow-up Scheduling
  showFollowUpModal = signal(false);
  followUpData = signal({
    date: '',
    time: '',
    notes: ''
  });
  savingFollowUp = signal(false);
  
  // Reschedule Meeting
  showRescheduleModal = signal(false);
  rescheduleMeetingId = signal<string | null>(null);
  rescheduleData = signal({
    date: '',
    time: '',
    mode: 'online' as 'online' | 'offline' | 'phone',
    link: '',
    location: ''
  });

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

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private authService: AuthService,
    private crmService: CrmService,
    private zone: NgZone,
    private crmNotifService: CrmNotificationService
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
      
      // Auto-update score if missing or doesn't match stage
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
      const expectedScore = stageScores[leadData.stage] || 20;
      
      // If score is missing or doesn't match stage, update it
      if (!leadData.score || leadData.score !== expectedScore) {
        leadData.score = expectedScore;
        // Update in database silently (don't show toast)
        try {
          await this.crmService.updateLead(this.leadId, { score: expectedScore });
        } catch (e) {
          console.error('Error updating score:', e);
        }
      }
      
      this.lead.set(leadData);

      // Load notes
      const notesRef = collection(this.firestore, `leads/${this.leadId}/notes`);
      const notesSnap = await getDocs(query(notesRef, limit(100)));
      this.notes.set(notesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      // Load reminders
      const remindersRef = collection(this.firestore, `leads/${this.leadId}/reminders`);
      const remindersSnap = await getDocs(query(remindersRef, limit(50)));
      this.reminders.set(remindersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      // Load meetings history
      const meetingsRef = collection(this.firestore, `leads/${this.leadId}/meetings`);
      const meetingsSnap = await getDocs(query(meetingsRef, limit(50)));
      const meetingsList = meetingsSnap.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          ...data,
          date: data['date'] || '',
          time: data['time'] || '',
          mode: data['mode'] || 'online',
          status: data['status'] || 'scheduled',
          location: data['location'] || '',
          link: data['link'] || '',
          rating: data['rating'] || 0,
          createdAt: data['createdAt']?.toDate?.() || data['createdAt'],
          completedAt: data['completedAt']?.toDate?.() || data['completedAt']
        };
      });
      
      // Sort meetings: scheduled first (upcoming/rescheduled), then by date (newest first)
      meetingsList.sort((a, b) => {
        // Priority: scheduled > completed > cancelled
        const statusOrder: Record<string, number> = {
          'scheduled': 1,
          'completed': 2,
          'cancelled': 3
        };
        
        const aStatus = a.status || 'scheduled';
        const bStatus = b.status || 'scheduled';
        
        // If different status, sort by status priority
        if (statusOrder[aStatus] !== statusOrder[bStatus]) {
          return statusOrder[aStatus] - statusOrder[bStatus];
        }
        
        // If same status, sort by date (newest first for scheduled, newest first for completed)
        const aDate = a.date || '';
        const bDate = b.date || '';
        if (aDate && bDate) {
          return bDate.localeCompare(aDate); // Newest first
        }
        
        // If dates are same, sort by time (latest first)
        const aTime = a.time || '';
        const bTime = b.time || '';
        if (aTime && bTime) {
          return bTime.localeCompare(aTime);
        }
        
        return 0;
      });
      
      this.meetings.set(meetingsList);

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
      prospect: 20,
      qualified: 50,
      disqualified: 10,
      'follow-up': 60,
      'not-interested': 5,
      'may-buy-later': 40,
      'meeting-booked': 70,
      'meeting-conducted': 85,
      'interested-to-buy': 75,
      'on-negotiation': 80,
      'training-scheduled': 90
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
      prospect: 45,
      qualified: 20,
      disqualified: 90,
      'follow-up': 15,
      'not-interested': 90,
      'may-buy-later': 30,
      'meeting-booked': 10,
      'meeting-conducted': 5,
      'interested-to-buy': 12,
      'on-negotiation': 7,
      'training-scheduled': 3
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

    const probs = { 
      prospect: 10, 
      qualified: 50, 
      disqualified: 0,
      'follow-up': 65,
      'not-interested': 0,
      'may-buy-later': 40,
      'meeting-booked': 75,
      'meeting-conducted': 90,
      'interested-to-buy': 80,
      'on-negotiation': 85,
      'training-scheduled': 95
    };
    const labels = ['Prospect', 'Qualified', 'Disqualified', 'Follow-Up', 'Not Interested', 'May Buy Later', 'Meeting Booked', 'Meeting Conducted', 'Interested to Buy', 'On Negotiation', 'Training Scheduled'];
    const values = [probs.prospect, probs.qualified, probs.disqualified, probs['follow-up'], probs['not-interested'], probs['may-buy-later'], probs['meeting-booked'], probs['meeting-conducted'], probs['interested-to-buy'], probs['on-negotiation'], probs['training-scheduled']];
    const stageOrder = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
    const currentStage = stageOrder.indexOf(lead.stage);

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

  async updateStage(stage: Lead['stage']): Promise<void> {
    if (!this.leadId) return;
    
    try {
      // If changing to meeting-booked, open booking modal (don't update stage yet)
      if (stage === 'meeting-booked') {
        // Just open booking modal, don't update stage
        this.openBookingModal();
        this.toast.show('Please fill meeting details to book meeting', 'info');
        return;
      }

      // If changing to meeting-conducted, check if meeting exists
      if (stage === 'meeting-conducted') {
        const currentLead = this.lead();
        if (currentLead && currentLead.meeting && currentLead.meeting.status === 'scheduled') {
          // Meeting exists, open conduction modal (don't update stage yet)
          this.openConductionModal();
          this.toast.show('Please complete meeting details', 'info');
          return;
        } else {
          // No meeting found, show error
          this.toast.show('Please book a meeting first before marking as conducted', 'error');
          return;
        }
      }

      // If changing to follow-up, open follow-up modal (don't update stage yet)
      if (stage === 'follow-up') {
        this.openFollowUpModalForStage();
        this.toast.show('Please fill follow-up details', 'info');
        return;
      }

      // For other stages, just update normally
      // Auto-update score based on stage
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
      const newScore = stageScores[stage] || 20;
      
      await this.crmService.updateLead(this.leadId, { stage, score: newScore }, this.currentUserId || undefined);
      // Reload lead data to get updated score
      await this.loadLeadData();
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
      await this.crmService.updateLead(this.leadId, { assignedTo: assignToId }, this.currentUserId || undefined);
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
      // Use deleteField() to properly remove the assignedTo field
      await this.crmService.updateLead(this.leadId, { assignedTo: undefined });
      const currentLead = this.lead();
      if (currentLead) {
        // Remove assignedTo from local state
        const { assignedTo, ...leadWithoutAssignedTo } = currentLead;
        this.lead.set(leadWithoutAssignedTo as Lead);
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
    
    // Add activity to track note addition for active leads calculation
    const leadRef = doc(this.firestore, `leads/${this.leadId}`);
    const leadSnap = await getDoc(leadRef);
    const currentLead = leadSnap.data() as Lead;
    const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
    activities.push({
      type: 'note-added',
      timestamp: Timestamp.now(),
      note: text.substring(0, 50), // Store first 50 chars
      by: this.currentUserId || 'system'
    });
    await updateDoc(leadRef, {
      activities,
      updatedAt: Timestamp.now()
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
      const reminderDoc = await addDoc(remindersRef, {
        text: reminderText,
        type: this.newReminderType(),
        dueDate: Timestamp.fromDate(new Date(dueDate)),
        createdAt: Timestamp.now()
      });
      
      // Add activity to track reminder addition for active leads calculation
      const leadRef = doc(this.firestore, `leads/${this.leadId}`);
      const leadSnap = await getDoc(leadRef);
      const currentLead = leadSnap.data() as Lead;
      const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
      activities.push({
        type: 'reminder-added',
        timestamp: Timestamp.now(),
        reminder: reminderText.substring(0, 50), // Store first 50 chars
        dueDate: Timestamp.fromDate(new Date(dueDate)),
        by: this.currentUserId || 'system'
      });
      await updateDoc(leadRef, {
        activities,
        updatedAt: Timestamp.now()
      });
      
      // Create notification for the reminder
      const dueDateObj = new Date(dueDate);
      const dueDateStr = dueDateObj.toISOString().split('T')[0];
      const reminderTime = dueDateObj.toTimeString().split(' ')[0].substring(0, 5); // HH:MM format
      const today = new Date().toISOString().split('T')[0];
      
      // Only create notification if due date is today or in the future
      if (dueDateStr >= today) {
        const lead = this.lead();
        await this.crmNotifService.createNotification({
          type: 'reminder',
          title: `Reminder: ${reminderText}`,
          message: `Reminder for ${lead?.name || 'Lead'}`,
          leadId: this.leadId,
          leadName: lead?.name || 'Unknown',
          date: dueDateStr,
          time: reminderTime,
          isRead: false,
          userId: lead?.assignedTo || undefined,
          reminderId: reminderDoc.id
        });
      }
      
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

  // ================= Meeting Booking =================
  
  openBookingModal(): void {
    // Reset form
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
  }

  async saveMeeting(): Promise<void> {
    if (!this.leadId) return;

    const booking = this.bookingData();
    if (!booking.date || !booking.time) {
      this.toast.show('Please select date and time', 'error');
      return;
    }

    if (booking.mode === 'online' && !booking.link) {
      this.toast.show('Please provide meeting link for online meetings', 'error');
      return;
    }

    if (booking.mode === 'offline' && !booking.location) {
      this.toast.show('Please provide location for offline meetings', 'error');
      return;
    }

    this.savingMeeting.set(true);

    try {
      // Book meeting (this will automatically set stage to meeting-booked)
      await this.crmService.bookMeeting(this.leadId, {
        date: booking.date,
        time: booking.time,
        mode: booking.mode,
        link: booking.mode === 'online' ? booking.link : undefined,
        location: booking.mode === 'offline' ? booking.location : undefined
      });

      // Create notification if meeting is today
      const today = new Date().toISOString().split('T')[0];
      if (booking.date === today) {
        const lead = this.lead();
        await this.crmNotifService.createNotification({
          type: 'meeting',
          title: 'Meeting Scheduled Today',
          message: `Meeting with ${lead?.name || 'Lead'} at ${booking.time}`,
          leadId: this.leadId,
          leadName: lead?.name || 'Unknown',
          date: booking.date,
          time: booking.time,
          isRead: false,
          userId: lead?.assignedTo || undefined
        });
      }

      this.toast.show('✅ Meeting booked successfully!', 'success');
      this.closeBookingModal();
      await this.loadLeadData();
    } catch (error) {
      console.error('Error booking meeting:', error);
      this.toast.show('Failed to book meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  // ================= Meeting Conduction =================

  openConductionModal(): void {
    const lead = this.lead();
    if (!lead || !lead.meeting) {
      this.toast.show('No meeting found for this lead', 'error');
      return;
    }

    if (lead.meeting.status === 'completed') {
      this.toast.show('Meeting already completed', 'info');
      return;
    }

    // Pre-fill with existing data if available
    this.conductionData.set({
      rating: lead.meeting.rating || 0,
      feedback: lead.meeting.feedback || '',
      paymentStatus: lead.meeting.paymentStatus || 'not-applicable',
      paymentAmount: lead.meeting.paymentAmount || 0
    });

    this.currentMeeting.set(lead.meeting);
    this.showConductionModal.set(true);
  }

  openConductionModalForMeeting(meeting: any): void {
    if (!meeting || !meeting.id) {
      this.toast.show('Invalid meeting', 'error');
      return;
    }

    if (meeting.status === 'completed') {
      this.toast.show('Meeting already completed', 'info');
      return;
    }

    // Pre-fill with existing data if available
    this.conductionData.set({
      rating: meeting.rating || 0,
      feedback: meeting.feedback || '',
      paymentStatus: meeting.paymentStatus || 'not-applicable',
      paymentAmount: meeting.paymentAmount || 0
    });

    this.currentMeeting.set(meeting);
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
    this.currentMeeting.set(null);
  }

  async completeMeeting(): Promise<void> {
    if (!this.leadId) return;

    const meeting = this.currentMeeting();
    if (!meeting || !meeting.id) {
      this.toast.show('No meeting found', 'error');
      return;
    }

    const conduction = this.conductionData();
    if (conduction.rating < 1 || conduction.rating > 5) {
      this.toast.show('Please provide a rating between 1 and 5', 'error');
      return;
    }

    if (!conduction.feedback || conduction.feedback.trim() === '') {
      this.toast.show('Please provide feedback', 'error');
      return;
    }

    this.savingMeeting.set(true);

    try {
      // Complete meeting (this will automatically set stage to meeting-conducted)
      await this.crmService.completeMeeting(this.leadId, meeting.id, {
        rating: conduction.rating,
        feedback: conduction.feedback.trim(),
        paymentStatus: conduction.paymentStatus,
        paymentAmount: conduction.paymentAmount || 0
      });

      // If this was the lead's current meeting, update it
      const lead = this.lead();
      if (lead?.meeting?.id === meeting.id) {
        const updatedMeeting = {
          ...meeting,
          status: 'completed',
          rating: conduction.rating,
          feedback: conduction.feedback.trim(),
          paymentStatus: conduction.paymentStatus,
          paymentAmount: conduction.paymentAmount || 0,
          completedAt: Timestamp.now()
        };
        await this.crmService.updateLead(this.leadId, {
          meeting: updatedMeeting,
          stage: 'meeting-conducted'
        });
      }

      // Add meeting notes/feedback as a note so it shows in the "Notes" section
      if (conduction.feedback.trim()) {
        await this.addNoteInternal(
          `[Meeting ${meeting.date || ''} at ${meeting.time || ''}] ${conduction.feedback.trim()}`,
          'Meeting'
        );
      }

      this.toast.show('✅ Meeting completed successfully!', 'success');
      this.closeConductionModal();
      await this.loadLeadData();
    } catch (error) {
      console.error('Error completing meeting:', error);
      this.toast.show('Failed to complete meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  canBookMeeting(): boolean {
    const lead = this.lead();
    if (!lead) return false;
    // Can book if no current meeting or current meeting is cancelled
    return !lead.meeting || lead.meeting.status === 'cancelled';
  }

  canCompleteMeeting(): boolean {
    const lead = this.lead();
    if (!lead || !lead.meeting) return false;
    // Can complete if meeting is scheduled (always show button if meeting exists)
    return lead.meeting.status === 'scheduled';
  }

  getPaymentAmount(meeting: any): number {
    return meeting?.paymentAmount || 0;
  }

  getPaymentStatus(meeting: any): string | undefined {
    return meeting?.paymentStatus;
  }

  getMeetingRating(meeting: any): number {
    return meeting?.rating || 0;
  }

  getMeetingStatus(meeting: any): string | undefined {
    return meeting?.status;
  }

  getMeetingLink(meeting: any): string | undefined {
    return meeting?.link;
  }

  getMeetingLocation(meeting: any): string | undefined {
    return meeting?.location;
  }

  getMeetingDate(meeting: any): string | undefined {
    return meeting?.date;
  }

  getMeetingTime(meeting: any): string | undefined {
    return meeting?.time;
  }

  getMeetingMode(meeting: any): 'online' | 'offline' | 'phone' | undefined {
    return meeting?.mode;
  }

  getMeetingStatusColor(status: string): string {
    if (status === 'completed') return '#10b981';
    if (status === 'scheduled') return '#f59e0b';
    return '#6b7280';
  }

  getMeetingStatusBgColor(status: string): string {
    if (status === 'completed') return '#d1fae5';
    if (status === 'scheduled') return '#fef3c7';
    return '#fee2e2';
  }

  getMeetingStatusTextColor(status: string): string {
    if (status === 'completed') return '#065f46';
    if (status === 'scheduled') return '#92400e';
    return '#991b1b';
  }

  getMeetingStatusLabel(status: string): string {
    if (status === 'completed') return 'Completed';
    if (status === 'scheduled') return 'Scheduled';
    return 'Cancelled';
  }

  // Reschedule Meeting
  openRescheduleModal(meeting: any): void {
    if (!meeting || !meeting.id) return;
    
    this.rescheduleMeetingId.set(meeting.id);
    this.rescheduleData.set({
      date: meeting.date || '',
      time: meeting.time || '',
      mode: meeting.mode || 'online',
      link: meeting.link || '',
      location: meeting.location || ''
    });
    this.showRescheduleModal.set(true);
  }

  closeRescheduleModal(): void {
    this.showRescheduleModal.set(false);
    this.rescheduleMeetingId.set(null);
    this.rescheduleData.set({
      date: '',
      time: '',
      mode: 'online',
      link: '',
      location: ''
    });
  }

  async saveReschedule(): Promise<void> {
    const meetingId = this.rescheduleMeetingId();
    if (!meetingId || !this.leadId) return;

    const reschedule = this.rescheduleData();
    if (!reschedule.date || !reschedule.time) {
      this.toast.show('Please select date and time', 'error');
      return;
    }

    if (reschedule.mode === 'online' && !reschedule.link) {
      this.toast.show('Please provide meeting link for online meetings', 'error');
      return;
    }

    if (reschedule.mode === 'offline' && !reschedule.location) {
      this.toast.show('Please provide location for offline meetings', 'error');
      return;
    }

    this.savingMeeting.set(true);

    try {
      const meetingRef = doc(this.firestore, `leads/${this.leadId}/meetings/${meetingId}`);
      const updateData: any = {
        date: reschedule.date,
        time: reschedule.time,
        mode: reschedule.mode,
        updatedAt: Timestamp.now()
      };

      if (reschedule.mode === 'online') {
        updateData.link = reschedule.link;
        updateData.location = null;
      } else if (reschedule.mode === 'offline') {
        updateData.location = reschedule.location;
        updateData.link = null;
      } else {
        updateData.link = null;
        updateData.location = null;
      }

      await updateDoc(meetingRef, updateData);
      
      // Get the meeting document to preserve createdAt
      const meetingDoc = await getDoc(meetingRef);
      const meetingData = meetingDoc.data();
      
      // Always update lead's meeting field to show rescheduled meeting in top section
      const leadMeetingUpdate: any = {
        date: reschedule.date,
        time: reschedule.time,
        mode: reschedule.mode,
        id: meetingId,
        status: 'scheduled',
        updatedAt: Timestamp.now(),
        createdAt: meetingData?.['createdAt'] || Timestamp.now() // Preserve original creation time
      };
      
      if (reschedule.mode === 'online') {
        leadMeetingUpdate.link = reschedule.link;
        // Remove location if it exists
        if (leadMeetingUpdate.location) {
          delete leadMeetingUpdate.location;
        }
      } else if (reschedule.mode === 'offline') {
        leadMeetingUpdate.location = reschedule.location;
        // Remove link if it exists
        if (leadMeetingUpdate.link) {
          delete leadMeetingUpdate.link;
        }
      } else {
        // Phone mode - remove both link and location
        if (leadMeetingUpdate.link) {
          delete leadMeetingUpdate.link;
        }
        if (leadMeetingUpdate.location) {
          delete leadMeetingUpdate.location;
        }
      }
      
      // Always update lead's meeting field and ensure stage is meeting-booked
      // This makes the rescheduled meeting appear in the top section
      await this.crmService.updateLead(this.leadId, {
        meeting: leadMeetingUpdate,
        stage: 'meeting-booked' // Ensure stage is set to meeting-booked so top section shows
      });
      
      this.toast.show('✅ Meeting rescheduled successfully!', 'success');
      this.closeRescheduleModal();
      await this.loadLeadData();
    } catch (error) {
      console.error('Error rescheduling meeting:', error);
      this.toast.show('Failed to reschedule meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  async cancelMeeting(meetingId: string): Promise<void> {
    if (!meetingId || !this.leadId) return;

    if (!confirm('Are you sure you want to cancel this meeting?')) {
      return;
    }

    this.savingMeeting.set(true);

    try {
      const meetingRef = doc(this.firestore, `leads/${this.leadId}/meetings/${meetingId}`);
      await updateDoc(meetingRef, {
        status: 'cancelled',
        updatedAt: Timestamp.now()
      });
      
      // If this was the current meeting, remove it from lead and update stage
      const lead = this.lead();
      if (lead?.meeting?.id === meetingId) {
        // Find the most recent completed meeting to show in top section
        const allMeetings = this.meetings();
        const completedMeetings = allMeetings
          .filter(m => m.status === 'completed' && m.id !== meetingId)
          .sort((a, b) => {
            const dateA = a.completedAt ? (a.completedAt.toDate ? a.completedAt.toDate() : new Date(a.completedAt)) : new Date(0);
            const dateB = b.completedAt ? (b.completedAt.toDate ? b.completedAt.toDate() : new Date(b.completedAt)) : new Date(0);
            return dateB.getTime() - dateA.getTime();
          });
        
        const updateData: any = {
          stage: lead.stage === 'meeting-booked' || lead.stage === 'meeting-conducted' ? 'qualified' : lead.stage
        };
        
        // If there's a completed meeting, show it in top section
        if (completedMeetings.length > 0) {
          const latestCompleted = completedMeetings[0];
          const completedMeetingData: any = {
            id: latestCompleted.id,
            date: latestCompleted.date,
            time: latestCompleted.time,
            mode: latestCompleted.mode,
            status: 'completed',
            rating: latestCompleted.rating || 0,
            feedback: latestCompleted.feedback || '',
            paymentStatus: latestCompleted.paymentStatus || 'not-applicable',
            paymentAmount: latestCompleted.paymentAmount || 0,
            completedAt: latestCompleted.completedAt || Timestamp.now()
          };
          
          if (latestCompleted.mode === 'online' && latestCompleted.link) {
            completedMeetingData.link = latestCompleted.link;
          }
          if (latestCompleted.mode === 'offline' && latestCompleted.location) {
            completedMeetingData.location = latestCompleted.location;
          }
          
          updateData.meeting = completedMeetingData;
          updateData.stage = 'meeting-conducted';
        } else {
          // No completed meeting, remove meeting field
          updateData.meeting = undefined;
        }
        
        await this.crmService.updateLead(this.leadId, updateData);
      }
      
      this.toast.show('✅ Meeting cancelled successfully!', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error cancelling meeting:', error);
      this.toast.show('Failed to cancel meeting', 'error');
    } finally {
      this.savingMeeting.set(false);
    }
  }

  // Helper methods for reschedule form
  updateRescheduleDate(value: string): void {
    this.rescheduleData.set({ ...this.rescheduleData(), date: value });
  }

  updateRescheduleTime(value: string): void {
    this.rescheduleData.set({ ...this.rescheduleData(), time: value });
  }

  updateRescheduleMode(value: string): void {
    this.rescheduleData.set({ ...this.rescheduleData(), mode: value as 'online' | 'offline' | 'phone' });
  }

  updateRescheduleLink(value: string): void {
    this.rescheduleData.set({ ...this.rescheduleData(), link: value });
  }

  updateRescheduleLocation(value: string): void {
    this.rescheduleData.set({ ...this.rescheduleData(), location: value });
  }

  // ================= Follow-up Scheduling =================

  openFollowUpModalForStage(): void {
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
  }

  async saveFollowUp(): Promise<void> {
    if (!this.leadId) return;

    const followUp = this.followUpData();
    if (!followUp.date || !followUp.time || !followUp.notes.trim()) {
      this.toast.show('Please fill all fields', 'error');
      return;
    }

    this.savingFollowUp.set(true);

    try {
      // Schedule follow-up
      await this.crmService.scheduleFollowUp(this.leadId, {
        date: followUp.date,
        time: followUp.time,
        notes: followUp.notes.trim()
      });

      // Create reminder with follow-up date and time
      const reminderDateTime = new Date(`${followUp.date}T${followUp.time}`);
      const remindersRef = collection(this.firestore, `leads/${this.leadId}/reminders`);
      await addDoc(remindersRef, {
        text: `Follow-up: ${followUp.notes.trim()}`,
        type: 'follow-up',
        dueDate: Timestamp.fromDate(reminderDateTime),
        createdAt: Timestamp.now()
      });

      // Create note with follow-up notes
      await this.addNoteInternal(followUp.notes.trim(), 'follow-up');

      // Create notification for follow-up (always create, will show for assigned user or admin)
      const lead = this.lead();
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
          leadId: this.leadId,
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

      this.toast.show('✅ Follow-up scheduled successfully!', 'success');
      this.closeFollowUpModal();
      await this.loadLeadData();
    } catch (error) {
      console.error('Error scheduling follow-up:', error);
      this.toast.show('Failed to schedule follow-up', 'error');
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

  // Delete Lead
  async deleteLead(): Promise<void> {
    if (!this.leadId) return;

    if (!confirm('Are you sure you want to delete this lead? This action cannot be undone.')) {
      return;
    }

    try {
      await this.crmService.deleteLead(this.leadId);
      this.toast.show('✅ Lead deleted successfully!', 'success');
      // Navigate back to leads list
      this.router.navigate(['/admin/crm/leads']);
    } catch (error) {
      console.error('Error deleting lead:', error);
      this.toast.show('Failed to delete lead', 'error');
    }
  }

  // Mark DNP Activity
  async markDnpActivity(): Promise<void> {
    if (!this.leadId) return;

    try {
      await this.crmService.markDnpActivity(this.leadId, this.currentUserId || undefined);
      this.toast.show('✅ DNP / Call Back activity marked', 'success');
      await this.loadLeadData();
    } catch (error) {
      console.error('Error marking DNP activity:', error);
      this.toast.show('Failed to mark DNP activity', 'error');
    }
  }

  // Check if lead has DNP activity
  hasDnpActivity(): boolean {
    const lead = this.lead();
    if (!lead || !lead.activities || !Array.isArray(lead.activities)) return false;
    return lead.activities.some((activity: any) => activity.type === 'dnp-activity');
  }

  // Get DNP count for current stage only
  getDnpCountForCurrentStage(): number {
    const lead = this.lead();
    if (!lead || !lead.activities || !Array.isArray(lead.activities)) return 0;
    const currentStage = lead.stage;
    return lead.activities.filter((activity: any) => 
      activity.type === 'dnp-activity' && activity.stage === currentStage
    ).length;
  }

  // Get DNP count breakdown by stage
  getDnpCountByStage(): Record<string, number> {
    const lead = this.lead();
    if (!lead || !lead.activities || !Array.isArray(lead.activities)) return {};
    const breakdown: Record<string, number> = {};
    lead.activities.forEach((activity: any) => {
      if (activity.type === 'dnp-activity' && activity.stage) {
        breakdown[activity.stage] = (breakdown[activity.stage] || 0) + 1;
      }
    });
    return breakdown;
  }

  // Get total DNP count (all stages)
  getTotalDnpCount(): number {
    const lead = this.lead();
    if (!lead || !lead.activities || !Array.isArray(lead.activities)) return 0;
    return lead.activities.filter((activity: any) => activity.type === 'dnp-activity').length;
  }

  // Get DNP count by stage as array for template
  getDnpCountByStageEntries(): Array<{ stage: string; count: number }> {
    const breakdown = this.getDnpCountByStage();
    return Object.entries(breakdown)
      .map(([stage, count]) => ({ stage, count }))
      .sort((a, b) => {
        // Sort: current stage first, then by count (descending)
        const currentStage = this.lead()?.stage;
        if (a.stage === currentStage) return -1;
        if (b.stage === currentStage) return 1;
        return b.count - a.count;
      });
  }

  // Helper methods for template to handle string stage type
  getStageColorForString(stage: string): string {
    return this.getStageColor(stage as Lead['stage']);
  }

  getStageLabelForString(stage: string): string {
    return this.getStageLabel(stage as Lead['stage']);
  }
}

