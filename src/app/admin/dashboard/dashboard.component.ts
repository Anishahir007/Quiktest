import { Component, OnInit, ViewEncapsulation, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Firestore, collection, getDocs, query, orderBy, limit } from '@angular/fire/firestore';
import { BaseChartDirective } from 'ng2-charts';
import type { ChartData, ChartOptions } from 'chart.js';
import 'chart.js/auto';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, BaseChartDirective],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class DashboardComponent implements OnInit {
  loading = signal(true);
  stores = signal<any[]>([]);
  selectedStoreId = signal<string | null>(null);

  globalStats = signal({
    totalStores: 0,
    activeStores: 0,
    expiredStores: 0,
    expiringSoon: 0,
    totalRevenue: 0,
    totalOrders: 0,
    totalCustomers: 0
  });

  topStores = signal<any[]>([]);
  expiringStores = signal<any[]>([]);
  recentActivity = signal<any[]>([]);

  metrics = signal({
    totalRevenue: 0,
    totalOrders: 0,
    totalProducts: 0,
    totalCustomers: 0
  });

  recentOrders = signal<any[]>([]);
  salesChartData: ChartData<'line'> = { labels: [], datasets: [] };
  pieChartData: ChartData<'doughnut'> = { labels: [], datasets: [] };
  salesChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    elements: { line: { tension: 0.4 } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };

  constructor(private firestore: Firestore) {}

  async ngOnInit() {
    // 🔹 Load stores first, then show All Stores analytics
    await this.loadStores();
    await this.loadAllStoresAnalytics();
  }

  /** Load all stores */
  async loadStores() {
    this.loading.set(true);
    const storesSnap = await getDocs(query(collection(this.firestore, 'stores'), limit(200)));
    const stores = storesSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    this.stores.set(stores);
    this.loading.set(false);
  }

  /** Handle store selection from dropdown */
  async onStoreSelect(event: Event) {
    const select = event.target as HTMLSelectElement;
    const storeId = select.value;

    // 🔹 If “All Stores” selected, reset to global analytics
    if (!storeId) {
      this.selectedStoreId.set(null);
      await this.loadAllStoresAnalytics();
      return;
    }

    // 🔹 Otherwise load store-specific analytics
    this.selectedStoreId.set(storeId);
    await this.loadStoreAnalytics(storeId);
  }

  /** Load global analytics across all stores */
  async loadAllStoresAnalytics() {
    this.loading.set(true);
    const stores = this.stores();
    const now = new Date();
    const soon = new Date();
    soon.setDate(now.getDate() + 7);

    const activeStores = stores.filter(s => s.status === 'active');
    const expiredStores = stores.filter(s => s.validUpto && s.validUpto.toDate() < now);
    const expiringSoon = stores.filter(s => {
      const date = s.validUpto?.toDate?.() || s.validUpto;
      return date && date >= now && date <= soon;
    });

    let totalRevenue = 0;
    let totalOrders = 0;
    const customers = new Set();
    const storeRevenues: any[] = [];

    for (const s of stores) {
      const ordersSnap = await getDocs(query(collection(this.firestore, 'stores', s.id, 'orders'), orderBy('createdAt', 'desc'), limit(500)));
      const orders = ordersSnap.docs.map(o => o.data() as any);
      const revenue = orders.reduce((sum, o) => sum + (o.total || 0), 0);
      totalOrders += orders.length;
      totalRevenue += revenue;
      orders.forEach(o => customers.add(o.customerEmail || o.customerName || 'Guest'));
      storeRevenues.push({ name: s.name, revenue, id: s.id });
    }

    const topStores = storeRevenues.sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    this.globalStats.set({
      totalStores: stores.length,
      activeStores: activeStores.length,
      expiredStores: expiredStores.length,
      expiringSoon: expiringSoon.length,
      totalRevenue,
      totalOrders,
      totalCustomers: customers.size
    });

    this.topStores.set(topStores);
    this.expiringStores.set(expiringSoon);
    this.prepareGlobalCharts(activeStores, expiredStores, expiringSoon);
    await this.loadRecentActivity(stores);
    this.loading.set(false);
  }

  /** Load analytics for a specific store */
  async loadStoreAnalytics(storeId: string) {
    this.loading.set(true);
    const ordersSnap = await getDocs(query(collection(this.firestore, 'stores', storeId, 'orders'), orderBy('createdAt', 'desc'), limit(1000)));
    const productsSnap = await getDocs(query(collection(this.firestore, 'stores', storeId, 'products'), limit(500)));

    const orders = ordersSnap.docs.map(d => d.data() as any);
    const products = productsSnap.docs.map(d => d.data() as any);

    const totalRevenue = orders.reduce((sum, o) => sum + (o.total || 0), 0);
    const uniqueCustomers = new Set(orders.map(o => o.customerEmail || o.customerName || 'Guest'));

    this.metrics.set({
      totalRevenue,
      totalOrders: orders.length,
      totalProducts: products.length,
      totalCustomers: uniqueCustomers.size
    });

    this.recentOrders.set(
      orders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, 5)
    );

    this.prepareSalesChart(orders);
    this.loading.set(false);
  }

  /** Prepare global chart data */
  prepareGlobalCharts(active: any[], expired: any[], expiring: any[]) {
    this.pieChartData = {
      labels: ['Active', 'Expiring Soon', 'Expired'],
      datasets: [
        {
          data: [active.length, expiring.length, expired.length],
          backgroundColor: ['#22c55e', '#facc15', '#ef4444']
        }
      ]
    };
  }

  /** Prepare revenue line chart for specific store */
  prepareSalesChart(orders: any[]) {
    const labels: string[] = [];
    const data: number[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const label = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      const dayTotal = orders
        .filter(o => {
          const date = o.createdAt?.toDate?.() || new Date(o.createdAt);
          return date.toDateString() === d.toDateString();
        })
        .reduce((sum, o) => sum + (o.total || 0), 0);
      labels.push(label);
      data.push(dayTotal);
    }

    this.salesChartData = {
      labels,
      datasets: [
        {
          label: 'Revenue',
          data,
          borderColor: '#009245',
          backgroundColor: 'rgba(0,146,69,0.1)',
          fill: true,
          borderWidth: 2,
          pointRadius: 0
        }
      ]
    };
  }

  /** Fetch platform-wide recent activity */
  async loadRecentActivity(stores: any[]) {
    const allOrders: any[] = [];
    for (const s of stores) {
      const ordersSnap = await getDocs(query(collection(this.firestore, 'stores', s.id, 'orders'), orderBy('createdAt', 'desc'), limit(10)));
      const orders = ordersSnap.docs.map(d => ({ store: s.name, ...(d.data() as any) }));
      allOrders.push(...orders);
    }
    this.recentActivity.set(
      allOrders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, 10)
    );
  }

  /** Utility: date formatting */
  formatDate(value: any): string {
    if (!value) return '-';
    const date = value?.toDate?.() || new Date(value);
    return isNaN(date.getTime())
      ? '-'
      : date.toLocaleDateString('en-IN', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        });
  }
}
