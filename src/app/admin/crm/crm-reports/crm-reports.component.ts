import { Component, OnInit, signal, computed, ViewEncapsulation } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmService, Lead } from '../../../services/crm.service';
import { AuthService } from '../../../services/auth.service';
import { UserService } from '../../../services/user.service';
import { ToastService } from '../../../services/toast.service';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartOptions } from 'chart.js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { environment } from '../../../../environments/environment';

export type CrmReportPlan = {
  timeRange: { preset?: 'last_7d' | 'last_30d' | 'last_90d' | 'this_month' | 'last_month', start?: string, end?: string };
  reportType: 'leads-by-source' | 'leads-by-stage' | 'conversion-funnel' | 'user-performance' | 'comparison' | 'lead-velocity' | 'individual-performance' | 'source-conversion' | 'lead-score-analysis' | 'lead-geography' | 'lead-aging' | 'source-quality' | 'activity-heatmap';
  filters?: { source?: string[]; stage?: string[]; assignedTo?: string[]; };
  compareUsers?: string[]; // IDs of users to compare
  selectedUser?: string; // For individual-performance
};

@Component({
  selector: 'app-crm-reports',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, BaseChartDirective],
  templateUrl: './crm-reports.component.html',
  styleUrls: ['./crm-reports.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class CrmReportsComponent implements OnInit {
  loading = signal(true);
  leads = signal<Lead[]>([]);
  users = signal<any[]>([]);
  
  // Filters
  reportType = signal<CrmReportPlan['reportType']>('leads-by-stage');
  timePreset = signal<string>('last_30d');
  startDate = signal<string>(this.formatDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)));
  endDate = signal<string>(this.formatDate(new Date()));
  
  // Single User Performance state
  selectedUserId = signal<string>('');
  userMetrics = signal<any>(null);
  
  // Comparison state
  user1Id = signal<string>('');
  user2Id = signal<string>('');
  
  // Dashboard highlights
  sourcePerformance = signal<any[]>([]);
  teamLeaderboard = signal<any[]>([]);
  agingSummary = signal<any>(null);
  highValueLeads = signal<Lead[]>([]);
  
  // Table search
  tableSearchText = '';
  
  // Daily Activity Detail Modal
  showDailyDetailModal = signal(false);
  selectedDailyDetail = signal<{
    date: string;
    assigned: Lead[];
    stageChanges: Array<{
      lead: Lead;
      from: string;
      to: string;
      timestamp: Date;
      by?: string;
    }>;
  } | null>(null);

  // Daily Hourly Activity Report (independent of filters, 24h breakdown for selected date)
  hourlyReportDate = signal<string>(formatDate(new Date(), 'yyyy-MM-dd', 'en-US'));
  hourlyReportActivities = computed(() => this.buildHourlyActivities());

  // Converts All Lead Name popup (all stage changes in period, clickable from Lead Convert Rate card)
  showStageChangesAllModal = signal(false);
  stageChangesAllList = signal<Array<{
    lead: Lead;
    from: string;
    to: string;
    timestamp: Date;
    by?: string;
  }>>([]);
  
  // AI Search state
  aiSearchQuery = signal<string>('');
  aiLoading = signal(false);
  aiNarrative = signal<string>('');
  private genAI?: GoogleGenerativeAI;

  // Expose Math to template
  Math = Math;

  topSource = signal<string>('');
  topAgent = signal<string>('');
  
  // Helper function to check if a lead is converted (includes multiple stages)
  isConverted(lead: Lead): boolean {
    const convertedStages: Lead['stage'][] = [
      'meeting-conducted',
      'interested-to-buy',
      'on-negotiation',
      'training-scheduled'
    ];
    return convertedStages.includes(lead.stage);
  }

  conversionRate = computed(() => {
    const leads = this.leads();
    if (leads.length === 0) return '0.0';
    const convertedLeads = leads.filter(l => this.isConverted(l)).length;
    return ((convertedLeads / leads.length) * 100).toFixed(1);
  });
  
  // Chart Data
  mainChartData: ChartData<any> = {
    labels: [],
    datasets: []
  };
  
  mainChartOptions: ChartOptions<any> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: true, position: 'bottom' }
    },
    onClick: (event: any, elements: any[]) => {
      if (elements && elements.length > 0) {
        const element = elements[0];
        const index = element.index;
        
        // Only enable clicking for stage-related reports
        const clickableReportTypes = ['conversion-funnel', 'leads-by-stage', 'lead-aging'];
        if (clickableReportTypes.includes(this.reportType())) {
          // Get the stage/label from chart data
          if (this.mainChartData && this.mainChartData.labels) {
            const clickedLabel = this.mainChartData.labels[index];
            if (clickedLabel !== undefined && clickedLabel !== null) {
              this.navigateToLeadsByStage(String(clickedLabel));
            }
          }
        }
      }
    },
    onHover: (event: any, elements: any[]) => {
      // Change cursor to pointer for clickable reports
      const clickableReportTypes = ['conversion-funnel', 'leads-by-stage', 'lead-aging'];
      if (clickableReportTypes.includes(this.reportType())) {
        const target = event.native?.target as HTMLElement;
        if (target) {
          target.style.cursor = elements.length > 0 ? 'pointer' : 'default';
        }
      }
    }
  };

  constructor(
    private crmService: CrmService,
    private userService: UserService,
    private authService: AuthService,
    private toastService: ToastService,
    private router: Router
  ) {
    if (environment.gemini) {
      this.genAI = new GoogleGenerativeAI(environment.gemini);
    }
  }

  async ngOnInit(): Promise<void> {
    await this.loadUsers();
    await this.loadLeads();
  }

  async loadUsers() {
    this.userService.getUsers().subscribe((users: any[]) => {
      this.users.set(users);
      if (users.length >= 2) {
        this.user1Id.set(users[0].id);
        this.user2Id.set(users[1].id);
      }
    });
  }

  async loadLeads() {
    this.loading.set(true);
    const leads$ = await this.crmService.getLeads();
    leads$.subscribe((leads: Lead[]) => {
      this.leads.set(leads);
      this.updateReport();
      this.loading.set(false);
    });
  }

  updateReport() {
    const type = this.reportType();
    let leads = this.filterLeadsByDate(this.leads());
    
    // For comparison, use all leads assigned to users (not just created in date range)
    // This gives a fair comparison of all leads currently assigned to these users
    if (type === 'comparison') {
      const uid1 = this.user1Id();
      const uid2 = this.user2Id();
      if (uid1 && uid2) {
        // Get all leads (not date filtered) assigned to these users
        const allLeads = this.leads();
        leads = allLeads.filter(l => l.assignedTo === uid1 || l.assignedTo === uid2);
        // Then filter by date range for fair comparison
        leads = this.filterLeadsByDate(leads);
      }
    }
    
    this.calculateTopAgent(leads);
    this.calculateDashboardHighlights(leads);
    
    switch (type) {
      case 'leads-by-stage':
        this.generateLeadsByStageReport(leads);
        break;
      case 'leads-by-source':
        this.generateLeadsBySourceReport(leads);
        break;
      case 'conversion-funnel':
        this.generateConversionFunnelReport(leads);
        break;
      case 'user-performance':
        this.generateUserPerformanceReport(leads);
        break;
      case 'comparison':
        this.generateComparisonReport(leads);
        break;
      case 'lead-velocity':
        this.generateLeadVelocityReport(leads);
        break;
      case 'individual-performance':
        this.generateIndividualPerformanceReport(leads);
        break;
      case 'source-conversion':
        this.generateSourceConversionReport(leads);
        break;
      case 'lead-score-analysis':
        this.generateLeadScoreAnalysisReport(leads);
        break;
      case 'lead-geography':
        this.generateLeadGeographyReport(leads);
        break;
      case 'lead-aging':
        this.generateLeadAgingReport(leads);
        break;
      case 'source-quality':
        this.generateSourceQualityReport(leads);
        break;
      case 'activity-heatmap':
        this.generateActivityHeatmapReport(leads);
        break;
    }
  }

  private generateLeadGeographyReport(leads: Lead[]) {
    const cities: Record<string, number> = {};
    leads.forEach(l => {
      const city = l.city || 'Unknown';
      cities[city] = (cities[city] || 0) + 1;
    });

    const sortedCities = Object.entries(cities).sort((a, b) => b[1] - a[1]).slice(0, 10);

    this.mainChartData = {
      labels: sortedCities.map(c => c[0]),
      datasets: [{
        data: sortedCities.map(c => c[1]),
        backgroundColor: '#6366f1',
        label: 'Leads by City'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'y';
  }

  private generateLeadAgingReport(leads: Lead[]) {
    const now = new Date();
    const aging = {
      'New (0-3 days)': 0,
      'Active (4-7 days)': 0,
      'Stale (8-30 days)': 0,
      'Old (30+ days)': 0
    };

    leads.forEach(l => {
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      const diffDays = Math.floor((now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays <= 3) aging['New (0-3 days)']++;
      else if (diffDays <= 7) aging['Active (4-7 days)']++;
      else if (diffDays <= 30) aging['Stale (8-30 days)']++;
      else aging['Old (30+ days)']++;
    });

    this.mainChartData = {
      labels: Object.keys(aging),
      datasets: [{
        data: Object.values(aging),
        backgroundColor: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444'],
        label: 'Lead Age Distribution'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateSourceQualityReport(leads: Lead[]) {
    const sourceScores: Record<string, { total: number, count: number }> = {};
    leads.forEach(l => {
      const source = l.source || 'Unknown';
      if (!sourceScores[source]) sourceScores[source] = { total: 0, count: 0 };
      sourceScores[source].total += this.getLeadScore(l);
      sourceScores[source].count++;
    });

    const labels = Object.keys(sourceScores);
    const avgScores = labels.map(s => (sourceScores[s].total / sourceScores[s].count).toFixed(1));

    this.mainChartData = {
      labels: labels,
      datasets: [{
        data: avgScores,
        label: 'Average Lead Score',
        backgroundColor: '#8b5cf6',
        borderRadius: 6
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateActivityHeatmapReport(leads: Lead[]) {
    // Group by day of week
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const activity: Record<string, number> = {};
    days.forEach(d => activity[d] = 0);

    leads.forEach(l => {
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      activity[days[created.getDay()]]++;
    });

    this.mainChartData = {
      labels: days,
      datasets: [{
        data: days.map(d => activity[d]),
        label: 'Lead Entry Activity',
        backgroundColor: 'rgba(99, 102, 241, 0.2)',
        borderColor: '#6366f1',
        pointBackgroundColor: '#6366f1',
        fill: true
      }]
    };
    // Use Radar chart for heatmap effect if possible, but keeping bar for consistency for now
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateSourceConversionReport(leads: Lead[]) {
    const sourceStats: Record<string, { total: number, won: number }> = {};
    leads.forEach(l => {
      const source = l.source || 'Unknown';
      if (!sourceStats[source]) sourceStats[source] = { total: 0, won: 0 };
      sourceStats[source].total++;
      if (this.isConverted(l)) sourceStats[source].won++;
    });

    const labels = Object.keys(sourceStats);
    const rates = labels.map(s => {
      const stat = sourceStats[s];
      return ((stat.won / stat.total) * 100).toFixed(1);
    });

    this.mainChartData = {
      labels: labels,
      datasets: [{
        data: rates,
        label: 'Conversion Rate (%)',
        backgroundColor: '#10b981',
        borderRadius: 6
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateLeadScoreAnalysisReport(leads: Lead[]) {
    const ranges = {
      'Hot (80-100)': leads.filter(l => this.getLeadScore(l) >= 80).length,
      'Warm (50-79)': leads.filter(l => this.getLeadScore(l) >= 50 && this.getLeadScore(l) < 80).length,
      'Cold (0-49)': leads.filter(l => this.getLeadScore(l) < 50).length
    };

    this.mainChartData = {
      labels: Object.keys(ranges),
      datasets: [{
        data: Object.values(ranges),
        backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6'],
        label: 'Lead Temperature'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateIndividualPerformanceReport(leads: Lead[]) {
    const uid = this.selectedUserId();
    if (!uid) {
      this.userMetrics.set(null);
      return;
    }

    // Filter leads by selected user AND date range (leads parameter is already date-filtered)
    const userLeadsInDateRange = leads.filter(l => l.assignedTo === uid);
    
    // Get ALL user's leads (regardless of date range) for activity tracking
    // This ensures we capture stage changes made recently on old leads
    const allUserLeads = this.leads().filter(l => l.assignedTo === uid);
    
    console.log('🎯 USER LEADS IN DATE RANGE:', userLeadsInDateRange.length);
    console.log('🎯 ALL USER LEADS (including old):', allUserLeads.length);
    console.log('🎯 Selected User:', uid);
    
    // Date range for tracking activities
    const startDate = new Date(this.startDate());
    const endDate = new Date(this.endDate());
    endDate.setHours(23, 59, 59, 999);
    
    console.log('📅 Filtering activities between:', startDate.toISOString(), 'and', endDate.toISOString());
    
    // Define all possible lead stages
    const allStages: Lead['stage'][] = [
      'prospect',
      'dnp-callback',
      'qualified',
      'disqualified',
      'follow-up',
      'not-interested',
      'may-buy-later',
      'meeting-booked',
      'meeting-conducted',
      'interested-to-buy',
      'on-negotiation',
      'training-scheduled'
    ];
    
    // Initialize all stages with 0 (so all stages show in graph even if count is 0)
    const stages: Record<string, number> = {};
    allStages.forEach(stage => {
      stages[stage] = 0;
    });
    
    // Unique leads per stage IN THIS PERIOD (kitni unique leads kis stage par pahunchi)
    const uniqueLeadsPerStage: Record<string, Set<string>> = {};
    allStages.forEach(stage => {
      uniqueLeadsPerStage[stage] = new Set();
    });
    
    const sources: Record<string, number> = {};
    const dailyData: Record<string, { assigned: number, stageChanges: number }> = {};
    
    // Normalize stage key (activity may use different format)
    const normalizeStage = (s: string): string => {
      if (!s) return '';
      const map: Record<string, string> = {
        'interested to buy': 'interested-to-buy', 'interested-to-buy': 'interested-to-buy',
        'on negotiation': 'on-negotiation', 'on-negotiation': 'on-negotiation',
        'training scheduled': 'training-scheduled', 'training-scheduled': 'training-scheduled',
        'meeting booked': 'meeting-booked', 'meeting-booked': 'meeting-booked',
        'meeting conducted': 'meeting-conducted', 'meeting-conducted': 'meeting-conducted',
        'may buy later': 'may-buy-later', 'may-buy-later': 'may-buy-later',
        'not interested': 'not-interested', 'not-interested': 'not-interested',
        'dnp callback': 'dnp-callback', 'dnp-callback': 'dnp-callback',
        'follow up': 'follow-up', 'follow-up': 'follow-up'
      };
      const key = String(s).toLowerCase().trim();
      return map[key] || key;
    };

    // Track daily activities (assignments and stage changes)
    console.log('📊 REPORT DEBUG - Processing', allUserLeads.length, 'leads for user:', uid);
    console.log('📊 Date Range:', startDate, 'to', endDate);
    
    allUserLeads.forEach(l => {
      const createdDate = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      const leadCreatedDateStr = formatDate(createdDate, 'yyyy-MM-dd', 'en-US');
      const isNewlyAssigned = createdDate >= startDate && createdDate <= endDate;
      
      console.log('🔍 Processing Lead:', l.name);
      console.log('  Created:', leadCreatedDateStr, isNewlyAssigned ? '✅ IN RANGE' : '❌ OLD LEAD');
      
      // Count NEWLY assigned leads (only those assigned in date range)
      if (isNewlyAssigned) {
        const dateKey = leadCreatedDateStr;
        if (!dailyData[dateKey]) dailyData[dateKey] = { assigned: 0, stageChanges: 0 };
        dailyData[dateKey].assigned++;
        console.log('  ✅ Counted as ASSIGNED on', dateKey);
      }

      // Count ALL stage changes that happened in date range (regardless of when lead was created)
      console.log('  Activities array:', l.activities?.length || 0, 'activities');
      if (l.activities && Array.isArray(l.activities)) {
        let stageChangesForThisLead = 0;
        l.activities.forEach((activity: any) => {
          if (activity.type === 'stage-change' && activity.timestamp) {
            const activityDate = activity.timestamp instanceof Date ? activity.timestamp : activity.timestamp?.toDate?.() || new Date();
            const activityDateStr = formatDate(activityDate, 'yyyy-MM-dd', 'en-US');
            const inRange = activityDate >= startDate && activityDate <= endDate;
            
            console.log('    Stage change:', activity.from, '→', activity.to, 'on', activityDateStr, inRange ? '✅ COUNTED' : '❌ IGNORED');
            
            if (inRange) {
              const dateKey = activityDateStr;
              if (!dailyData[dateKey]) dailyData[dateKey] = { assigned: 0, stageChanges: 0 };
              dailyData[dateKey].stageChanges++;
              stageChangesForThisLead++;
              // Unique leads per stage: is period me kitni unique leads kis stage par pahunchi
              const toStage = activity.to || activity.toStage || activity.newStage || '';
              const normalizedTo = normalizeStage(toStage);
              if (normalizedTo && uniqueLeadsPerStage[normalizedTo] !== undefined && l.id) {
                uniqueLeadsPerStage[normalizedTo].add(l.id);
              }
            }
          }
        });
        console.log('  📊 Total stage changes for this lead in period:', stageChangesForThisLead);
      } else {
        // For old leads without activities, count if updatedAt is in range as fallback
        const updatedDate = l.updatedAt instanceof Date ? l.updatedAt : (l.updatedAt as any)?.toDate?.() || null;
        if (updatedDate && updatedDate >= startDate && updatedDate <= endDate) {
          const dateKey = formatDate(updatedDate, 'yyyy-MM-dd', 'en-US');
          if (!dailyData[dateKey]) dailyData[dateKey] = { assigned: 0, stageChanges: 0 };
          dailyData[dateKey].stageChanges++;
          // Fallback: count lead as having reached current stage in period
          if (l.stage && uniqueLeadsPerStage[l.stage] !== undefined && l.id) {
            uniqueLeadsPerStage[l.stage].add(l.id);
          }
          console.log('  ⚡ FALLBACK: Lead updated on', dateKey, '- counting as 1 stage change');
        } else {
          console.log('  ⚠️ NO ACTIVITIES - Old lead, no recent updates');
        }
      }
    });
    
    console.log('📊 Final Daily Data:', dailyData);

    // Use date-filtered leads for conversion rate and metrics
    const convertedCount = userLeadsInDateRange.filter(l => this.isConverted(l)).length;
    const conversionRate = userLeadsInDateRange.length > 0 ? ((convertedCount / userLeadsInDateRange.length) * 100).toFixed(1) : '0.0';
    const totalScore = userLeadsInDateRange.reduce((acc, curr) => acc + this.getLeadScore(curr), 0);
    const avgScore = userLeadsInDateRange.length > 0 ? Math.round(totalScore / userLeadsInDateRange.length) : 0;

    // Calculate total stage changes in period
    const totalStageChanges = Object.values(dailyData).reduce((sum, day) => sum + day.stageChanges, 0);
    const totalAssigned = Object.values(dailyData).reduce((sum, day) => sum + day.assigned, 0);

    // Meeting Stats (from date-filtered leads)
    const meetingStats = {
      booked: userLeadsInDateRange.filter(l => l.stage === 'meeting-booked').length,
      conducted: userLeadsInDateRange.filter(l => l.stage === 'meeting-conducted').length,
      won: convertedCount
    };

    console.log('📊 FINAL METRICS:');
    console.log('  Total Leads (in date range):', userLeadsInDateRange.length);
    console.log('  Assigned in period:', totalAssigned);
    console.log('  Stage changes in period:', totalStageChanges);
    console.log('  Daily breakdown:', dailyData);
    console.log('  Stages distribution:', stages);

    this.userMetrics.set({
      totalLeads: userLeadsInDateRange.length,
      totalAssigned: totalAssigned,
      totalStageChanges: totalStageChanges,
      wonLeads: convertedCount,
      conversionRate,
      avgScore,
      topSource: Object.entries(sources).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A',
      meetingStats,
      dailyActivity: dailyData
    });

    // Default chart: Is period me kitni unique leads kis stage par pahunchi
    const stageLabels = allStages.map(s => this.capitalize(s));
    const stageData = allStages.map(s => uniqueLeadsPerStage[s]?.size ?? 0);
    
    this.mainChartData = {
      labels: stageLabels,
      datasets: [{
        data: stageData,
        backgroundColor: [
          '#10b981', // prospect - green
          '#ef4444', // dnp-callback - red
          '#3b82f6', // qualified - blue
          '#6b7280', // disqualified - gray
          '#fbbf24', // follow-up - amber
          '#f87171', // not-interested - light red
          '#fb923c', // may-buy-later - orange
          '#8b5cf6', // meeting-booked - purple
          '#06b6d4', // meeting-conducted - cyan
          '#10b981', // interested-to-buy - green
          '#ec4899', // on-negotiation - pink
          '#14b8a6'  // training-scheduled - teal
        ],
        label: 'Unique leads reaching each stage (in period)'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'y';
  }

  private calculateTopAgent(leads: Lead[]) {
    const agentWins: Record<string, number> = {};
    leads.filter(l => this.isConverted(l) && l.assignedTo).forEach(l => {
      agentWins[l.assignedTo!] = (agentWins[l.assignedTo!] || 0) + 1;
    });

    const sortedAgents = Object.entries(agentWins).sort((a, b) => b[1] - a[1]);
    if (sortedAgents.length > 0) {
      this.topAgent.set(this.getUserName(sortedAgents[0][0]));
    } else {
      this.topAgent.set('N/A');
    }
  }

  private calculateDashboardHighlights(leads: Lead[]) {
    // 1. Source Performance
    const sourceStats: Record<string, { total: number, won: number }> = {};
    leads.forEach(l => {
      const s = l.source || 'Other';
      if (!sourceStats[s]) sourceStats[s] = { total: 0, won: 0 };
      sourceStats[s].total++;
      if (this.isConverted(l)) sourceStats[s].won++;
    });
    this.sourcePerformance.set(Object.entries(sourceStats).map(([name, stats]) => ({
      name,
      total: stats.total,
      rate: stats.total > 0 ? Math.round((stats.won / stats.total) * 100) : 0
    })).sort((a, b) => b.rate - a.rate).slice(0, 4));

    // 2. Team Leaderboard
    const agentStats: Record<string, { won: number, total: number }> = {};
    leads.forEach(l => {
      if (l.assignedTo) {
        if (!agentStats[l.assignedTo]) agentStats[l.assignedTo] = { won: 0, total: 0 };
        agentStats[l.assignedTo].total++;
        if (this.isConverted(l)) agentStats[l.assignedTo].won++;
      }
    });
    this.teamLeaderboard.set(Object.entries(agentStats).map(([id, stats]) => ({
      id,
      name: this.getUserName(id),
      won: stats.won,
      total: stats.total
    })).sort((a, b) => b.won - a.won).slice(0, 5));

    // 3. Aging Summary
    const now = new Date();
    const aging = { new: 0, active: 0, stale: 0 };
    leads.forEach(l => {
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      const diff = Math.floor((now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
      if (diff <= 3) aging.new++;
      else if (diff <= 10) aging.active++;
      else aging.stale++;
    });
    this.agingSummary.set(aging);

    // 4. High Value Leads (sort by actual score using helper function)
    this.highValueLeads.set([...leads].sort((a, b) => this.getLeadScore(b) - this.getLeadScore(a)).slice(0, 3));
  }

  private filterLeadsByDate(leads: Lead[]): Lead[] {
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    
    return leads.filter(l => {
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      return created >= start && created <= end;
    });
  }

  private generateLeadsByStageReport(leads: Lead[]) {
    const stages: Record<string, number> = {};
    leads.forEach(l => {
      stages[l.stage] = (stages[l.stage] || 0) + 1;
    });

    this.mainChartData = {
      labels: Object.keys(stages).map(s => this.capitalize(s)),
      datasets: [{
        data: Object.values(stages),
        backgroundColor: ['#10b981', '#8b5cf6', '#f97316', '#ec4899', '#fbcfe8', '#3b82f6', '#ef4444', '#6366f1'],
        label: 'Leads count'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'y';
  }

  private generateLeadsBySourceReport(leads: Lead[]) {
    const sources: Record<string, number> = {};
    leads.forEach(l => {
      const source = l.source || 'Unknown';
      sources[source] = (sources[source] || 0) + 1;
    });

    const sortedSources = Object.entries(sources).sort((a, b) => b[1] - a[1]);
    this.topSource.set(sortedSources.length > 0 ? sortedSources[0][0] : 'None');

    this.mainChartData = {
      labels: Object.keys(sources),
      datasets: [{
        data: Object.values(sources),
        backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'],
        label: 'Leads by Source'
      }]
    };
    // For pie/doughnut we don't need indexAxis
    delete (this.mainChartOptions as any).indexAxis;
  }

  private generateConversionFunnelReport(leads: Lead[]) {
    const stages = ['new', 'contacted', 'qualified', 'consideration', 'negotiation', 'won'];
    const counts = stages.map(s => leads.filter(l => l.stage === s).length);

    this.mainChartData = {
      labels: stages.map(s => this.capitalize(s)),
      datasets: [{
        data: counts,
        backgroundColor: '#8b5cf6',
        label: 'Lead Funnel',
        borderRadius: 8
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'y';
  }

  private generateUserPerformanceReport(leads: Lead[]) {
    const userStats: Record<string, { total: number, won: number }> = {};
    
    console.log('📊 Team Productivity Report Debug:');
    console.log('  Total leads in date range:', leads.length);
    
    leads.forEach(l => {
      // Check if lead has assignedTo (handle both string and undefined)
      const assignedTo = l.assignedTo;
      if (assignedTo) {
        const userId = String(assignedTo);
        if (!userStats[userId]) {
          userStats[userId] = { total: 0, won: 0 };
        }
        userStats[userId].total++;
        if (this.isConverted(l)) {
          userStats[userId].won++;
        }
      }
    });

    console.log('  Users with leads:', Object.keys(userStats).length);
    console.log('  User stats:', userStats);

    const labels = Object.keys(userStats).map(uid => this.getUserName(uid));
    const totals = Object.values(userStats).map(s => s.total);
    const won = Object.values(userStats).map(s => s.won);

    console.log('  Labels:', labels);
    console.log('  Totals:', totals);
    console.log('  Won:', won);

    // Handle empty data case
    if (labels.length === 0) {
      this.mainChartData = {
        labels: ['No Data'],
        datasets: [
          { data: [0], label: 'Assigned Leads', backgroundColor: '#6366f1' },
          { data: [0], label: 'Converted Leads', backgroundColor: '#10b981' }
        ]
      };
    } else {
      this.mainChartData = {
        labels: labels,
        datasets: [
          { 
            data: totals, 
            label: 'Assigned Leads', 
            backgroundColor: '#6366f1',
            borderColor: '#6366f1',
            borderWidth: 2
          },
          { 
            data: won, 
            label: 'Converted Leads', 
            backgroundColor: '#10b981',
            borderColor: '#10b981',
            borderWidth: 2
          }
        ]
      };
    }
    
    // Use horizontal bar chart for team productivity
    (this.mainChartOptions as any).indexAxis = 'x';
    (this.mainChartOptions as any).scales = {
      x: {
        beginAtZero: true,
        ticks: {
          stepSize: 1,
          precision: 0
        }
      },
      y: {
        beginAtZero: true
      }
    };
    (this.mainChartOptions as any).plugins = {
      ...(this.mainChartOptions as any).plugins,
      legend: {
        display: true,
        position: 'bottom'
      },
      tooltip: {
        enabled: true
      }
    };
  }

  private generateComparisonReport(leads: Lead[]) {
    const uid1 = this.user1Id();
    const uid2 = this.user2Id();
    
    if (!uid1 || !uid2) {
      // Clear chart if users not selected
      this.mainChartData = {
        labels: [],
        datasets: []
      };
      return;
    }

    // Filter leads assigned to either user (already date-filtered)
    const comparisonLeads = leads.filter(l => l.assignedTo === uid1 || l.assignedTo === uid2);
    
    console.log('🔍 Comparison Report Debug:');
    console.log('  User1 ID:', uid1, 'Name:', this.getUserName(uid1));
    console.log('  User2 ID:', uid2, 'Name:', this.getUserName(uid2));
    console.log('  Total leads in date range:', leads.length);
    console.log('  Leads assigned to users:', comparisonLeads.length);
    console.log('  User1 leads:', comparisonLeads.filter(l => l.assignedTo === uid1).length);
    console.log('  User2 leads:', comparisonLeads.filter(l => l.assignedTo === uid2).length);

    const stats1 = this.getStatsForUser(comparisonLeads, uid1);
    const stats2 = this.getStatsForUser(comparisonLeads, uid2);

    console.log('  User1 Stats:', stats1);
    console.log('  User2 Stats:', stats2);

    this.mainChartData = {
      labels: ['Total Leads', 'Qualified', 'Meetings Conducted', 'Won'],
      datasets: [
        { 
          data: [stats1.total, stats1.qualified, stats1.conducted, stats1.won], 
          label: this.getUserName(uid1), 
          backgroundColor: '#3b82f6',
          borderColor: '#3b82f6',
          borderWidth: 2
        },
        { 
          data: [stats2.total, stats2.qualified, stats2.conducted, stats2.won], 
          label: this.getUserName(uid2), 
          backgroundColor: '#ec4899',
          borderColor: '#ec4899',
          borderWidth: 2
        }
      ]
    };
    // Use vertical bar chart (default) for comparison
    (this.mainChartOptions as any).indexAxis = undefined;
    (this.mainChartOptions as any).scales = {
      y: {
        beginAtZero: true,
        ticks: {
          stepSize: 1,
          precision: 0
        }
      },
      x: {
        beginAtZero: true
      }
    };
    (this.mainChartOptions as any).plugins = {
      ...(this.mainChartOptions as any).plugins,
      legend: {
        display: true,
        position: 'bottom'
      },
      tooltip: {
        enabled: true
      }
    };
  }

  private getStatsForUser(leads: Lead[], uid: string) {
    const userLeads = leads.filter(l => {
      // Check if assignedTo matches (handle both string and undefined)
      return l.assignedTo === uid || l.assignedTo === String(uid);
    });
    
    console.log(`  📊 Stats for user ${uid}: ${userLeads.length} leads`);
    
    return {
      total: userLeads.length,
      qualified: userLeads.filter(l => l.stage === 'qualified').length,
      conducted: userLeads.filter(l => l.stage === 'meeting-conducted' || l.stage === 'training-scheduled').length,
      won: userLeads.filter(l => this.isConverted(l)).length
    };
  }

  private generateLeadVelocityReport(leads: Lead[]) {
    // Group by date
    const daily: Record<string, number> = {};
    leads.forEach(l => {
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      const dateKey = this.formatDate(created);
      daily[dateKey] = (daily[dateKey] || 0) + 1;
    });

    const sortedDates = Object.keys(daily).sort();
    
    this.mainChartData = {
      labels: sortedDates,
      datasets: [{
        data: sortedDates.map(d => daily[d]),
        label: 'New Leads Daily',
        borderColor: '#8b5cf6',
        fill: false,
        tension: 0.4
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  async runAiSearch() {
    if (!this.genAI) {
      this.toastService.show('AI support is not configured', 'error');
      return;
    }

    const query = this.aiSearchQuery().trim();
    if (!query) return;

    this.aiLoading.set(true);
    this.aiNarrative.set('');
    try {
      const model = this.genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
      
      // Gather context data for AI analysis
      const leads = this.leads();
      const agentStats: any = {};
      leads.forEach(l => {
        if (l.assignedTo) {
          const name = this.getUserName(l.assignedTo);
          if (!agentStats[name]) agentStats[name] = { total: 0, won: 0, score: 0 };
          agentStats[name].total++;
          if (this.isConverted(l)) agentStats[name].won++;
          agentStats[name].score += this.getLeadScore(l);
        }
      });

      // Calculate averages for each agent
      Object.keys(agentStats).forEach(name => {
        const s = agentStats[name];
        s.convRate = ((s.won / s.total) * 100).toFixed(1) + '%';
        s.avgScore = Math.round(s.score / s.total);
      });

      const stats = {
        totalLeadsInSystem: leads.length,
        overallTeamConversion: this.conversionRate(),
        topSourceAcrossTeam: this.topSource(),
        agentBreakdown: agentStats,
        timePeriod: `${this.startDate()} to ${this.endDate()}`
      };

      const systemPrompt = `
        You are a CRM Analytics Assistant. Convert the user's natural language request into a CRM Report Plan JSON AND provide a data-driven narrative analysis.
        
        Current CRM Data Context:
        ${JSON.stringify(stats)}

        Valid report types: 'leads-by-source', 'leads-by-stage', 'conversion-funnel', 'user-performance', 'comparison', 'lead-velocity', 'individual-performance'
        Valid time presets: 'last_7d', 'last_30d', 'last_90d', 'this_month', 'last_month'
        
        Output MUST be in this exact JSON format:
        {
          "plan": {
            "reportType": string,
            "timeRange": { "preset": string },
            "compareUsers": string[],
            "selectedUser": string
          },
          "narrative": "A detailed but concise data-driven analysis. 
          1. If the user asks about a specific person, find their data in 'agentBreakdown' and mention their specific numbers (Wins, Conversion Rate, Avg Score).
          2. Compare them to the team average if relevant.
          3. If the user asks a general question, use 'totalLeadsInSystem' and 'overallTeamConversion'.
          4. Give a 'Pro-tip' or actionable advice at the end.
          Keep it to 2 short, powerful paragraphs. Be professional."
        }
        
        Return ONLY the JSON.
      `;

      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nUser: ${query}` }] }],
        generationConfig: { responseMimeType: 'application/json' }
      });
      
      let text = result.response.text().trim();
      text = text.replace(/```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const response = JSON.parse(text);
      const plan = response.plan as CrmReportPlan;
      
      this.aiNarrative.set(response.narrative || '');

      if (plan.reportType) this.reportType.set(plan.reportType);
      if (plan.timeRange?.preset) {
        this.timePreset.set(plan.timeRange.preset);
        this.applyTimePreset(plan.timeRange.preset);
      }
      
      if (plan.reportType === 'comparison' && plan.compareUsers?.length) {
        // Try to find users by name
        const u1 = this.findUserByName(plan.compareUsers[0]);
        const u2 = this.findUserByName(plan.compareUsers[1]);
        if (u1) this.user1Id.set(u1.id);
        if (u2) this.user2Id.set(u2.id);
      }

      if (plan.reportType === 'individual-performance' && (plan as any).selectedUser) {
        const u = this.findUserByName((plan as any).selectedUser);
        if (u) this.selectedUserId.set(u.id);
      }

      this.updateReport();
      this.toastService.show(`Generated ${this.capitalize(plan.reportType).replace(/-/g, ' ')} report`, 'success');

    } catch (error) {
      console.error('AI Search Error:', error);
      this.toastService.show('Failed to process AI search', 'error');
    } finally {
      this.aiLoading.set(false);
    }
  }

  private findUserByName(name: string) {
    if (!name) return null;
    return this.users().find(u => 
      u.name?.toLowerCase().includes(name.toLowerCase()) || 
      u.email?.toLowerCase().includes(name.toLowerCase())
    );
  }

  applyTimePreset(preset: string) {
    const now = new Date();
    let start = new Date();
    
    switch (preset) {
      case 'last_7d':
        start.setDate(now.getDate() - 7);
        break;
      case 'last_30d':
        start.setDate(now.getDate() - 30);
        break;
      case 'last_90d':
        start.setDate(now.getDate() - 90);
        break;
      case 'this_month':
        start = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'last_month':
        start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        now.setDate(0); // Last day of previous month
        break;
    }
    
    this.startDate.set(this.formatDate(start));
    this.endDate.set(this.formatDate(now));
    this.updateReport();
  }

  exportCSV() {
    let data = this.filterLeadsByDate(this.leads());
    const type = this.reportType();
    let filename = `crm-report-${type}-${this.formatDate(new Date())}`;

    // Apply specific report filters to export data
    if (type === 'individual-performance' && this.selectedUserId()) {
      data = data.filter(l => l.assignedTo === this.selectedUserId());
      filename = `crm-performance-${this.getUserName(this.selectedUserId())}-${this.formatDate(new Date())}`;
    } else if (type === 'comparison') {
      const uid1 = this.user1Id();
      const uid2 = this.user2Id();
      data = data.filter(l => l.assignedTo === uid1 || l.assignedTo === uid2);
      filename = `crm-comparison-${this.getUserName(uid1)}-vs-${this.getUserName(uid2)}`;
    } else if (type === 'user-performance') {
      data = data.filter(l => l.assignedTo); // Only assigned leads
    }
    
    if (!data.length) {
      this.toastService.show('No data found for the current filters', 'info');
      return;
    }
    
    const headers = ['Name', 'Email', 'Phone', 'Stage', 'Source', 'City', 'Assigned To', 'Created At'];
    const rows = data.map(l => [
      `"${l.name || ''}"`,
      `"${l.email || ''}"`,
      `"${l.phone || ''}"`,
      `"${l.stage || ''}"`,
      `"${l.source || ''}"`,
      `"${l.city || ''}"`,
      `"${this.getUserName(l.assignedTo || '')}"`,
      `"${this.formatDate(l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date())}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/\s+/g, '_')}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  }

  getChartType(): string {
    const type = this.reportType();
    if (type === 'lead-velocity') return 'line';
    if (type === 'leads-by-source' || type === 'lead-score-analysis' || type === 'lead-aging') return 'doughnut';
    if (type === 'activity-heatmap') return 'radar';
    return 'bar';
  }

  shouldShowComparisonChart(): boolean {
    const type = this.reportType();
    
    // For comparison, check if users are selected and chart has data
    if (type === 'comparison') {
      if (!this.user1Id() || !this.user2Id()) {
        return false;
      }
      
      // Check if chart has data (not all zeros)
      const datasets = this.mainChartData.datasets;
      if (datasets.length === 0) {
        return false;
      }
      
      // Check if all values are zero
      const allZero = datasets.every(dataset => {
        if (!dataset.data || dataset.data.length === 0) return true;
        return dataset.data.every((value: any) => value === 0 || value === null || value === undefined);
      });
      
      return !allZero; // Show chart if not all zeros
    }
    
    // For team productivity, check if there's data
    if (type === 'user-performance') {
      return !this.showTeamProductivityNoDataMessage();
    }
    
    // Show chart for all other reports
    return true;
  }

  showComparisonNoDataMessage(): boolean {
    if (this.reportType() !== 'comparison') {
      return false;
    }
    
    if (!this.user1Id() || !this.user2Id()) {
      return false;
    }
    
    const datasets = this.mainChartData.datasets;
    if (datasets.length === 0) {
      return false;
    }
    
    // Check if all values are zero
    if (datasets.length >= 2) {
      const dataset1 = datasets[0];
      const dataset2 = datasets[1];
      
      const allZero1 = dataset1.data && dataset1.data.length > 0 
        ? dataset1.data.every((value: any) => value === 0 || value === null || value === undefined)
        : true;
      
      const allZero2 = dataset2.data && dataset2.data.length > 0
        ? dataset2.data.every((value: any) => value === 0 || value === null || value === undefined)
        : true;
      
      return allZero1 && allZero2;
    }
    
    return false;
  }

  showTeamProductivityNoDataMessage(): boolean {
    if (this.reportType() !== 'user-performance') {
      return false;
    }
    
    const datasets = this.mainChartData.datasets;
    if (datasets.length === 0) {
      return true; // No datasets means no data
    }
    
    // Check if labels are empty or only "No Data"
    const labels = this.mainChartData.labels || [];
    if (labels.length === 0 || (labels.length === 1 && labels[0] === 'No Data')) {
      return true;
    }
    
    // Check if all values are zero
    const allZero = datasets.every(dataset => {
      if (!dataset.data || dataset.data.length === 0) return true;
      return dataset.data.every((value: any) => value === 0 || value === null || value === undefined);
    });
    
    return allZero;
  }

  labelForType(type: string): string {
    const labels: Record<string, string> = {
      'leads-by-stage': 'Lead Distribution by Stage',
      'leads-by-source': 'Lead Sources Breakdown',
      'source-conversion': 'Conversion Efficiency per Source',
      'conversion-funnel': 'Sales Funnel Velocity',
      'lead-score-analysis': 'Lead Quality (Score Distribution)',
      'user-performance': 'Team Productivity Comparison',
      'individual-performance': 'Personal Performance Audit',
      'comparison': 'Head-to-Head Comparison',
      'lead-velocity': 'Lead Generation Trend',
      'lead-geography': 'Geographic Lead Distribution',
      'lead-aging': 'Lead Stagnation & Aging',
      'source-quality': 'Source Quality (Avg. Score)',
      'activity-heatmap': 'Weekly Activity Heatmap'
    };
    return labels[type] || type;
  }

  // Helpers
  formatDate(date: any): string {
    if (!date) return 'N/A';
    const d = date instanceof Date ? date : (date?.toDate ? date.toDate() : new Date(date));
    return formatDate(d, 'yyyy-MM-dd', 'en-US');
  }

  capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  getUserName(uid: string): string {
    if (!uid || uid === 'system') return 'System';
    const user = this.users().find(u => u.id === uid);
    return user ? (user.name || user.email) : 'Unknown User';
  }

  getInitials(name: string): string {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  }

  isWon(l: Lead): boolean {
    return this.isConverted(l);
  }

  // Get score based on stage
  getScoreByStage(stage: Lead['stage']): number {
    const stageScores: Record<Lead['stage'], number> = {
      'prospect': 20,
      'dnp-callback': 15,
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

  // Get lead score (use score field or calculate from stage)
  getLeadScore(lead: Lead): number {
    if (lead.score !== undefined && lead.score !== null) {
      return lead.score;
    }
    return this.getScoreByStage(lead.stage);
  }

  getAvgScore(): number {
    const leads = this.leads();
    if (leads.length === 0) return 0;
    const total = leads.reduce((acc, curr) => acc + this.getLeadScore(curr), 0);
    return Math.round(total / leads.length);
  }

  getFilteredTableLeads(): Lead[] {
    let leads = this.filterLeadsByDate(this.leads());
    
    // Filter by individual/comparison if active
    const type = this.reportType();
    if (type === 'individual-performance' && this.selectedUserId()) {
      leads = leads.filter(l => l.assignedTo === this.selectedUserId());
    } else if (type === 'comparison') {
      leads = leads.filter(l => l.assignedTo === this.user1Id() || l.assignedTo === this.user2Id());
    }

    // Filter by search text
    if (this.tableSearchText.trim()) {
      const search = this.tableSearchText.toLowerCase();
      leads = leads.filter(l => 
        l.name?.toLowerCase().includes(search) || 
        l.email?.toLowerCase().includes(search) ||
        l.city?.toLowerCase().includes(search) ||
        l.source?.toLowerCase().includes(search)
      );
    }
    
    return leads.slice(0, 50); // Limit for performance
  }

  /** Build hourly activity rows for the selected user on hourlyReportDate. Independent of report filters. */
  buildHourlyActivities(): Array<{
    hour: number;
    hourLabel: string;
    timeStr: string;
    lead: Lead;
    activityType: 'stage-change' | 'note-added' | 'reminder-added';
    details: string;
    timestamp: Date;
  }> {
    const uid = this.selectedUserId();
    const dateStr = this.hourlyReportDate();
    if (!uid || !dateStr) return [];

    const [y, m, d] = dateStr.split('-').map(Number);
    const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0);
    const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);

    const allUserLeads = this.leads().filter(l => l.assignedTo === uid);
    const rows: Array<{
      hour: number;
      hourLabel: string;
      timeStr: string;
      lead: Lead;
      activityType: 'stage-change' | 'note-added' | 'reminder-added';
      details: string;
      timestamp: Date;
    }> = [];

    const toDate = (ts: any): Date | null => {
      if (!ts) return null;
      if (ts instanceof Date) return ts;
      if (typeof ts?.toDate === 'function') return ts.toDate();
      if (typeof ts?.seconds === 'number') return new Date(ts.seconds * 1000);
      return new Date(ts);
    };

    const pad = (n: number) => String(n).padStart(2, '0');

    allUserLeads.forEach(lead => {
      const activities = lead.activities ?? [];
      activities.forEach((a: any) => {
        const type = a.type;
        if (type !== 'stage-change' && type !== 'note-added' && type !== 'reminder-added') return;

        const activityDate = toDate(a.timestamp);
        if (!activityDate || activityDate < startOfDay || activityDate > endOfDay) return;

        const by = a.by ?? a.changedBy ?? a.userId;
        if (by && by !== uid) return;
        if (!by && lead.assignedTo !== uid) return;

        const hour = activityDate.getHours();
        const next = hour === 23 ? 24 : hour + 1;
        const hourLabel = `${pad(hour)}:00–${pad(next)}:00`;
        const timeStr = formatDate(activityDate, 'h:mm a', 'en-IN');

        let details = '';
        if (type === 'stage-change') {
          const from = a.from ?? a.fromStage ?? a.oldStage ?? '—';
          const to = a.to ?? a.toStage ?? a.newStage ?? lead.stage ?? '—';
          details = `${String(from)} → ${String(to)}`;
        } else if (type === 'note-added') {
          details = (a.note ?? 'Note added').toString();
        } else if (type === 'reminder-added') {
          details = (a.reminder ?? 'Reminder added').toString();
        }

        rows.push({ hour, hourLabel, timeStr, lead, activityType: type, details, timestamp: activityDate });
      });
    });

    rows.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    return rows;
  }

  formatTime(d: Date): string {
    return formatDate(d, 'h:mm a', 'en-IN');
  }

  // Open Daily Detail Modal
  openDailyDetail(date: string): void {
    const uid = this.selectedUserId();
    if (!uid) return;

    const allUserLeads = this.leads().filter(l => l.assignedTo === uid);
    // Parse date string (format: YYYY-MM-DD)
    const [year, month, day] = date.split('-').map(Number);
    const startOfDay = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));

    console.log('📅 Opening daily detail for:', date);
    console.log('🔍 Filtering between:', startOfDay.toISOString(), 'and', endOfDay.toISOString());
    
    // Debug: Check a sample lead's activities structure
    const sampleLead = allUserLeads.find(l => l.activities && l.activities.length > 0);
    if (sampleLead) {
      console.log('🔬 Sample lead activities structure:', {
        leadName: sampleLead.name,
        activitiesCount: sampleLead.activities?.length,
        firstActivity: sampleLead.activities?.[0],
        allActivities: sampleLead.activities
      });
    } else {
      console.log('⚠️ No leads found with activities array!');
    }

    // Find leads assigned on this date
    const assignedLeads = allUserLeads.filter(l => {
      const createdDate = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      return createdDate >= startOfDay && createdDate <= endOfDay;
    });

    console.log('✅ Leads assigned on this date:', assignedLeads.length);

    // Find all stage changes on this date
    const stageChanges: Array<{
      lead: Lead;
      from: string;
      to: string;
      timestamp: Date;
      by?: string;
    }> = [];

    let leadsWithActivities = 0;
    let leadsFallback = 0;
    let totalActivitiesChecked = 0;
    
    allUserLeads.forEach(l => {
      if (l.activities && Array.isArray(l.activities) && l.activities.length > 0) {
        leadsWithActivities++;
        totalActivitiesChecked += l.activities.length;
        
        console.log(`🔍 Processing lead "${l.name}" with ${l.activities.length} activities`);
        
        l.activities.forEach((activity: any, index: number) => {
          if (activity.type === 'stage-change' && activity.timestamp) {
            // Debug: Log full activity object
            console.log(`  📋 Full Activity ${index + 1}:`, JSON.stringify(activity, null, 2));
            
            // Convert timestamp to Date if it's a Firestore Timestamp
            let activityDate: Date;
            if (activity.timestamp instanceof Date) {
              activityDate = activity.timestamp;
            } else if (activity.timestamp?.toDate) {
              activityDate = activity.timestamp.toDate();
            } else if (activity.timestamp?.seconds) {
              // Firestore Timestamp format
              activityDate = new Date(activity.timestamp.seconds * 1000);
            } else {
              activityDate = new Date(activity.timestamp);
            }
            
            // Normalize to start of day for comparison
            const activityDateOnly = new Date(Date.UTC(
              activityDate.getFullYear(),
              activityDate.getMonth(),
              activityDate.getDate()
            ));
            const targetDateOnly = new Date(Date.UTC(year, month - 1, day));
            
            console.log(`  Activity ${index + 1}: ${activity.from || 'MISSING FROM'} → ${activity.to || 'MISSING TO'} on ${activityDate.toISOString()}, by: ${activity.by || 'MISSING BY'}`);
            console.log(`    Comparing: ${activityDateOnly.toISOString()} === ${targetDateOnly.toISOString()}`);
            
            if (activityDateOnly.getTime() === targetDateOnly.getTime()) {
              console.log(`    ✅ DATE MATCH! Adding to stageChanges`);
              
              // Try multiple ways to get from stage
              let fromStage = activity.from || 
                             activity.fromStage || 
                             activity.oldStage ||
                             activity.previousStage;
              
              // Clean up: remove "Unknown Stage" if present
              if (fromStage === 'Unknown Stage' || fromStage === 'unknown' || fromStage === '') {
                fromStage = null; // Reset to null so we can infer
              }
              
              console.log(`    🔍 Initial fromStage check: "${fromStage}" (raw: "${activity.from}")`);
              
              // If still missing, try to infer from lead's activity history
              if (!fromStage) {
                console.log(`    🔍 fromStage missing, trying to infer from activity history...`);
                
                // Strategy 1: Look at previous activities in the array (before current index)
                // The activities array should be in chronological order
                const allActivities = l.activities || [];
                
                // Find the most recent stage-change activity BEFORE this one (going backwards from current index)
                for (let i = index - 1; i >= 0; i--) {
                  const prevActivity = allActivities[i];
                  if (prevActivity && prevActivity.type === 'stage-change' && prevActivity.to) {
                    fromStage = prevActivity.to;
                    console.log(`    ✅ Found previous stage-change at index ${i}: "${fromStage}"`);
                    break;
                  }
                }
                
                // Strategy 2: If still missing, this might be the FIRST stage change
                // Check if there are any stage-change activities before this one
                if (!fromStage || fromStage === 'Unknown Stage') {
                  const stageChangeActivitiesBefore = allActivities
                    .slice(0, index)
                    .filter((a: any) => a && a.type === 'stage-change');
                  
                  if (stageChangeActivitiesBefore.length === 0) {
                    fromStage = 'Initial Stage'; // First change ever
                    console.log(`    📌 This is the first stage change, marking as "Initial Stage"`);
                  }
                }
                
                // Strategy 3: Last resort - cannot determine, but don't use "Unknown Stage"
                if (!fromStage) {
                  fromStage = 'Previous Stage';
                  console.log(`    ⚠️ Cannot determine previous stage - marking as "Previous Stage"`);
                }
              }
              
              // Final safety check: Never allow "Unknown Stage" or empty - replace with something meaningful
              if (!fromStage || fromStage === 'Unknown Stage' || fromStage === 'unknown' || fromStage.trim() === '') {
                fromStage = 'Previous Stage';
                console.log(`    🛡️ Safety check: Replaced invalid fromStage with "Previous Stage"`);
              }
              
              // Ensure we have proper to stage
              const toStage = activity.to || 
                             activity.toStage || 
                             activity.newStage ||
                             l.stage || 
                             'Unknown Stage';
              
              // Ensure we have proper user
              const changedBy = activity.by || 
                              activity.changedBy || 
                              activity.userId ||
                              'system';
              
              console.log(`    📝 Final values: from="${fromStage}", to="${toStage}", by="${changedBy}"`);
              
              stageChanges.push({
                lead: l,
                from: fromStage,
                to: toStage,
                timestamp: activityDate,
                by: changedBy
              });
            } else {
              console.log(`    ❌ DATE MISMATCH`);
            }
          }
        });
      } else {
        // FALLBACK: For old leads without activities array, try to infer from lead history
        const updatedDate = l.updatedAt instanceof Date ? l.updatedAt : (l.updatedAt as any)?.toDate?.() || null;
        if (updatedDate && updatedDate >= startOfDay && updatedDate <= endOfDay) {
          leadsFallback++;
          console.log(`⚡ FALLBACK: Lead "${l.name}" updated on ${updatedDate.toISOString()} but no activities array`);
          
          // Try to get previous stage from lead's stage history if available
          // For now, we'll show current stage as "to" and mark from as unknown
          stageChanges.push({
            lead: l,
            from: 'Unknown Stage', // Can't determine without activities
            to: l.stage || 'Unknown',
            timestamp: updatedDate,
            by: 'system' // Old data, no user tracking
          });
        }
      }
    });
    
    console.log(`📊 Summary: ${leadsWithActivities} leads with activities, ${totalActivitiesChecked} total activities checked, ${leadsFallback} fallback leads`);

    console.log('✅ Stage changes on this date:', stageChanges.length);
    
    // Debug: Check user IDs and names
    if (stageChanges.length > 0) {
      console.log('🔍 Sample stage change:', stageChanges[0]);
      console.log('👤 User ID from activity:', stageChanges[0].by);
      console.log('👤 User name lookup:', this.getUserName(stageChanges[0].by || ''));
      console.log('👥 Available users:', this.users().map(u => ({ id: u.id, name: u.name })));
    }

    // Sort stage changes by timestamp
    stageChanges.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    this.selectedDailyDetail.set({
      date,
      assigned: assignedLeads,
      stageChanges
    });

    this.showDailyDetailModal.set(true);
  }

  closeDailyDetailModal(): void {
    this.showDailyDetailModal.set(false);
    this.selectedDailyDetail.set(null);
  }

  /** Collect all stage changes in date range for selected user. Used by Converts All Lead Name popup. */
  private collectStageChangesInDateRange(
    allUserLeads: Lead[],
    start: Date,
    end: Date
  ): Array<{ lead: Lead; from: string; to: string; timestamp: Date; by?: string }> {
    const list: Array<{ lead: Lead; from: string; to: string; timestamp: Date; by?: string }> = [];
    const toDate = (ts: any): Date | null => {
      if (!ts) return null;
      if (ts instanceof Date) return ts;
      if (typeof ts?.toDate === 'function') return ts.toDate();
      if (typeof ts?.seconds === 'number') return new Date(ts.seconds * 1000);
      return new Date(ts);
    };

    allUserLeads.forEach((l) => {
      if (l.activities && Array.isArray(l.activities)) {
        l.activities.forEach((activity: any, index: number) => {
          if (activity.type !== 'stage-change' || !activity.timestamp) return;
          const activityDate = toDate(activity.timestamp);
          if (!activityDate || activityDate < start || activityDate > end) return;

          let fromStage =
            activity.from ?? activity.fromStage ?? activity.oldStage ?? activity.previousStage ?? null;
          if (!fromStage || fromStage === 'Unknown Stage' || fromStage === 'unknown' || fromStage === '') fromStage = null;
          if (!fromStage) {
            const allActivities = l.activities ?? [];
            for (let i = index - 1; i >= 0; i--) {
              const prev = allActivities[i];
              if (prev?.type === 'stage-change' && prev.to) {
                fromStage = prev.to;
                break;
              }
            }
            if (!fromStage) {
              const before = allActivities.filter((a: any, i: number) => i < index && a?.type === 'stage-change');
              fromStage = before.length === 0 ? 'Initial Stage' : 'Previous Stage';
            }
          }
          if (!fromStage || fromStage === 'Unknown Stage' || fromStage === 'unknown' || String(fromStage).trim() === '')
            fromStage = 'Previous Stage';

          const toStage =
            activity.to ?? activity.toStage ?? activity.newStage ?? l.stage ?? 'Unknown Stage';
          const by = activity.by ?? activity.changedBy ?? activity.userId ?? 'system';

          list.push({ lead: l, from: fromStage, to: toStage, timestamp: activityDate, by });
        });
      } else {
        const updated = toDate(l.updatedAt);
        if (updated && updated >= start && updated <= end)
          list.push({ lead: l, from: 'Unknown Stage', to: l.stage ?? 'Unknown', timestamp: updated, by: 'system' });
      }
    });

    list.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    return list;
  }

  openStageChangesAllPopup(): void {
    const uid = this.selectedUserId();
    if (!uid || !this.userMetrics()) return;
    const allUserLeads = this.leads().filter((l) => l.assignedTo === uid);
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    const list = this.collectStageChangesInDateRange(allUserLeads, start, end);
    this.stageChangesAllList.set(list);
    this.showStageChangesAllModal.set(true);
  }

  closeStageChangesAllModal(): void {
    this.showStageChangesAllModal.set(false);
    this.stageChangesAllList.set([]);
  }

  getStageColor(stage: string): string {
    const colors: Record<string, string> = {
      new: '#10b981',
      contacted: '#8b5cf6',
      qualified: '#f97316',
      consideration: '#ec4899',
      negotiation: '#fbcfe8',
      'meeting-booked': '#3b82f6',
      'meeting-conducted': '#6366f1',
      won: '#22c55e'
    };
    return colors[stage] || '#6b7280';
  }

  // Navigate to leads page with stage filter
  navigateToLeadsByStage(label: string | number): void {
    if (!label) return;
    
    // Convert label to lowercase stage value
    // Handle different label formats (capitalized, with spaces, etc.)
    const labelStr = String(label).toLowerCase().trim();
    
    // Map common label variations to actual stage values
    const stageMap: Record<string, string> = {
      'prospect': 'prospect',
      'qualified': 'qualified',
      'follow-up': 'follow-up',
      'follow up': 'follow-up',
      'meeting booked': 'meeting-booked',
      'meeting-booked': 'meeting-booked',
      'meeting conducted': 'meeting-conducted',
      'meeting-conducted': 'meeting-conducted',
      'interested to buy': 'interested-to-buy',
      'interested-to-buy': 'interested-to-buy',
      'on negotiation': 'on-negotiation',
      'on-negotiation': 'on-negotiation',
      'training scheduled': 'training-scheduled',
      'training-scheduled': 'training-scheduled',
      'dnp-callback': 'dnp-callback',
      'dnp callback': 'dnp-callback',
      'not-interested': 'not-interested',
      'not interested': 'not-interested',
      'may-buy-later': 'may-buy-later',
      'may buy later': 'may-buy-later',
      'disqualified': 'disqualified',
      'new': 'prospect', // 'new' stage maps to 'prospect'
      'contacted': 'dnp-callback', // 'contacted' might map to dnp-callback or follow-up
      'consideration': 'interested-to-buy',
      'negotiation': 'on-negotiation',
      'won': 'training-scheduled',
      'deal closed': 'training-scheduled'
    };
    
    // Get the actual stage value
    const stageValue = stageMap[labelStr] || labelStr;
    
    // Navigate to leads page with stage query parameter
    this.router.navigate(['/admin/crm/leads'], {
      queryParams: { stage: stageValue }
    });
    
    // Show toast notification
    this.toastService.show(`Showing leads in "${String(label)}" stage`, 'info');
  }
}

