import { Component, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmService, Lead } from '../../../services/crm.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartOptions } from 'chart.js';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-crm-overview',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, BaseChartDirective],
  templateUrl: './crm-overview.component.html',
  styleUrls: ['./crm-overview.component.css']
})
export class CrmOverviewComponent implements OnInit, OnDestroy {
  loading = signal(true);
  stats = signal({
    totalLeads: 0,
    qualifiedLeads: 0,
    avgLeadScore: 0,
    activeLeads: 0,
    stageCounts: {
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
    },
    newThisWeek: 0
  });

  recentLeads = signal<Lead[]>([]);
  monthlyTrends = signal<{ month: string; leads: number; conversions: number }[]>([]);

  // Add Lead Modal
  showAddLeadModal = signal(false);
  newLead: Partial<Lead> = {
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
  savingLead = signal(false);
  stages: Lead['stage'][] = ['prospect', 'qualified', 'disqualified', 'follow-up', 'not-interested', 'may-buy-later', 'meeting-booked', 'meeting-conducted', 'interested-to-buy', 'on-negotiation', 'training-scheduled'];
  sourceOptions: string[] = ['Website', 'Social Media', 'WhatsApp', 'Referral', 'Offline'];

  // Funnel Chart Data
  funnelChartData: ChartData<'bar'> = {
    labels: ['New Lead', 'Contacted', 'Qualified', 'Consideration', 'Negotiation', 'Won'],
    datasets: [{
      label: 'Leads',
      data: [0, 0, 0, 0, 0, 0],
      backgroundColor: [
        '#10b981', // green
        '#8b5cf6', // purple
        '#f97316', // orange
        '#ec4899', // pink
        '#fbcfe8', // light pink
        '#3b82f6'  // blue
      ],
      borderRadius: 8
    }]
  };

  funnelChartOptions: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        padding: 12,
        titleFont: {
          size: 14,
          weight: 'bold'
        },
        bodyFont: {
          size: 13
        }
      }
    },
    scales: {
      x: {
        beginAtZero: true,
        grid: {
          display: true,
          color: 'rgba(0, 0, 0, 0.05)'
        },
        ticks: {
          stepSize: 1,
          font: {
            size: 12
          }
        }
      },
      y: {
        grid: {
          display: false
        },
        ticks: {
          font: {
            size: 12
          }
        }
      }
    }
  };

  // Trends Chart Data
  trendsChartData: ChartData<'line'> = {
    labels: [],
    datasets: [
      {
        label: 'Leads',
        data: [],
        borderColor: '#8b5cf6',
        backgroundColor: 'rgba(139, 92, 246, 0.1)',
        fill: true,
        tension: 0.4
      },
      {
        label: 'Conversions',
        data: [],
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        fill: true,
        tension: 0.4
      }
    ]
  };

  trendsChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'bottom',
        labels: {
          usePointStyle: true,
          padding: 15,
          font: {
            size: 12
          }
        }
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        padding: 12,
        titleFont: {
          size: 14,
          weight: 'bold'
        },
        bodyFont: {
          size: 13
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: {
          color: 'rgba(0, 0, 0, 0.05)'
        },
        ticks: {
          font: {
            size: 12
          },
          stepSize: 1
        }
      },
      x: {
        grid: {
          display: false
        },
        ticks: {
          font: {
            size: 12
          }
        }
      }
    }
  };

  qualificationRate = computed(() => {
    const s = this.stats();
    return s.totalLeads > 0 ? Math.round((s.qualifiedLeads / s.totalLeads) * 100) : 0;
  });

  funnelStages = computed(() => {
    const s = this.stats();
    const stages = [
      { key: 'prospect', label: 'Prospect', count: s.stageCounts.prospect, color: '#10b981' },
      { key: 'qualified', label: 'Qualified', count: s.stageCounts.qualified, color: '#3b82f6' },
      { key: 'follow-up', label: 'Follow-Up', count: s.stageCounts['follow-up'], color: '#fbbf24' },
      { key: 'meeting-booked', label: 'Meeting Booked', count: s.stageCounts['meeting-booked'], color: '#8b5cf6' },
      { key: 'interested-to-buy', label: 'Interested to Buy', count: s.stageCounts['interested-to-buy'], color: '#ec4899' },
      { key: 'training-scheduled', label: 'Training Scheduled', count: s.stageCounts['training-scheduled'], color: '#14b8a6' }
    ];

    const maxCount = Math.max(...stages.map(st => st.count), 1);
    
    return stages.map((stage, index) => {
      // Create funnel effect: decreasing widths from top to bottom
      // Base widths for proper funnel shape: 100%, 85%, 70%, 55%, 40%, 20%
      const baseWidths = [100, 85, 70, 55, 40, 20];
      const baseWidth = baseWidths[index] || 20;
      
      // If there's data, scale it, otherwise use base width
      if (maxCount > 0 && stage.count > 0) {
        const dataRatio = stage.count / maxCount;
        const width = baseWidth * (0.5 + dataRatio * 0.5); // 50-100% of base width
        return {
          ...stage,
          width: Math.max(width, baseWidth * 0.3) // Minimum 30% of base
        };
      }
      
      // No data: show base funnel shape
      return {
        ...stage,
        width: baseWidth
      };
    });
  });

  currentUserId: string | null = null;
  currentUserRole: string | null = null;

  // Stored subscriptions — unsubscribed in ngOnDestroy
  private statsSub?: Subscription;
  private recentLeadsSub?: Subscription;
  private trendsSub?: Subscription;

  constructor(
    private crmService: CrmService,
    private toastService: ToastService,
    private authService: AuthService,
    private router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserContext();
    await this.loadData();
  }

  ngOnDestroy(): void {
    this.statsSub?.unsubscribe();
    this.recentLeadsSub?.unsubscribe();
    this.trendsSub?.unsubscribe();
  }

  async loadUserContext(): Promise<void> {
    this.currentUserId = await this.authService.getCurrentUserId();
    this.currentUserRole = await this.authService.getCurrentUserRole();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);

    // Unsubscribe previous listeners before creating new ones
    this.statsSub?.unsubscribe();
    this.recentLeadsSub?.unsubscribe();
    this.trendsSub?.unsubscribe();

    // Load stats
    const stats$ = await this.crmService.getCrmStats();
    this.statsSub = stats$.subscribe((stats: any) => {
      this.stats.set(stats);
      this.updateFunnelChart(stats.stageCounts);
      this.loading.set(false);
    });

    // Load recent leads
    const recentLeads$ = await this.crmService.getRecentLeads(4);
    this.recentLeadsSub = recentLeads$.subscribe(async (leads: any) => {
      const stageScores: Record<Lead['stage'], number> = {
        'prospect': 20, 'qualified': 50, 'disqualified': 10,
        'follow-up': 60, 'not-interested': 5, 'may-buy-later': 40,
        'meeting-booked': 70, 'meeting-conducted': 85,
        'interested-to-buy': 75, 'on-negotiation': 80, 'training-scheduled': 90
      };
      const updatePromises: Promise<void>[] = [];
      for (const lead of leads) {
        if (lead.id) {
          const expectedScore = stageScores[lead.stage as Lead['stage']] || 20;
          if (!lead.score || lead.score !== expectedScore) {
            updatePromises.push(
              this.crmService.updateLead(lead.id, { score: expectedScore })
                .then(() => { lead.score = expectedScore; })
                .catch(e => console.error('Error updating score for lead:', lead.id, e))
            );
          }
        }
      }
      if (updatePromises.length > 0) await Promise.all(updatePromises);
      this.recentLeads.set(leads);
    });

    // Load monthly trends
    const trends$ = await this.crmService.getMonthlyTrends();
    this.trendsSub = trends$.subscribe((trends: any) => {
      this.monthlyTrends.set(trends);
      this.updateTrendsChart(trends);
    });
  }

  updateFunnelChart(stageCounts: Record<Lead['stage'], number>): void {
    // Funnel is now handled by CSS, this method kept for compatibility
  }

  updateTrendsChart(trends: { month: string; leads: number; conversions: number }[]): void {
    this.trendsChartData = {
      labels: trends.map(t => t.month),
      datasets: [
        {
          ...this.trendsChartData.datasets[0],
          data: trends.map(t => t.leads)
        },
        {
          ...this.trendsChartData.datasets[1],
          data: trends.map(t => t.conversions)
        }
      ]
    };
  }

  getStageColor(stage: string): string {
    const colors: Record<string, string> = {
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

  getBadgeColor(stage: string): string {
    // Badge colors matching first image
    const badgeColors: Record<string, string> = {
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
    return badgeColors[stage] || '#6b7280';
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

  async saveLead(): Promise<void> {
    // Validation
    if (!this.newLead.name || !this.newLead.phone || !this.newLead.email || 
        !this.newLead.city || !this.newLead.state) {
      this.toastService.show('Please fill all required fields', 'error');
      return;
    }

    this.savingLead.set(true);
    try {
      const finalStage = this.newLead.stage || 'prospect';
      // Auto-set score based on stage
      const finalScore = this.getScoreByStage(finalStage);
      
      const newLeadData: Partial<Lead> = {
        name: this.newLead.name!,
        phone: this.newLead.phone!,
        email: this.newLead.email!,
        city: this.newLead.city!,
        state: this.newLead.state!,
        source: this.newLead.source,
        stage: finalStage,
        score: finalScore,
        notes: this.newLead.notes
      };
      await this.crmService.createLead(newLeadData as any);

      // Update local state — no Firestore re-fetch needed
      const newLeadForList: Lead = { id: `temp-${Date.now()}`, ...newLeadData } as Lead;
      this.recentLeads.set([newLeadForList, ...this.recentLeads()].slice(0, 4));
      const s = this.stats();
      const stageCounts = { ...s.stageCounts, [finalStage]: (s.stageCounts[finalStage as keyof typeof s.stageCounts] || 0) + 1 };
      this.stats.set({ ...s, totalLeads: s.totalLeads + 1, stageCounts: stageCounts as any });

      this.toastService.show('Lead added successfully', 'success');
      this.closeAddLeadModal();
    } catch (error) {
      console.error('Error creating lead:', error);
      this.toastService.show('Failed to add lead', 'error');
    } finally {
      this.savingLead.set(false);
    }
  }

  getStageLabel(stage: string): string {
    const labels: Record<string, string> = {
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
    return labels[stage] || stage;
  }

  getInitials(name: string): string {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  getLeadScore(lead: Lead): number {
    // If lead has a score, use it; otherwise calculate from stage
    if (lead.score !== undefined && lead.score !== null) {
      return lead.score;
    }
    return this.getScoreByStage(lead.stage);
  }

  // Navigate to leads page with stage filter
  navigateToLeadsByStage(stageKey: string): void {
    if (!stageKey) return;
    
    // Navigate to leads page with stage query parameter
    this.router.navigate(['/admin/crm/leads'], {
      queryParams: { stage: stageKey }
    });
    
    // Show toast notification
    const stageLabel = this.funnelStages().find(s => s.key === stageKey)?.label || stageKey;
    this.toastService.show(`Showing leads in "${stageLabel}" stage`, 'info');
  }
}

