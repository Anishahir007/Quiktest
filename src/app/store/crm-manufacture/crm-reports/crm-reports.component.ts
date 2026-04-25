import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Firestore, collection, getDocs } from '@angular/fire/firestore';
import { BaseChartDirective } from 'ng2-charts';
import { ChartData, ChartOptions } from 'chart.js';

type ReportType =
  | 'leads-by-stage'
  | 'leads-by-source'
  | 'conversion-funnel'
  | 'comparison'
  | 'lead-velocity'
  | 'individual-performance'
  | 'lead-score-analysis'
  | 'lead-geography'
  | 'lead-aging'
  | 'source-conversion'
  | 'source-quality'
  | 'activity-heatmap'
  | 'user-performance';

@Component({
  selector: 'app-crm-reports-manufacture',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, BaseChartDirective],
  templateUrl: './crm-reports.component.html',
  styleUrls: ['./crm-reports.component.css'],
})
export class CrmReportsManufactureComponent implements OnInit {
  storeId = '';
  loading = true;
  customers: any[] = [];
  users: Array<{ id: string; name: string }> = [];

  reportType: ReportType = 'leads-by-stage';
  timePreset: 'last_7d' | 'last_30d' | 'last_90d' | 'this_month' | 'last_month' | 'custom' = 'last_30d';
  startDate = '';
  endDate = '';

  chartType: 'bar' | 'line' | 'doughnut' | 'radar' = 'bar';
  chartData: ChartData<any> = { labels: [], datasets: [] };
  chartOptions: ChartOptions<any> = {
    responsive: true,
    plugins: { legend: { display: true, position: 'bottom' } },
  };

  summaryRows: Array<{ label: string; value: number; pct?: number }> = [];
  title = 'Leads by Stage';
  subtitle = '';

  constructor(private route: ActivatedRoute, private firestore: Firestore) {}

  async ngOnInit(): Promise<void> {
    this.storeId =
      this.route.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      '';
    this.applyPreset(this.timePreset);
    if (!this.storeId) {
      this.loading = false;
      return;
    }
    await this.loadData();
    this.refreshReport();
    this.loading = false;
  }

  async loadData(): Promise<void> {
    const customerSnap = await getDocs(collection(this.firestore, `stores/${this.storeId}/customers`));
    this.customers = customerSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const userSnap = await getDocs(collection(this.firestore, `stores/${this.storeId}/users`));
    this.users = userSnap.docs.map((d) => {
      const data: any = d.data() || {};
      return { id: d.id, name: String(data?.name || data?.fullName || data?.email || d.id) };
    });
  }

  onTypeChange(): void {
    this.refreshReport();
  }

  onPresetChange(): void {
    this.applyPreset(this.timePreset);
    this.refreshReport();
  }

  onDateChange(): void {
    this.refreshReport();
  }

  private applyPreset(preset: string): void {
    const now = new Date();
    let start = new Date();
    let end = new Date(now);
    if (preset === 'last_7d') start.setDate(now.getDate() - 7);
    else if (preset === 'last_30d') start.setDate(now.getDate() - 30);
    else if (preset === 'last_90d') start.setDate(now.getDate() - 90);
    else if (preset === 'this_month') start = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (preset === 'last_month') {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = new Date(now.getFullYear(), now.getMonth(), 0);
    } else {
      return;
    }
    this.startDate = this.toInputDate(start);
    this.endDate = this.toInputDate(end);
  }

  private toInputDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') return v.toDate();
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private filteredLeads(): any[] {
    const start = this.startDate ? new Date(this.startDate) : null;
    const end = this.endDate ? new Date(this.endDate) : null;
    if (end) end.setHours(23, 59, 59, 999);
    return this.customers.filter((c) => {
      const created = this.toDate(c.createdAt);
      if (!created) return false;
      if (start && created < start) return false;
      if (end && created > end) return false;
      return true;
    });
  }

