import { Injectable } from '@angular/core';
import { Firestore, collection, doc, docData, setDoc, deleteDoc, updateDoc, query, where, orderBy, limit, getDocs, getDoc, Timestamp, deleteField } from '@angular/fire/firestore';
import { Observable, from, map, combineLatest } from 'rxjs';
import { AuthService } from './auth.service';

export interface Meeting {
  id?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  mode: 'online' | 'offline' | 'phone';
  link?: string; // For online meetings
  location?: string; // For offline meetings
  status: 'scheduled' | 'completed' | 'cancelled';
  rating?: number; // 1-5 rating
  feedback?: string;
  paymentStatus?: 'pending' | 'paid' | 'partial' | 'not-applicable';
  paymentAmount?: number;
  createdAt?: Date | Timestamp;
  completedAt?: Date | Timestamp;
  createdBy?: string; // User ID who booked
  completedBy?: string; // User ID who completed
}

export interface FollowUp {
  id?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes: string;
  createdAt?: Date | Timestamp;
  createdBy?: string;
}

export interface Lead {
  id?: string;
  name: string;
  companyName?: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  source?: string;
  stage: 'prospect' | 'qualified' | 'disqualified' | 'follow-up' | 'not-interested' | 'may-buy-later' | 'meeting-booked' | 'meeting-conducted' | 'interested-to-buy' | 'on-negotiation' | 'training-scheduled';
  score?: number;
  storeId?: string;
  notes?: string;
  assignedTo?: string;
  meeting?: Meeting; // Current/upcoming meeting
  meetings?: Meeting[]; // All meetings history
  followUp?: FollowUp; // Current follow-up
  followUps?: FollowUp[]; // All follow-ups history
  activities?: Array<{
    type: string;
    timestamp: Date | Timestamp;
    from?: string;
    to?: string;
    by?: string;
    note?: string;
    stage?: string; // Stage when activity occurred (for DNP tracking)
  }>; // Activity history for tracking
  createdAt?: Date | Timestamp;
  updatedAt?: Date | Timestamp;
}

