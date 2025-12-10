import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmService, Lead } from '../../../services/crm.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartOptions } from 'chart.js';

@Component({
  selector: 'app-crm-overview',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, BaseChartDirective],
  templateUrl: './crm-overview.component.html',
  styleUrls: ['./crm-overview.component.css']
})
export class CrmOverviewComponent implements OnInit {
  loading = signal(true);
  stats = signal({
    totalLeads: 0,
    qualifiedLeads: 0,
    avgLeadScore: 0,
    activeLeads: 0,
    stageCounts: {
      new: 0,
      contacted: 0,
      qualified: 0,
      consideration: 0,
      negotiation: 0,
      won: 0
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
    stage: 'new',
    score: 0,
    notes: ''
  };
  savingLead = signal(false);
  stages: Lead['stage'][] = ['new', 'contacted', 'qualified', 'consideration', 'negotiation', 'meeting-booked', 'meeting-conducted', 'won'];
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
      { key: 'new', label: 'New Lead', count: s.stageCounts.new, color: '#10b981' },
      { key: 'contacted', label: 'Contacted', count: s.stageCounts.contacted, color: '#a78bfa' },
      { key: 'qualified', label: 'Qualified', count: s.stageCounts.qualified, color: '#f97316' },
      { key: 'consideration', label: 'Consideration', count: s.stageCounts.consideration, color: '#ec4899' },
      { key: 'negotiation', label: 'Negotiation', count: s.stageCounts.negotiation, color: '#fbcfe8' },
      { key: 'won', label: 'Won', count: s.stageCounts.won, color: '#3b82f6' }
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

  constructor(
    private crmService: CrmService,
    private toastService: ToastService,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserContext();
    await this.loadData();
  }

  async loadUserContext(): Promise<void> {
    this.currentUserId = await this.authService.getCurrentUserId();
    this.currentUserRole = await this.authService.getCurrentUserRole();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);

    // Load stats
    const stats$ = await this.crmService.getCrmStats();
    stats$.subscribe((stats: any) => {
      this.stats.set(stats);
      this.updateFunnelChart(stats.stageCounts);
      this.loading.set(false);
    });

    // Load recent leads
    const recentLeads$ = await this.crmService.getRecentLeads(4);
    recentLeads$.subscribe((leads: any) => {
      this.recentLeads.set(leads);
    });

    // Load monthly trends
    const trends$ = await this.crmService.getMonthlyTrends();
    trends$.subscribe((trends: any) => {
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
      new: '#10b981',        // Green
      contacted: '#a78bfa',  // Light purple
      qualified: '#f97316',  // Orange
      consideration: '#ec4899', // Pink
      negotiation: '#fbcfe8', // Light pink
      won: '#3b82f6'        // Blue
    };
    return colors[stage] || '#6b7280';
  }

  getBadgeColor(stage: string): string {
    // Badge colors matching first image
    const badgeColors: Record<string, string> = {
      new: '#10b981',        // Green
      contacted: '#ec4899',  // Pink
      qualified: '#ef4444',  // Red-pink (as shown in first image)
      consideration: '#ec4899', // Pink
      negotiation: '#fbcfe8', // Light Pink
      won: '#3b82f6'         // Blue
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
      this.loadData(); // Reload data to show new lead
    } catch (error) {
      console.error('Error creating lead:', error);
      this.toastService.show('Failed to add lead', 'error');
    } finally {
      this.savingLead.set(false);
    }
  }

  getStageLabel(stage: string): string {
    const labels: Record<string, string> = {
      new: 'New',
      contacted: 'Contacted',
      qualified: 'Qualified',
      consideration: 'Consideration',
      negotiation: 'Negotiation',
      won: 'Won'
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
}