  private stageLabel(stage: string): string {
    const s = String(stage || '').toLowerCase();
    const map: Record<string, string> = {
      new: 'New',
      contacted: 'Contacted',
      qualified: 'Qualified',
      won: 'Won',
      lost: 'Lost',
    };
    return map[s] || s || 'Unknown';
  }

  private leadScore(l: any): number {
    return Math.max(0, Math.min(100, Number(l?.leadScore || 0)));
  }

  private userName(uid: string): string {
    const id = String(uid || '').trim();
    if (!id) return 'Unassigned';
    return this.users.find((u) => u.id === id)?.name || id;
  }

  refreshReport(): void {
    const leads = this.filteredLeads();
    const total = Math.max(1, leads.length);
    this.summaryRows = [];
    this.subtitle = `${leads.length} leads in selected period`;

    const stageCounts: Record<string, number> = {};
    const sourceCounts: Record<string, number> = {};
    leads.forEach((l) => {
      const stage = String(l?.stage || 'new').toLowerCase();
      stageCounts[stage] = (stageCounts[stage] || 0) + 1;
      const source = String(l?.source || 'Unknown');
      sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    });

    if (this.reportType === 'leads-by-source') {
      this.title = 'Leads by Source';
      this.chartType = 'doughnut';
      this.chartData = { labels: Object.keys(sourceCounts), datasets: [{ data: Object.values(sourceCounts) }] };
      this.summaryRows = Object.entries(sourceCounts)
        .map(([label, value]) => ({ label, value, pct: (value / total) * 100 }))
        .sort((a, b) => b.value - a.value);
      return;
    }

    if (this.reportType === 'lead-velocity') {
      this.title = 'Lead Velocity Trend';
      const daily: Record<string, number> = {};
      leads.forEach((l) => {
        const d = this.toDate(l?.createdAt);
        if (!d) return;
        const k = this.toInputDate(d);
        daily[k] = (daily[k] || 0) + 1;
      });
      const keys = Object.keys(daily).sort();
      this.chartType = 'line';
      this.chartData = { labels: keys, datasets: [{ data: keys.map((k) => daily[k]), label: 'Daily leads' }] };
      this.summaryRows = keys.map((k) => ({ label: k, value: daily[k] }));
      return;
    }

    if (this.reportType === 'lead-score-analysis') {
      this.title = 'Lead Quality Analysis';
      const hot = leads.filter((l) => this.leadScore(l) >= 80).length;
      const warm = leads.filter((l) => this.leadScore(l) >= 50 && this.leadScore(l) < 80).length;
      const cold = leads.filter((l) => this.leadScore(l) < 50).length;
      this.chartType = 'doughnut';
      this.chartData = { labels: ['Hot (80-100)', 'Warm (50-79)', 'Cold (0-49)'], datasets: [{ data: [hot, warm, cold] }] };
      this.summaryRows = [
        { label: 'Hot (80-100)', value: hot, pct: (hot / total) * 100 },
        { label: 'Warm (50-79)', value: warm, pct: (warm / total) * 100 },
        { label: 'Cold (0-49)', value: cold, pct: (cold / total) * 100 },
      ];
      return;
    }

    if (this.reportType === 'lead-geography') {
      this.title = 'Leads by Geography';
      const cityCounts: Record<string, number> = {};
      leads.forEach((l) => {
        const city = String(l?.city || 'Unknown');
        cityCounts[city] = (cityCounts[city] || 0) + 1;
      });
      const top = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
      this.chartType = 'bar';
      this.chartData = { labels: top.map((x) => x[0]), datasets: [{ data: top.map((x) => x[1]), label: 'Leads' }] };
      this.summaryRows = top.map(([label, value]) => ({ label, value, pct: (value / total) * 100 }));
      return;
    }

    if (this.reportType === 'lead-aging') {
      this.title = 'Lead Aging';
      const now = Date.now();
      const buckets: Record<string, number> = { 'New (0-3d)': 0, 'Active (4-7d)': 0, 'Stale (8-30d)': 0, 'Old (30d+)': 0 };
      leads.forEach((l) => {
        const d = this.toDate(l?.createdAt);
        if (!d) return;
        const days = Math.floor((now - d.getTime()) / 86400000);
        if (days <= 3) buckets['New (0-3d)']++;
        else if (days <= 7) buckets['Active (4-7d)']++;
        else if (days <= 30) buckets['Stale (8-30d)']++;
        else buckets['Old (30d+)']++;
      });
      const labels = Object.keys(buckets);
      this.chartType = 'doughnut';
      this.chartData = { labels, datasets: [{ data: labels.map((k) => buckets[k]) }] };
      this.summaryRows = labels.map((k) => ({ label: k, value: buckets[k], pct: (buckets[k] / total) * 100 }));
      return;
    }

    if (this.reportType === 'source-conversion' || this.reportType === 'source-quality') {
      const labels = Object.keys(sourceCounts);
      const values = labels.map((src) => {
        const srcLeads = leads.filter((l) => String(l?.source || 'Unknown') === src);
        if (!srcLeads.length) return 0;
        if (this.reportType === 'source-conversion') {
          const won = srcLeads.filter((l) => String(l?.stage || '').toLowerCase() === 'won').length;
          return Number(((won / srcLeads.length) * 100).toFixed(1));
        }
        return Number((srcLeads.reduce((s, l) => s + this.leadScore(l), 0) / srcLeads.length).toFixed(1));
      });
      this.title = this.reportType === 'source-conversion' ? 'Source Conversion' : 'Source Quality (Avg Score)';
      this.chartType = 'bar';
      this.chartData = { labels, datasets: [{ data: values, label: this.reportType === 'source-conversion' ? 'Conversion %' : 'Avg Score' }] };
      this.summaryRows = labels.map((label, i) => ({ label, value: values[i] }));
      return;
    }

    if (this.reportType === 'activity-heatmap') {
      this.title = 'Weekly Activity Heatmap';
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const values = days.map((d, i) =>
        leads.filter((l) => {
          const created = this.toDate(l?.createdAt);
          return created ? created.getDay() === i : false;
        }).length
      );
      this.chartType = 'radar';
      this.chartData = { labels: days, datasets: [{ data: values, label: 'Lead Entries' }] };
      this.summaryRows = days.map((label, i) => ({ label, value: values[i], pct: (values[i] / total) * 100 }));
      return;
    }

    if (this.reportType === 'user-performance' || this.reportType === 'comparison' || this.reportType === 'individual-performance') {
      this.title = this.reportType === 'comparison' ? 'Head-to-Head Comparison' : this.reportType === 'individual-performance' ? 'Individual Performance' : 'Team Productivity';
      const userCounts: Record<string, number> = {};
      leads.forEach((l) => {
        const uid = String(l?.assignedToUserId || '').trim();
        userCounts[uid] = (userCounts[uid] || 0) + 1;
      });
      const labels = Object.keys(userCounts).map((uid) => this.userName(uid));
      const values = Object.keys(userCounts).map((uid) => userCounts[uid]);
      this.chartType = 'bar';
      this.chartData = { labels, datasets: [{ data: values, label: 'Assigned Leads' }] };
      this.summaryRows = labels.map((label, i) => ({ label, value: values[i], pct: (values[i] / total) * 100 }));
      return;
    }

    // default: stage-based reports
    this.title = this.reportType === 'conversion-funnel' ? 'Conversion Funnel' : 'Leads by Stage';
    const stageOrder = ['new', 'contacted', 'qualified', 'won', 'lost'];
    const labels = stageOrder.map((s) => this.stageLabel(s));
    const values = stageOrder.map((s) => stageCounts[s] || 0);
    this.chartType = 'bar';
    this.chartData = { labels, datasets: [{ data: values, label: 'Leads' }] };
    this.summaryRows = labels.map((label, i) => ({ label, value: values[i], pct: (values[i] / total) * 100 }));
  }
}