/** Persisted filter state for All Leads list so it survives navigation (e.g. View Lead → back). */
export interface CrmLeadsFilterState {
  searchText: string;
  selectedStage: string;
  selectedSource: string;
  selectedAgentId: string;
  selectedAssignedStatus: string;
  selectedDate: string;
  selectedActivityType: string;
  selectedActivityDate: string;
  excludeDnp: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class CrmService {
  private leadsCollection = 'leads';
  private savedLeadsFilter: CrmLeadsFilterState | null = null;

  getLeadsFilterState(): CrmLeadsFilterState | null {
    return this.savedLeadsFilter;
  }

  setLeadsFilterState(state: CrmLeadsFilterState | null): void {
    this.savedLeadsFilter = state;
  }

  constructor(
    private firestore: Firestore,
    private authService: AuthService
  ) {}

  // Get all leads (filtered by role)
  async getLeads(): Promise<Observable<Lead[]>> {
    const userId = await this.authService.getCurrentUserId();
    const userRole = await this.authService.getCurrentUserRole();
    const leadsRef = collection(this.firestore, this.leadsCollection);
    
    // Helper function to convert activities timestamps
    const convertActivities = (activities: any[]): any[] => {
      if (!activities || !Array.isArray(activities)) return [];
      return activities.map(activity => ({
        ...activity,
        timestamp: activity.timestamp?.toDate?.() || activity.timestamp
      }));
    };

    // If sales-associate, only show assigned leads
    if (userRole === 'sales-associate' && userId) {
      const q = query(leadsRef, where('assignedTo', '==', userId), limit(500));
      return from(getDocs(q)).pipe(
        map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any })) as Lead[]),
        map((leads: any[]) => leads.map(lead => ({
          ...lead,
          createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
          updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt,
          activities: convertActivities(lead.activities)
        })))
      );
    }

    // Admin and sales-manager see all leads
    return from(getDocs(query(leadsRef, limit(1000)))).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any })) as Lead[]),
      map((leads: any[]) => leads.map(lead => ({
        ...lead,
        createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
        updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt,
        activities: convertActivities(lead.activities)
      })))
    );
  }

  // Get lead by ID
  getLeadById(id: string): Observable<Lead | null> {
    const leadRef = doc(this.firestore, this.leadsCollection, id);
    return docData(leadRef, { idField: 'id' }).pipe(
      map((lead: any) => {
        if (!lead) return null;
        return {
          ...lead,
          createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
          updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt
        } as Lead;
      })
    );
  }

  // Create new lead
  async createLead(lead: Omit<Lead, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
    const leadsRef = collection(this.firestore, this.leadsCollection);
    const newLeadRef = doc(leadsRef);
    const leadData = {
      ...lead,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    };
    await setDoc(newLeadRef, leadData);
    return newLeadRef.id;
  }

  // Update lead
  async updateLead(id: string, updates: Partial<Lead>, userId?: string): Promise<void> {
    const leadRef = doc(this.firestore, this.leadsCollection, id);
    
    // Get current lead data for tracking changes
    const leadDoc = await getDoc(leadRef);
    const currentLead = leadDoc.data() as Lead;
    
    console.log('🔍 UPDATE LEAD - Current Lead:', currentLead?.stage);
    console.log('🔍 UPDATE LEAD - Updates:', updates);
    console.log('🔍 UPDATE LEAD - User ID:', userId);
    
    // Filter out undefined values and convert them to deleteField()
    const cleanUpdates: any = {
      updatedAt: Timestamp.now()
    };
    
    // Track activities
    const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
    console.log('🔍 Current activities count:', activities.length);
    
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) {
        // Use deleteField() to remove the field from Firestore
        cleanUpdates[key] = deleteField();
      } else {
        cleanUpdates[key] = value;
        
        // Track stage changes
        if (key === 'stage' && currentLead?.stage && currentLead.stage !== value) {
          const newActivity = {
            type: 'stage-change',
            timestamp: Timestamp.now(),
            from: currentLead.stage,
            to: value,
            by: userId || 'system'
          };
          activities.push(newActivity);
          console.log('✅ Stage change recorded:', newActivity);
        }
        
        // Track assignment changes
        if (key === 'assignedTo' && currentLead?.assignedTo !== value) {
          const newActivity = {
            type: 'assignment-change',
            timestamp: Timestamp.now(),
            from: currentLead?.assignedTo || 'unassigned',
            to: value || 'unassigned',
            by: userId || 'system'
          };
          activities.push(newActivity);
          console.log('✅ Assignment change recorded:', newActivity);
        }
      }
    }
    
    // Always add activities if there are any
    if (activities.length > 0) {
      cleanUpdates.activities = activities;
      console.log('✅ Saving activities to Firestore:', activities.length, 'total activities');
    }
    
    console.log('🔥 Final updates being saved:', cleanUpdates);
    await updateDoc(leadRef, cleanUpdates);
    console.log('✅ Lead updated successfully');
  }

  // Delete lead
  async deleteLead(id: string): Promise<void> {
    const leadRef = doc(this.firestore, this.leadsCollection, id);
    await deleteDoc(leadRef);
  }

  // Bulk delete leads
  async bulkDeleteLeads(ids: string[]): Promise<void> {
    const deletePromises = ids.map(id => this.deleteLead(id));
    await Promise.all(deletePromises);
  }

  // Bulk assign leads (assignedTo should be user ID)
  async bulkAssignLeads(ids: string[], assignedTo: string, userId?: string): Promise<void> {
    const updatePromises = ids.map(async (id) => {
      const leadRef = doc(this.firestore, this.leadsCollection, id);
      const leadDoc = await getDoc(leadRef);
      const currentLead = leadDoc.data() as Lead;
      
      const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
      activities.push({
        type: 'assignment-change',
        timestamp: Timestamp.now(),
        from: currentLead?.assignedTo || 'unassigned',
        to: assignedTo,
        by: userId || 'system'
      });
      
      return updateDoc(leadRef, {
        assignedTo,
        activities,
        updatedAt: Timestamp.now()
      });
    });
    await Promise.all(updatePromises);
  }

  // Bulk unassign leads
  async bulkUnassignLeads(ids: string[]): Promise<void> {
    const updatePromises = ids.map(id => 
      updateDoc(doc(this.firestore, this.leadsCollection, id), {
        assignedTo: deleteField(),
        updatedAt: Timestamp.now()
      })
    );
    await Promise.all(updatePromises);
  }

  // Bulk update lead stage
  async bulkUpdateLeadStage(ids: string[], stage: Lead['stage'], userId?: string): Promise<void> {
    const updatePromises = ids.map(async (id) => {
      const leadRef = doc(this.firestore, this.leadsCollection, id);
      const leadDoc = await getDoc(leadRef);
      const currentLead = leadDoc.data() as Lead;
      
      const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
      if (currentLead?.stage && currentLead.stage !== stage) {
        activities.push({
          type: 'stage-change',
          timestamp: Timestamp.now(),
          from: currentLead.stage,
          to: stage,
          by: userId || 'system'
        });
      }
      
      return updateDoc(leadRef, {
        stage,
        activities,
        updatedAt: Timestamp.now()
      });
    });
    await Promise.all(updatePromises);
  }

  // Get leads by stage
  async getLeadsByStage(stage: Lead['stage']): Promise<Observable<Lead[]>> {
    const leads$ = await this.getLeads();
    return leads$.pipe(
      map(leads => leads.filter(lead => lead.stage === stage))
    );
  }

  // Get CRM statistics
  async getCrmStats(): Promise<Observable<{
    totalLeads: number;
    qualifiedLeads: number;
    avgLeadScore: number;
    activeLeads: number;
    stageCounts: Record<Lead['stage'], number>;
    newThisWeek: number;
  }>> {
    const leads$ = await this.getLeads();
    return leads$.pipe(
      map(leads => {
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const qualified = leads.filter(l => l.stage === 'qualified').length;
        
        // Calculate scores for all leads (use stage-based score if score is missing)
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
        
        const scores = leads.map(l => l.score ?? stageScores[l.stage] ?? 20);
        const avgScore = scores.length > 0 
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0;
        
        // Active leads: leads with ANY activity in last 24 hours
        // Check: stage changes, notes added, reminders added, meetings, follow-ups, or any other activity
        const active = leads.filter(l => {
          // Check activities array for any activity in last 24 hours
          if (l.activities && Array.isArray(l.activities) && l.activities.length > 0) {
            for (const activity of l.activities) {
              if (activity.timestamp) {
                let activityDate: Date;
                if (activity.timestamp instanceof Date) {
                  activityDate = activity.timestamp;
                } else if ((activity.timestamp as any)?.toDate) {
                  activityDate = (activity.timestamp as any).toDate();
                } else if (typeof activity.timestamp === 'string' || typeof activity.timestamp === 'number') {
                  activityDate = new Date(activity.timestamp);
                } else {
                  // Skip if we can't parse the timestamp (might be Timestamp object without toDate)
                  continue;
                }
                if (activityDate >= dayAgo) {
                  return true; // Found activity in last 24 hours
                }
              }
            }
          }
          
          // Check updatedAt as fallback (for leads without activities array)
          const updated = l.updatedAt instanceof Date ? l.updatedAt : (l.updatedAt as any)?.toDate?.() || null;
          if (updated && updated >= dayAgo) {
            return true;
          }
          
          return false;
        }).length;
        const newThisWeek = leads.filter(l => {
          const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
          return created >= weekAgo;
        }).length;

        const stageCounts: Record<Lead['stage'], number> = {
          prospect: 0,
          qualified: 0,
          disqualified: 0,
          'follow-up': 0,
          'not-interested': 0,
          'may-buy-later': 0,
          'meeting-booked': 0,
          'meeting-conducted': 0,
          'interested-to-buy': 0,
          'on-negotiation': 0,
          'training-scheduled': 0
        } as Record<Lead['stage'], number>;

        leads.forEach(lead => {
          if (lead.stage in stageCounts) {
            stageCounts[lead.stage] = (stageCounts[lead.stage] || 0) + 1;
          }
        });

        return {
          totalLeads: leads.length,
          qualifiedLeads: qualified,
          avgLeadScore: avgScore,
          activeLeads: active,
          stageCounts,
          newThisWeek
        };
      })
    );
  }

  // Get recent leads
  async getRecentLeads(limit: number = 10): Promise<Observable<Lead[]>> {
    const leads$ = await this.getLeads();
    return leads$.pipe(
      map(leads => {
        return leads
          .sort((a, b) => {
            const dateA = a.createdAt instanceof Date ? a.createdAt : (a.createdAt as any)?.toDate?.() || new Date(0);
            const dateB = b.createdAt instanceof Date ? b.createdAt : (b.createdAt as any)?.toDate?.() || new Date(0);
            return dateB.getTime() - dateA.getTime();
          })
          .slice(0, limit);
      })
    );
  }

  // Get monthly trends
  async getMonthlyTrends(): Promise<Observable<{ month: string; leads: number; conversions: number }[]>> {
    const leads$ = await this.getLeads();
    return leads$.pipe(
      map(leads => {
        const trends: { month: string; leads: number; conversions: number }[] = [];
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        
        // Get last 6 months including current month
        const now = new Date();
        for (let i = 5; i >= 0; i--) {
          const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
          const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
          
          const monthLeads = leads.filter(l => {
            const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
            return created >= monthStart && created <= monthEnd;
          });

          const conversions = monthLeads.filter(l => l.stage === 'training-scheduled').length;

          trends.push({
            month: monthNames[date.getMonth()],
            leads: monthLeads.length,
            conversions
          });
        }

        return trends;
      })
    );
  }

  // Book a meeting for a lead
  async bookMeeting(leadId: string, meeting: Omit<Meeting, 'id' | 'createdAt' | 'status' | 'createdBy'>): Promise<string> {
    const userId = await this.authService.getCurrentUserId();
    
    // Build meeting data object, excluding undefined fields
    const meetingData: any = {
      date: meeting.date,
      time: meeting.time,
      mode: meeting.mode,
      status: 'scheduled',
      createdAt: Timestamp.now()
    };

    // Only add link if it exists (for online meetings)
    if (meeting.link) {
      meetingData.link = meeting.link;
    }

    // Only add location if it exists (for offline meetings)
    if (meeting.location) {
      meetingData.location = meeting.location;
    }

    // Only add createdBy if userId exists
    if (userId) {
      meetingData.createdBy = userId;
    }

    // Save meeting to leads/{leadId}/meetings subcollection
    const meetingsRef = collection(this.firestore, `${this.leadsCollection}/${leadId}/meetings`);
    const newMeetingRef = doc(meetingsRef);
    await setDoc(newMeetingRef, meetingData);

    // Update lead stage to 'meeting-booked' and add meeting reference
    // Also exclude undefined fields when updating lead
    const leadMeetingData: any = {
      date: meeting.date,
      time: meeting.time,
      mode: meeting.mode,
      status: 'scheduled',
      id: newMeetingRef.id,
      createdAt: Timestamp.now()
    };

    if (meeting.link) {
      leadMeetingData.link = meeting.link;
    }

    if (meeting.location) {
      leadMeetingData.location = meeting.location;
    }

    if (userId) {
      leadMeetingData.createdBy = userId;
    }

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
    
    await this.updateLead(leadId, {
      stage: 'meeting-booked',
      score: stageScores['meeting-booked'],
      meeting: leadMeetingData
    });

    return newMeetingRef.id;
  }

  // Complete a meeting (conduction form)
  async completeMeeting(leadId: string, meetingId: string, conductionData: {
    rating: number;
    feedback: string;
    paymentStatus: 'pending' | 'paid' | 'partial' | 'not-applicable';
    paymentAmount?: number;
  }): Promise<void> {
    const userId = await this.authService.getCurrentUserId();
    
    // Update meeting document
    const meetingRef = doc(this.firestore, `${this.leadsCollection}/${leadId}/meetings/${meetingId}`);
    await updateDoc(meetingRef, {
      status: 'completed',
      rating: conductionData.rating,
      feedback: conductionData.feedback,
      paymentStatus: conductionData.paymentStatus,
      paymentAmount: conductionData.paymentAmount || 0,
      completedAt: Timestamp.now(),
      completedBy: userId || undefined
    });

    // Update lead stage to 'meeting-conducted'
    const leadRef = doc(this.firestore, this.leadsCollection, leadId);
    const leadSnap = await getDoc(leadRef);
    const leadData = leadSnap.data() as any;
    
    const updatedMeeting = {
      ...(leadData?.['meeting'] || {}),
      ...conductionData,
      status: 'completed',
      completedAt: Timestamp.now()
    };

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
    
    await updateDoc(leadRef, {
      stage: 'meeting-conducted',
      score: stageScores['meeting-conducted'],
      meeting: updatedMeeting,
      updatedAt: Timestamp.now()
    });
  }

  // Get meetings for a lead
  getLeadMeetings(leadId: string): Observable<Meeting[]> {
    const meetingsRef = collection(this.firestore, `${this.leadsCollection}/${leadId}/meetings`);
    return from(getDocs(meetingsRef)).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any }))),
      map((meetings: any[]) => meetings.map(meeting => ({
        ...meeting,
        createdAt: meeting.createdAt?.toDate?.() || meeting.createdAt,
        completedAt: meeting.completedAt?.toDate?.() || meeting.completedAt
      })) as Meeting[])
    );
  }

  // Cancel a meeting
  async cancelMeeting(leadId: string, meetingId: string): Promise<void> {
    const meetingRef = doc(this.firestore, `${this.leadsCollection}/${leadId}/meetings/${meetingId}`);
    await updateDoc(meetingRef, {
      status: 'cancelled',
      updatedAt: Timestamp.now()
    });

    // If this was the current meeting, remove it from lead
    const leadRef = doc(this.firestore, this.leadsCollection, leadId);
    const leadSnap = await getDoc(leadRef);
    const leadData = leadSnap.data() as any;
    
    if (leadData?.['meeting']?.['id'] === meetingId) {
      await updateDoc(leadRef, {
        meeting: null,
        stage: leadData['stage'] === 'meeting-booked' ? 'qualified' : leadData['stage'],
        updatedAt: Timestamp.now()
      });
    }
  }

  // Schedule a follow-up for a lead
  async scheduleFollowUp(leadId: string, followUp: Omit<FollowUp, 'id' | 'createdAt' | 'createdBy'>): Promise<string> {
    const userId = await this.authService.getCurrentUserId();
    
    const followUpData: any = {
      date: followUp.date,
      time: followUp.time,
      notes: followUp.notes,
      createdAt: Timestamp.now()
    };

    if (userId) {
      followUpData.createdBy = userId;
    }

    // Save follow-up to leads/{leadId}/followUps subcollection
    const followUpsRef = collection(this.firestore, `${this.leadsCollection}/${leadId}/followUps`);
    const newFollowUpRef = doc(followUpsRef);
    await setDoc(newFollowUpRef, followUpData);

    // Update lead stage to 'follow-up' and add follow-up reference
    const leadFollowUpData: any = {
      date: followUp.date,
      time: followUp.time,
      notes: followUp.notes,
      id: newFollowUpRef.id,
      createdAt: Timestamp.now()
    };

    if (userId) {
      leadFollowUpData.createdBy = userId;
    }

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
    
    await this.updateLead(leadId, {
      stage: 'follow-up',
      score: stageScores['follow-up'],
      followUp: leadFollowUpData
    });

    return newFollowUpRef.id;
  }

  // Get follow-ups for a lead
  getLeadFollowUps(leadId: string): Observable<FollowUp[]> {
    const followUpsRef = collection(this.firestore, `${this.leadsCollection}/${leadId}/followUps`);
    return from(getDocs(followUpsRef)).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any }))),
      map((followUps: any[]) => followUps.map(followUp => ({
        ...followUp,
        createdAt: followUp.createdAt?.toDate?.() || followUp.createdAt
      })) as FollowUp[])
    );
  }

  // Mark DNP / Call Back activity
  async markDnpActivity(leadId: string, userId?: string): Promise<void> {
    const leadRef = doc(this.firestore, this.leadsCollection, leadId);
    const leadDoc = await getDoc(leadRef);
    const currentLead = leadDoc.data() as Lead;
    
    const activities: any[] = currentLead?.activities ? [...currentLead.activities] : [];
    activities.push({
      type: 'dnp-activity',
      timestamp: Timestamp.now(),
      by: userId || 'system',
      stage: currentLead?.stage || 'prospect' // Store the stage when DNP was marked
    });
    
    await updateDoc(leadRef, {
      activities,
      updatedAt: Timestamp.now()
    });
  }
}

