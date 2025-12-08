import { Injectable } from '@angular/core';
import { Firestore, collection, collectionData, doc, setDoc, deleteDoc, updateDoc, query, where, orderBy, getDocs, Timestamp } from '@angular/fire/firestore';
import { Observable, map, combineLatest } from 'rxjs';
import { AuthService } from './auth.service';

export interface Lead {
  id?: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  source?: string;
  stage: 'new' | 'contacted' | 'qualified' | 'consideration' | 'negotiation' | 'won';
  score?: number;
  storeId?: string;
  notes?: string;
  assignedTo?: string;
  createdAt?: Date | Timestamp;
  updatedAt?: Date | Timestamp;
}

@Injectable({
  providedIn: 'root'
})
export class CrmService {
  private leadsCollection = 'leads';

  constructor(
    private firestore: Firestore,
    private authService: AuthService
  ) {}

  // Get all leads (filtered by role)
  async getLeads(): Promise<Observable<Lead[]>> {
    const userId = await this.authService.getCurrentUserId();
    const userRole = await this.authService.getCurrentUserRole();
    const leadsRef = collection(this.firestore, this.leadsCollection);
    
    // If sales-associate, only show assigned leads
    if (userRole === 'sales-associate' && userId) {
      const q = query(leadsRef, where('assignedTo', '==', userId));
      return collectionData(q, { idField: 'id' }).pipe(
        map((leads: any[]) => leads.map(lead => ({
          ...lead,
          createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
          updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt
        })))
      );
    }
    
    // Admin and sales-manager see all leads
    return collectionData(leadsRef, { idField: 'id' }).pipe(
      map((leads: any[]) => leads.map(lead => ({
        ...lead,
        createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
        updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt
      })))
    );
  }

  // Get lead by ID
  getLeadById(id: string): Observable<Lead | null> {
    const leadRef = doc(this.firestore, this.leadsCollection, id);
    return collectionData(collection(this.firestore, this.leadsCollection), { idField: 'id' }).pipe(
      map((leads: any[]) => {
        const lead = leads.find(l => l.id === id);
        return lead ? {
          ...lead,
          createdAt: lead.createdAt?.toDate?.() || lead.createdAt,
          updatedAt: lead.updatedAt?.toDate?.() || lead.updatedAt
        } : null;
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
  async updateLead(id: string, updates: Partial<Lead>): Promise<void> {
    const leadRef = doc(this.firestore, this.leadsCollection, id);
    await updateDoc(leadRef, {
      ...updates,
      updatedAt: Timestamp.now()
    });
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
  async bulkAssignLeads(ids: string[], assignedTo: string): Promise<void> {
    const updatePromises = ids.map(id => 
      updateDoc(doc(this.firestore, this.leadsCollection, id), {
        assignedTo,
        updatedAt: Timestamp.now()
      })
    );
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
        const scores = leads.filter(l => l.score).map(l => l.score!);
        const avgScore = scores.length > 0 
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0;
        const active = leads.filter(l => {
          const updated = l.updatedAt instanceof Date ? l.updatedAt : (l.updatedAt as any)?.toDate?.() || new Date();
          return updated >= dayAgo;
        }).length;
        const newThisWeek = leads.filter(l => {
          const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
          return created >= weekAgo;
        }).length;

        const stageCounts: Record<Lead['stage'], number> = {
          new: 0,
          contacted: 0,
          qualified: 0,
          consideration: 0,
          negotiation: 0,
          won: 0
        };

        leads.forEach(lead => {
          stageCounts[lead.stage]++;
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
        const months = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan'];
        const trends: { month: string; leads: number; conversions: number }[] = [];

        months.forEach(month => {
          const monthIndex = months.indexOf(month);
          const currentYear = new Date().getFullYear();
          const monthDate = new Date(currentYear, monthIndex + 7, 1); // Aug = month 7 (0-indexed)
          const nextMonth = new Date(monthDate);
          nextMonth.setMonth(nextMonth.getMonth() + 1);

          const monthLeads = leads.filter(l => {
            const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
            return created >= monthDate && created < nextMonth;
          });

          const conversions = monthLeads.filter(l => l.stage === 'won').length;

          trends.push({
            month,
            leads: monthLeads.length,
            conversions
          });
        });

        return trends;
      })
    );
  }
}

