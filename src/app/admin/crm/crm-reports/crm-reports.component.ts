import { Component, OnInit, signal, computed, ViewEncapsulation } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { RouterModule } from '@angular/router';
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
  
  // AI Search state
  aiSearchQuery = signal<string>('');
  aiLoading = signal(false);
  aiNarrative = signal<string>('');
  private genAI?: GoogleGenerativeAI;

  topSource = signal<string>('');
  topAgent = signal<string>('');
  
  conversionRate = computed(() => {
    const leads = this.leads();
    if (leads.length === 0) return '0.0';
    const wonLeads = leads.filter(l => l.stage === 'training-scheduled').length;
    return ((wonLeads / leads.length) * 100).toFixed(1);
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
    }
  };

  constructor(
    private crmService: CrmService,
    private userService: UserService,
    private authService: AuthService,
    private toastService: ToastService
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
    const leads = this.filterLeadsByDate(this.leads());
    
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
      if (l.stage === 'training-scheduled') sourceStats[source].won++;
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

    const userLeads = leads.filter(l => l.assignedTo === uid);
    const stages: Record<string, number> = {};
    const sources: Record<string, number> = {};
    const monthlyData: Record<string, { leads: number, wins: number }> = {};
    
    userLeads.forEach(l => {
      // Stages
      stages[l.stage] = (stages[l.stage] || 0) + 1;
      
      // Sources
      const source = l.source || 'Unknown';
      sources[source] = (sources[source] || 0) + 1;

      // Monthly trend
      const created = l.createdAt instanceof Date ? l.createdAt : (l.createdAt as any)?.toDate?.() || new Date();
      const monthKey = formatDate(created, 'MMM yyyy', 'en-US');
      if (!monthlyData[monthKey]) monthlyData[monthKey] = { leads: 0, wins: 0 };
      monthlyData[monthKey].leads++;
      if (l.stage === 'training-scheduled') monthlyData[monthKey].wins++;
    });

    const wonCount = stages['won'] || 0;
    const conversionRate = userLeads.length > 0 ? ((wonCount / userLeads.length) * 100).toFixed(1) : '0.0';
    const totalScore = userLeads.reduce((acc, curr) => acc + this.getLeadScore(curr), 0);
    const avgScore = userLeads.length > 0 ? Math.round(totalScore / userLeads.length) : 0;

    // Meeting Stats
    const meetingStats = {
      booked: userLeads.filter(l => l.stage === 'meeting-booked').length,
      conducted: userLeads.filter(l => l.stage === 'meeting-conducted').length,
      won: wonCount
    };

    this.userMetrics.set({
      totalLeads: userLeads.length,
      wonLeads: wonCount,
      conversionRate,
      avgScore,
      topSource: Object.entries(sources).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A',
      meetingStats,
      monthlyTrend: monthlyData
    });

    // Default chart for individual is the stage breakdown
    this.mainChartData = {
      labels: Object.keys(stages).map(s => this.capitalize(s)),
      datasets: [{
        data: Object.values(stages),
        backgroundColor: ['#10b981', '#8b5cf6', '#f97316', '#ec4899', '#fbcfe8', '#3b82f6'],
        label: 'Leads at Each Stage'
      }]
    };
    (this.mainChartOptions as any).indexAxis = 'y';
  }

  private calculateTopAgent(leads: Lead[]) {
    const agentWins: Record<string, number> = {};
    leads.filter(l => l.stage === 'training-scheduled' && l.assignedTo).forEach(l => {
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
      if (l.stage === 'training-scheduled') sourceStats[s].won++;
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
        if (l.stage === 'training-scheduled') agentStats[l.assignedTo].won++;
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
    
    leads.forEach(l => {
      if (l.assignedTo) {
        if (!userStats[l.assignedTo]) userStats[l.assignedTo] = { total: 0, won: 0 };
        userStats[l.assignedTo].total++;
        if (l.stage === 'training-scheduled') userStats[l.assignedTo].won++;
      }
    });

    const labels = Object.keys(userStats).map(uid => this.getUserName(uid));
    const totals = Object.values(userStats).map(s => s.total);
    const won = Object.values(userStats).map(s => s.won);

    this.mainChartData = {
      labels: labels,
      datasets: [
        { data: totals, label: 'Assigned Leads', backgroundColor: '#6366f1' },
        { data: won, label: 'Converted Leads', backgroundColor: '#10b981' }
      ]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private generateComparisonReport(leads: Lead[]) {
    const uid1 = this.user1Id();
    const uid2 = this.user2Id();
    
    if (!uid1 || !uid2) return;

    const stats1 = this.getStatsForUser(leads, uid1);
    const stats2 = this.getStatsForUser(leads, uid2);

    this.mainChartData = {
      labels: ['Total Leads', 'Qualified', 'Meetings Conducted', 'Won'],
      datasets: [
        { data: [stats1.total, stats1.qualified, stats1.conducted, stats1.won], label: this.getUserName(uid1), backgroundColor: '#3b82f6' },
        { data: [stats2.total, stats2.qualified, stats2.conducted, stats2.won], label: this.getUserName(uid2), backgroundColor: '#ec4899' }
      ]
    };
    (this.mainChartOptions as any).indexAxis = 'x';
  }

  private getStatsForUser(leads: Lead[], uid: string) {
    const userLeads = leads.filter(l => l.assignedTo === uid);
    return {
      total: userLeads.length,
      qualified: userLeads.filter(l => ['qualified', 'consideration', 'negotiation', 'meeting-booked', 'meeting-conducted', 'won'].includes(l.stage)).length,
      conducted: userLeads.filter(l => l.stage === 'meeting-conducted' || l.stage === 'training-scheduled').length,
      won: userLeads.filter(l => l.stage === 'training-scheduled').length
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
          if (l.stage === 'training-scheduled') agentStats[name].won++;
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
    const user = this.users().find(u => u.id === uid);
    return user ? user.name || user.email : 'Unknown';
  }

  getInitials(name: string): string {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  }

  isWon(l: Lead): boolean {
    return l.stage === 'training-scheduled';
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
}

