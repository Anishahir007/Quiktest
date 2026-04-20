import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

@Component({
  selector: 'app-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './agent.component.html',
  styleUrl: './agent.component.css'
})
export class AgentComponent implements OnInit {
  storeId: string = '';
  agents: any[] = [];
  loading: boolean = true;
  summary = {
    total: { count: 0, delta: 0 },
    active: { count: 0, delta: 0 },
    inactive: { count: 0, delta: 0 },
    topAgent: { name: '—', commission: 0 }
  };

  // Table columns for agent list
  tableColumns = [
    {
      label: 'Photo',
      field: 'photos',
      type: 'image',
      width: '80px'
    },
    {
      label: 'Agent Name',
      field: 'name'
    },
    {
      label: 'Contact',
      field: 'contact'
    },
    {
      label: 'City',
      field: 'city'
    },
    {
      label: 'State',
      field: 'state'
    },
    {
      label: 'Commission Type',
      field: 'commissionTypeDisplay'
    },
    {
      label: 'Commission Rate',
      field: 'commissionRateDisplay'
    },
    {
      label: 'Total Sales',
      field: 'totalSalesDisplay'
    },
    {
      label: 'Total Commission',
      field: 'totalCommissionDisplay'
    },
    {
      label: 'Status',
      field: 'status'
    }
  ];
  tableFilters = [
    {
      field: 'status',
      label: 'Status',
      type: 'select' as const,
      options: ['active', 'inactive']
    },
    {
      field: 'commissionTypeDisplay',
      label: 'Commission Type',
      type: 'select' as const,
      options: ['Percentage', 'Fixed Amount', 'Tiered', 'Category-Based']
    },
    {
      field: 'city',
      label: 'City',
      type: 'text' as const
    }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.loadAgents();
  }

  async loadAgents(): Promise<void> {
    this.loading = true;
    try {
      const agentRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(agentRef);
      const data: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      // Pre-shape data for the table
      this.agents = (data || []).map(a => ({
        ...a,
        contact: a.phone ? a.phone : (a.email || ''),
        createdAtDate: this.toDate(a.createdAt),
        totalSales: Number(a.totalSales || 0),
        totalCommissionEarned: Number(a.totalCommissionEarned || 0),
        totalCommissionPaid: Number(a.totalCommissionPaid || 0),
        active: a.status === 'active',
        commissionTypeDisplay: this.getCommissionTypeDisplay(a.commissionType),
        commissionRateDisplay: this.getCommissionRateDisplay(a),
        totalSalesDisplay: this.currency(a.totalSales || 0),
        totalCommissionDisplay: this.currency(a.totalCommissionEarned || 0)
      }));
      this.computeSummary();
    } catch {
      this.toast.show('Failed to load agents', 'error');
    } finally {
      this.loading = false;
    }
  }

  private getCommissionTypeDisplay(type: string): string {
    const types: Record<string, string> = {
      'percentage': 'Percentage',
      'fixed': 'Fixed Amount',
      'tiered': 'Tiered',
      'category': 'Category-Based'
    };
    return types[type] || '—';
  }

  private getCommissionRateDisplay(agent: any): string {
    if (agent.commissionType === 'percentage') {
      return `${agent.commissionRate || 0}%`;
    } else if (agent.commissionType === 'fixed') {
      return `₹${(agent.fixedAmount || 0).toFixed(2)}`;
    } else if (agent.commissionType === 'tiered') {
      return 'Tiered';
    } else if (agent.commissionType === 'category') {
      return 'Category-Based';
    }
    return '—';
  }

  private currency(n: number): string {
    return `₹${(Number(n) || 0).toFixed(2)}`;
  }

  private computeSummary() {
    const total = this.agents.length;
    const totalDelta = this.agents.filter(a => this.isWithinDays(a.createdAtDate, 7)).length;

    const active = this.agents.filter(a => a.active !== false && a.status === 'active').length;
    const activeDelta = this.agents.filter(a => 
      (a.active !== false && a.status === 'active') && this.isWithinDays(a.createdAtDate, 7)
    ).length;

    const inactive = this.agents.filter(a => a.status === 'inactive' || a.active === false).length;
    const inactiveDelta = this.agents.filter(a => 
      (a.status === 'inactive' || a.active === false) && this.isWithinDays(a.createdAtDate, 7)
    ).length;

    const top = this.agents.reduce(
      (best, current) => current.totalCommissionEarned > best.commission
        ? { name: current.name || 'Unnamed agent', commission: current.totalCommissionEarned }
        : best,
      { name: '—', commission: 0 }
    );

    this.summary = {
      total: { count: total, delta: totalDelta },
      active: { count: active, delta: activeDelta },
      inactive: { count: inactive, delta: inactiveDelta },
      topAgent: top
    };
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') {
      try { return v.toDate(); } catch { return null; }
    }
    const parsed = new Date(v);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private isWithinDays(date: Date | null, days: number): boolean {
    if (!date) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    return date >= threshold;
  }
}

