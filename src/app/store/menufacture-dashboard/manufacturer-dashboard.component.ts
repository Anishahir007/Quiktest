import { Component, OnInit, ViewEncapsulation, signal } from '@angular/core';
import { Firestore, collection, getDocs, doc, getDoc, Timestamp, query, orderBy, limit } from '@angular/fire/firestore';
import { CommonModule, DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { ChartData, ChartOptions } from 'chart.js';
import 'chart.js/auto';
import { BaseChartDirective } from 'ng2-charts';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { ToastService } from '../../services/toast.service';

/* ---------------------------- Firestore Types ---------------------------- */
type OrderItem = { productId: string; qty: number; price?: number; total?: number };
type OrderDoc = {
  id?: string;
  orderNumber?: string;
  customerName?: string;
  customerId?: string;
  total?: number;
  subtotal?: number;
  discounts?: number;
  returns?: number;
  shipping?: number;
  taxes?: number;
  returnFees?: number;
  cost?: number;
  channel?: string;
  status?: string;
  createdAt?: Timestamp | { seconds: number; nanoseconds?: number } | any;
  items?: OrderItem[];
};
type ProductDoc = { id?: string; name?: string; category?: string; totalSold?: number; photos?: string[]; price?: number }; // Added price to ProductDoc
type CustomerDoc = { id?: string; name?: string; city?: string; totalSpent?: number; orderCount?: number; lastOrderDate?: Timestamp | any };

type CohortRow = { cohort: string; size: number; retention: number[] };
type RFMSegment = { key: string; name: string; count: number; revenue: number };
type WeekdayPerf = { dow: string; orders: number; revenue: number; aov: number; share: number };

type TopProduct = {
  id: string;
  name: string;
  photo: string;
  revenue: number;
  qty: number;
  percent: number;
};



@Component({
  selector: 'app-manufacturer-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, NgClass, BaseChartDirective, RouterLink],
  templateUrl: './manufacturer-dashboard.component.html',
  styleUrls: ['./manufacturer-dashboard.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufacturerDashboardComponent implements OnInit {
  /* ------------------------------- Core state ------------------------------ */
  storeId = '';
  slug = '';
  isLoading = true;
  hasData = false;

  // Range & grouping
  rangePreset = signal<'today'|'yesterday'|'7d'|'30d'|'90d'|'365d'|'lastWeek'|'lastMonth'|'custom'>('30d');
  startDate = signal<string>(''); // yyyy-MM-dd
  endDate   = signal<string>('');
  interval  = signal<'day'|'week'|'month'>('day'); // grouping

  // UI binds (for selects)
  public intervalStr: 'day'|'week'|'month' = 'day';
  public compareMode: 'prevPeriod' | 'prevYear' = 'prevPeriod';
  public currency: 'INR'|'USD' = 'INR';
  public curSymbol = '₹';
  private FX: Record<'INR'|'USD', number> = { INR: 1, USD: 1/83.0 };

  /* --------------------------------- KPIs --------------------------------- */
  // Manufacturer-specific KPIs
  activeJobs = 0;
  activeJobsChange = 0;
  totalWipQty = 0;
  totalWipQtyChange = 0;
  completedQty = 0;
  completedQtyChange = 0;
  onTimePercentage = 0;
  onTimePercentageChange = 0;
  
  // Legacy KPIs (kept for compatibility but not displayed)
  totalOrders = 0;
  totalRevenue = 0;
  totalCost = 0;
  avgOrderValue = 0;
  sessions = 0;
  sessionsChange = 0;
  conversionRate = 0;
  conversionChange = 0;
  activeCustomers = 0;
  repeatCustomerRate = 0;
  repeatRateChange = 0;
  topCity = '—';
  public totalProducts = 0;
  public avgOrderChange = 0;

  // Breakdown totals + deltas
  totalDiscounts = 0; discountsChange = 0;
  totalReturns = 0;   returnsChange = 0;
  totalShipping = 0;  shippingChange = 0;
  totalTaxes = 0;     taxChange = 0;
  totalReturnFees = 0;
  netSales = 0;       netSalesChange = 0;
  totalSales = 0;     totalSalesChange = 0;
  revenueChange = 0;  ordersChange = 0;

  /* -------------------------------- Charts -------------------------------- */
  public overviewLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public kpiSparklines: Record<string, ChartData<'line'>> = {};
  public salesChannelDoughnutData: ChartData<'doughnut'> = { labels: [], datasets: [] };
  public aovLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public hourAovLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public cohortLtvData: ChartData<'bar'> = { labels: [], datasets: [] };
  public wipStatusPieData: ChartData<'pie'> = { labels: [], datasets: [] };

  public overviewLineOptions: ChartOptions = {
     responsive: true, maintainAspectRatio: false,
     plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false, backgroundColor: '#0f1117', padding: 12, titleColor: '#fff', bodyColor: 'rgba(255,255,255,.75)', borderColor: 'rgba(255,255,255,.1)', borderWidth: 1 } },
     elements: { line: { tension: 0.4, borderWidth: 2 }, point: { radius: 0, hoverRadius: 5, hoverBorderWidth: 2, hoverBorderColor: '#fff' } },
     scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: '#9ba3af', font: { size: 11 }, maxTicksLimit: 8 } }, y: { grid: { color: '#f0f1f3' }, border: { display: false, dash: [4,4] }, ticks: { color: '#9ba3af', font: { size: 11 }, precision: 0 } } },
     interaction: { mode: 'index', intersect: false }
   };
  public sparklineOptions: ChartOptions = {
    responsive:true,
    plugins:{ legend:{ display:false }, tooltip: {enabled:false} },
    elements:{ line:{ tension:0.35 } }, scales:{ x:{ display:false }, y:{ display:false } }
  };
  public doughnutOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { position: 'right' as const, labels: { boxWidth: 10, font: { size: 11 } } } }
  };
  public aovLineOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    elements: { line: { tension: 0.35 } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };
  public hourAovOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    elements: { line: { tension: 0.25 } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };
  public cohortLtvOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };
  public wipStatusPieOptions: ChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'right' as const,
        labels: {
          boxWidth: 12,
          font: { size: 12 },
          padding: 12
        }
      },
      tooltip: {
        callbacks: {
          label: (context: any) => {
            const label = context.label || '';
            const value = context.parsed || 0;
            const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
            return `${label}: ${value} (${percentage}%)`;
          }
        }
      }
    }
  };

  /* -------------------------------- Caches -------------------------------- */
  private allOrders: OrderDoc[] = [];
  private allProducts: ProductDoc[] = [];
  private allCustomers: CustomerDoc[] = [];
  private allSessions: { createdAt?: Timestamp | any }[] = [];
  private allJobSlips: any[] = [];
  private allKarigars: Array<{ id?: string; mobileNumber?: string }> = [];

  /* -------------------------- Advanced analytics -------------------------- */
topProducts: TopProduct[] = [];


  // Cohorts
  cohortMonths: string[] = [];
  cohortRows: CohortRow[] = [];
  private cohortFirstMonth: Record<string, string> = {};
  private ordersByCustomer: Record<string, OrderDoc[]> = {};

  // RFM
  rfmSegments: RFMSegment[] = [];
  rfmTotals = { customers: 0, revenue: 0 };

  // Heatmap (weekday x hour)
  heatmap = { matrix: [] as number[][], max: 0, total: 0, cols: [] as number[], rows: [] as string[] };

  // Weekday performance
  weekdayPerf: WeekdayPerf[] = [];

  // Manufacturer-specific analytics
  wipStatusCounts: Record<string, number> = {
    'Draft': 0,
    'Issued': 0,
    'In Progress': 0,
    'Partially Received': 0,
    'Delayed': 0,
    'Completed': 0
  };
  
  processPipelineLoad: Record<string, number> = {
    'Cutting': 0,
    'Stitching': 0,
    'Embroidery': 0,
    'Handwork': 0,
    'Finishing': 0,
    'Packing': 0
  };
  
  maxProcessLoad = 0;
  
  // Karigar Load & Performance
  karigars: any[] = [];
  selectedKarigar: any | null = null;
  karigarLoadData: Array<{
    karigarId: string;
    karigarName: string;
    process: string;
    activeJobs: number;
    wipQty: number;
    capacity: number;
    delayed: number;
    phone?: string;
  }> = [];
  
  // Delayed Jobs & Due Next 3 Days
  jobsTab: 'dueNext3Days' | 'delayed' = 'dueNext3Days';
  delayedJobs: any[] = [];
  dueNext3DaysJobs: any[] = [];

  /* ===================== Date Range Picker State (UI) ===================== */
  public dateRangeOpen = false;
  public previewPreset: string | null = null;
  public tempStartStr = '';
  public tempEndStr   = '';
  public panelMonth = new Date();
  public DOW = ['Su','Mo','Tu','We','Th','Fr','Sa'];
  public leftMonthCells: { date: Date | null; inMonth: boolean }[] = [];
  public rightMonthCells: { date: Date | null; inMonth: boolean }[] = [];

  get nextPanelMonth(): Date {
    const d = new Date(this.panelMonth);
    d.setMonth(d.getMonth() + 1);
    return d;
  }

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService,
    private router: Router
  ) {}

  /* ============================== Lifecycle =============================== */
  async ngOnInit() {
    try {
      const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
      this.slug = slug || '';
      if (!slug) { this.toast.show('Invalid store ID', 'error'); return; }
      this.storeId = slug;

      this.applyPreset('30d');
      await this.bootstrap();
      await this.loadDashboardMetrics();

      this.recompute();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load dashboard.', 'error');
    } finally {
      this.isLoading = false;
    }
  }

  private async bootstrap() {
    const safeDocs = <T>(snap: any) => snap.docs.map((d: any) => ({ id: d.id, ...(d.data() as any) as T }));

    const [ordersSnap, boutiqueOrdersSnap, productsSnap, customersSnap] = await Promise.all([
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/orders`), orderBy('createdAt', 'desc'), limit(1000))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/boutiqueOrders`), orderBy('createdAt', 'desc'), limit(500))).catch(() => ({ docs: [] })),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/products`), limit(500))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/customers`), limit(1000))),
    ]);

    const regularOrders = safeDocs<OrderDoc>(ordersSnap).map(this.normalizeOrder);
    const boutiqueOrders = safeDocs<OrderDoc>(boutiqueOrdersSnap).map(this.normalizeBoutiqueOrder);
    this.allOrders = [...regularOrders, ...boutiqueOrders];
    this.allProducts = safeDocs<ProductDoc>(productsSnap);
    this.allCustomers = safeDocs<CustomerDoc>(customersSnap).map(this.normalizeCustomer);
    this.totalProducts = this.allProducts.length;

    try {
      const sessionsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/analytics/sessions`), limit(500)));
      this.allSessions = safeDocs<{ createdAt?: any }>(sessionsSnap).map((s: { createdAt: any; }) => ({
        ...s,
        createdAt: this.normalizeTimestamp(s.createdAt)
      }));
    } catch { this.allSessions = []; }

    // Load job slips for manufacturer dashboard
    try {
      const jobSlipsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/jobslips`), orderBy('createdAt', 'desc'), limit(500)));
      this.allJobSlips = safeDocs<any>(jobSlipsSnap).map(this.normalizeJobSlip);
    } catch { this.allJobSlips = []; }

    // Load karigars for manufacturer dashboard
    try {
      const karigarsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/karigars`), limit(200)));
      this.karigars = safeDocs<any>(karigarsSnap);
    } catch { this.karigars = []; }

    this.hasData = !!(this.allOrders.length || this.allSessions.length || this.allCustomers.length || this.allJobSlips.length);
  }
  
  private normalizeJobSlip = (js: any): any => {
    const jobSlipDate = this.normalizeTimestamp(js.jobSlipDate);
    const targetDueDate = this.normalizeTimestamp(js.targetDueDate || js.dueDate);
    const issuedQty = this.num(js.issuedQty, 0);
    const receivedQty = this.num(js.receivedQty, 0);
    return {
      ...js,
      jobSlipDate: jobSlipDate || new Date(0),
      targetDueDate: targetDueDate,
      dueDate: targetDueDate,
      issuedQty: issuedQty,
      receivedQty: receivedQty,
      pendingQty: issuedQty - receivedQty,
      status: js.status || 'Issued'
    };
  };

  private async loadDashboardMetrics() {
    const ref = doc(this.firestore, `stores/${this.storeId}/dashboard/metrics`);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const _data: any = snap.data();
    // reserved for future dashboard targets
  }

  /* ============================== Normalizers ============================= */
  private normalizeTimestamp(ts: any): Date | null {
    if (!ts) return null;
    if (typeof ts?.toDate === 'function') return ts.toDate();
    if (typeof ts?.toMillis === 'function') return new Date(ts.toMillis());
    if (ts?.seconds) return new Date(ts.seconds * 1000);
    if (typeof ts === 'number') return new Date(ts);
    const d = new Date(ts); return isNaN(d.getTime()) ? null : d;
  }
  private normalizeOrder = (o: OrderDoc): OrderDoc => {
    const created = this.normalizeTimestamp(o.createdAt);
    return {
      ...o,
      createdAt: created || new Date(0),
      subtotal: this.num(o.subtotal),
      total: this.num(o.total),
      discounts: this.num(o.discounts),
      returns: this.num(o.returns),
      shipping: this.num(o.shipping),
      taxes: this.num(o.taxes),
      returnFees: this.num(o.returnFees),
      cost: this.num(o.cost),
      items: Array.isArray(o.items) ? o.items : []
    };
  };
  
  private normalizeBoutiqueOrder = (o: any): OrderDoc => {
    const created = this.normalizeTimestamp(o.createdAt);
    const taxValue = this.num(o.totalGst ?? o.tax?.total ?? 0);
    const items = (o.items || []).map((item: any) => ({
      productId: `boutique-${o.id || 'unknown'}`,
      qty: this.num(item.quantity, 1),
      price: this.num(item.price || item.unitPrice),
      total: this.num(item.totalWithGst || item.total)
    }));
    
    return {
      ...o,
      id: o.id,
      orderNumber: o.orderNumber || `BO-${o.id}`,
      customerName: `${o.firstName || ''} ${o.lastName || ''}`.trim() || 'Unknown',
      customerId: o.customerId,
      createdAt: created || new Date(0),
      subtotal: this.num(o.subtotal),
      total: this.num(o.total),
      discounts: 0,
      returns: 0,
      shipping: 0,
      taxes: taxValue,
      returnFees: 0,
      cost: 0,
      channel: 'Boutique POS',
      status: o.status || 'Pending',
      items: items
    };
  };
  
  private normalizeCustomer = (c: CustomerDoc): CustomerDoc => ({
    ...c,
    orderCount: this.num(c.orderCount),
    totalSpent: this.num(c.totalSpent),
    lastOrderDate: this.normalizeTimestamp(c.lastOrderDate)
  });
  private num(v: any, fallback = 0) { const n = Number(v); return isNaN(n) ? fallback : n; }
  protected readonly Math = Math;


  /* ------------ Unified revenue helpers (consistent everywhere) ------------ */
  private itemRevenue = (it: OrderItem) => {
    // Prefer the item's `total` field if available and valid
    if (it.total && !isNaN(this.num(it.total))) {
      return this.num(it.total);
    }
    // Fallback to unitPrice * quantity, as per the old structure
    return this.num(it.price) * this.num(it.qty, 1);
  };
  private orderRevenue = (o: OrderDoc) => (o.items || []).reduce((s, it) => s + this.itemRevenue(it), 0);

  /* ================================ UI/FX ================================= */
  onCurrencyChange() { this.curSymbol = this.currency === 'USD' ? '$' : '₹'; }
  fx(value: number) { return (value || 0) * this.FX[this.currency]; }
  public setInterval(iv: 'day'|'week'|'month') { this.interval.set(iv); this.intervalStr = iv; this.recompute(); }

  /* ============================ Range & Compare =========================== */
  public applyPreset(preset: 'today'|'yesterday'|'7d'|'30d'|'90d'|'365d'|'lastWeek'|'lastMonth'|'custom') {
    this.rangePreset.set(preset);
    const now = new Date();
    const toISO = (d: Date) => d.toISOString().slice(0,10);

    let s = new Date(now), e = new Date(now);
    if (preset === 'yesterday') { s.setDate(s.getDate()-1); e.setDate(e.getDate()-1); }
    else if (preset === '7d') { s.setDate(s.getDate()-6); }
    else if (preset === '30d') { s.setDate(s.getDate()-29); }
    else if (preset === '90d') { s.setDate(s.getDate()-89); }
    else if (preset === '365d') { s.setDate(s.getDate()-364); }
    else if (preset === 'lastWeek') {
      // last completed ISO week (Mon-Sun)
      const d = this.startOfISOWeek(now);
      e = new Date(d); e.setDate(d.getDate()-1);
      s = this.startOfISOWeek(e);
    } else if (preset === 'lastMonth') {
      s = new Date(now.getFullYear(), now.getMonth()-1, 1);
      e = new Date(now.getFullYear(), now.getMonth(), 0);
    }
    this.startDate.set(toISO(s));
    this.endDate.set(toISO(e));
  }

  private buildDateArray(startISO: string, endISO: string): string[] {
    const out: string[] = [];
    const s = new Date(startISO); const e = new Date(endISO); e.setHours(23,59,59,999);
    const d = new Date(s);
    while (d <= e) { out.push(d.toISOString().slice(0,10)); d.setDate(d.getDate()+1); }
    return out;
  }

  private comparisonWindow(currentStartISO: string, currentEndISO: string, mode: 'prevPeriod'|'prevYear') {
    const curDates = this.buildDateArray(currentStartISO, currentEndISO);
    const len = curDates.length;

    if (mode === 'prevPeriod') {
      const s = new Date(currentStartISO);
      s.setDate(s.getDate() - len);
      const e = new Date(currentStartISO);
      e.setDate(e.getDate() - 1);
      return { dates: this.buildDateArray(this.toISO(s), this.toISO(e)) };
    } else {
      const s = new Date(currentStartISO); s.setFullYear(s.getFullYear()-1);
      const e = new Date(currentEndISO);   e.setFullYear(e.getFullYear()-1);
      const candidate = this.buildDateArray(this.toISO(s), this.toISO(e));
      if (candidate.length === len) return { dates: candidate };
      if (candidate.length > len) return { dates: candidate.slice(-len) };
      // pad forward to same length
      const pad: string[] = [];
      const last = new Date(candidate[candidate.length-1] || s);
      for (let i=candidate.length; i<len; i++) { last.setDate(last.getDate()+1); pad.push(this.toISO(last)); }
      return { dates: [...candidate, ...pad] };
    }
  }
  private toISO(d: Date) { return d.toISOString().slice(0,10); }

  /* ============== Bucketing helpers (day / ISO week / month) ============== */
  private startOfISOWeek(d: Date) {
    const nd = new Date(d);
    const day = (nd.getDay() + 6) % 7; // 0=Mon ... 6=Sun
    nd.setDate(nd.getDate() - day);
    nd.setHours(0,0,0,0);
    return nd;
  }
  private endOfISOWeek(d: Date) {
    const s = this.startOfISOWeek(d);
    const e = new Date(s); e.setDate(s.getDate()+6); e.setHours(23,59,59,999);
    return e;
  }
  private monthStart(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  private monthEnd(d: Date) { return new Date(d.getFullYear(), d.getMonth()+1, 0, 23,59,59,999); }

  /** Build bucket keys+labels for selected interval, clamped to [startISO, endISO] (inclusive). */
  private buildBuckets(startISO: string, endISO: string, interval: 'day'|'week'|'month') {
    const buckets: { key: string; label: string; start: Date; end: Date }[] = [];
    const rangeStart = new Date(startISO); rangeStart.setHours(0,0,0,0);
    const rangeEnd   = new Date(endISO);   rangeEnd.setHours(23,59,59,999);

    if (interval === 'day') {
      let cur = new Date(rangeStart);
      while (cur <= rangeEnd) {
        const s = new Date(cur); s.setHours(0,0,0,0);
        const e = new Date(cur); e.setHours(23,59,59,999);
        const key = this.toISO(s);
        buckets.push({ key, label: key, start: s, end: e });
        cur.setDate(cur.getDate() + 1);
      }
      return buckets;
    }

    if (interval === 'week') {
      // ISO-week buckets clamped to selected range
      let ws = this.startOfISOWeek(rangeStart);
      while (ws <= rangeEnd) {
        const we = this.endOfISOWeek(ws);
        const s = new Date(Math.max(ws.getTime(), rangeStart.getTime()));
        const e = new Date(Math.min(we.getTime(), rangeEnd.getTime()));
        if (s <= e) {
          const year = ws.getFullYear();
          const weekNum = this.isoWeekNumber(ws);
          const key = `${year}-W${String(weekNum).padStart(2,'0')}`;
          const label = `W${String(weekNum).padStart(2,'0')} (${s.toLocaleDateString(undefined,{month:'short',day:'numeric'})})`;
          buckets.push({ key, label, start: s, end: e });
        }
        ws = new Date(ws); ws.setDate(ws.getDate()+7);
      }
      return buckets;
    }

    // month
    let ms = this.monthStart(rangeStart);
    while (ms <= rangeEnd) {
      const me = this.monthEnd(ms);
      const s = new Date(Math.max(ms.getTime(), rangeStart.getTime()));
      const e = new Date(Math.min(me.getTime(), rangeEnd.getTime()));
      if (s <= e) {
        const key = `${ms.getFullYear()}-${String(ms.getMonth()+1).padStart(2,'0')}`;
        const label = ms.toLocaleDateString(undefined,{month:'short',year:'2-digit'});
        buckets.push({ key, label, start: s, end: e });
      }
      ms = new Date(ms.getFullYear(), ms.getMonth()+1, 1);
    }
    return buckets;
  }

  private isoWeekNumber(d: Date) {
    const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(),0,1));
    return Math.ceil((((tmp as any) - (yearStart as any)) / 86400000 + 1) / 7);
  }

  /* ================================ Compute =============================== */
  private calculateManufacturerKPIs() {
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    
    // Filter job slips in date range
    const currentJobSlips = this.allJobSlips.filter(js => {
      const jsDate = js.jobSlipDate;
      return jsDate && jsDate >= start && jsDate <= end;
    });
    
    // Previous period for comparison
    const prevDates = this.comparisonWindow(this.startDate(), this.endDate(), this.compareMode);
    const prevStart = new Date(prevDates.dates[0] || this.startDate());
    const prevEnd = new Date(prevDates.dates[prevDates.dates.length - 1] || this.endDate());
    prevEnd.setHours(23, 59, 59, 999);
    
    const prevJobSlips = this.allJobSlips.filter(js => {
      const jsDate = js.jobSlipDate;
      return jsDate && jsDate >= prevStart && jsDate <= prevEnd;
    });
    
    // Current period calculations
    const activeStatuses = ['In Progress', 'Issued', 'Partially Received'];
    const activeJobs = currentJobSlips.filter(js => activeStatuses.includes(js.status || ''));
    const totalWipQty = activeJobs.reduce((sum, js) => sum + (js.pendingQty || 0), 0);
    
    const completedJobSlips = currentJobSlips.filter(js => js.status === 'Completed');
    const completedQty = completedJobSlips.reduce((sum, js) => sum + (js.receivedQty || 0), 0);
    
    // On-time percentage
    let onTimeCount = 0;
    let totalCompleted = 0;
    completedJobSlips.forEach(js => {
      if (js.targetDueDate && js.jobSlipDate) {
        totalCompleted++;
        const completionDate = js.jobSlipDate;
        const dueDate = js.targetDueDate;
        if (completionDate <= dueDate) {
          onTimeCount++;
        }
      }
    });
    const onTimePercentage = totalCompleted > 0 ? (onTimeCount / totalCompleted) * 100 : 0;
    
    // Previous period calculations
    const prevActiveJobs = prevJobSlips.filter(js => activeStatuses.includes(js.status || ''));
    const prevTotalWipQty = prevActiveJobs.reduce((sum, js) => sum + (js.pendingQty || 0), 0);
    const prevCompletedQty = prevJobSlips
      .filter(js => js.status === 'Completed')
      .reduce((sum, js) => sum + (js.receivedQty || 0), 0);
    
    let prevOnTimeCount = 0;
    let prevTotalCompleted = 0;
    prevJobSlips.filter(js => js.status === 'Completed').forEach(js => {
      if (js.targetDueDate && js.jobSlipDate) {
        prevTotalCompleted++;
        const completionDate = js.jobSlipDate;
        const dueDate = js.targetDueDate;
        if (completionDate <= dueDate) {
          prevOnTimeCount++;
        }
      }
    });
    const prevOnTimePercentage = prevTotalCompleted > 0 ? (prevOnTimeCount / prevTotalCompleted) * 100 : 0;
    
    // Set values
    this.activeJobs = activeJobs.length;
    this.totalWipQty = totalWipQty;
    this.completedQty = completedQty;
    this.onTimePercentage = onTimePercentage;
    
    // Calculate changes
    this.activeJobsChange = prevActiveJobs.length > 0 
      ? ((this.activeJobs - prevActiveJobs.length) / prevActiveJobs.length) * 100 
      : 0;
    this.totalWipQtyChange = prevTotalWipQty > 0 
      ? ((this.totalWipQty - prevTotalWipQty) / prevTotalWipQty) * 100 
      : 0;
    this.completedQtyChange = prevCompletedQty > 0 
      ? ((this.completedQty - prevCompletedQty) / prevCompletedQty) * 100 
      : 0;
    this.onTimePercentageChange = prevOnTimePercentage > 0 
      ? (this.onTimePercentage - prevOnTimePercentage) 
      : 0;
  }

  public recompute() {
    const iv = this.interval();
    const curBuckets = this.buildBuckets(this.startDate(), this.endDate(), iv);
    const compDates = this.comparisonWindow(this.startDate(), this.endDate(), this.compareMode).dates;
    const compBuckets = this.buildBuckets(compDates[0], compDates[compDates.length-1], iv);

    // Slice
    const inRangeOrders  = this.sliceOrdersByBuckets(curBuckets);
    const compareOrders  = this.sliceOrdersByBuckets(compBuckets);
    const inRangeSessions = this.sliceSessionsByBuckets(curBuckets);
    const compareSessions = this.sliceSessionsByBuckets(compBuckets);

    // Totals
    const nowTotals = this.summarizeOrders(inRangeOrders.all);
    const prevTotals= this.summarizeOrders(compareOrders.all);

    // KPIs
    this.totalOrders   = inRangeOrders.all.length;
    this.totalRevenue  = nowTotals.gross;
    this.totalCost     = nowTotals.cost;
    this.avgOrderValue = this.totalOrders ? (this.totalRevenue / this.totalOrders) : 0;

    this.totalDiscounts = nowTotals.discounts;
    this.totalReturns   = nowTotals.returns;
    this.totalShipping  = nowTotals.shipping;
    this.totalTaxes     = nowTotals.taxes;
    this.totalReturnFees= nowTotals.returnFees;
    this.netSales       = nowTotals.netSales;
    this.totalSales     = nowTotals.totalSales;

    this.revenueChange   = this.deltaPct(nowTotals.gross, prevTotals.gross);
    this.ordersChange    = this.deltaPct(this.totalOrders, compareOrders.all.length);
    this.avgOrderChange  = this.deltaPct(this.avgOrderValue, (compareOrders.all.length ? prevTotals.gross / compareOrders.all.length : 0));
    this.discountsChange = this.deltaPct(this.totalDiscounts, prevTotals.discounts);
    this.returnsChange   = this.deltaPct(this.totalReturns, prevTotals.returns);
    this.shippingChange  = this.deltaPct(this.totalShipping, prevTotals.shipping);
    this.taxChange       = this.deltaPct(this.totalTaxes, prevTotals.taxes);
    this.netSalesChange  = this.deltaPct(this.netSales, prevTotals.netSales);
    this.totalSalesChange= this.deltaPct(this.totalSales, prevTotals.totalSales);

    this.sessions = inRangeSessions;
    this.sessionsChange = this.deltaPct(inRangeSessions, compareSessions);
    this.conversionRate = this.sessions ? +( (this.totalOrders / this.sessions) * 100 ).toFixed(2) : 0;
    const prevConv = compareSessions ? (compareOrders.all.length / compareSessions) * 100 : 0;
    this.conversionChange = this.deltaPct(this.conversionRate, prevConv);

    const nowCust  = this.customersInOrders(inRangeOrders.all);
    const prevCust = this.customersInOrders(compareOrders.all);
    this.activeCustomers = nowCust.length;
    const nowReturning  = nowCust.filter(c => (c.orderCount ?? 0) > 1).length;
    const prevReturning = prevCust.filter(c => (c.orderCount ?? 0) > 1).length;
    this.repeatCustomerRate = nowCust.length ? (nowReturning / nowCust.length) * 100 : 0;
    const prevRepeatRate = prevCust.length ? (prevReturning / prevCust.length) * 100 : 0;
    this.repeatRateChange = this.deltaPct(this.repeatCustomerRate, prevRepeatRate);

    this.topCity = this.computeTopCity(nowCust);
    this.computeTopProducts(inRangeOrders.all);

    // Charts
    this.updateOverviewChart(curBuckets, inRangeOrders.bucketRevenue, inRangeOrders.bucketOrders,
                             compBuckets, compareOrders.bucketRevenue, compareOrders.bucketOrders);
    this.updateAOVChart(curBuckets, inRangeOrders.bucketRevenue, inRangeOrders.bucketOrders,
                        compBuckets, compareOrders.bucketRevenue, compareOrders.bucketOrders);
    this.updateSparklines(curBuckets, inRangeOrders.bucketRevenue, inRangeOrders.bucketOrders);
    this.updateSalesChannel(inRangeOrders.all);

    // Advanced
    this.buildCohorts(12);
    this.buildRFM();
    this.buildHeatmap(this.buildDateArray(this.startDate(), this.endDate()), inRangeOrders.all);

    this.computeWeekdayPerformance(inRangeOrders.all);
    this.computeHourAov(inRangeOrders.all);
    this.computeCohortLtv();
    
    // Calculate manufacturer-specific KPIs
    this.calculateManufacturerKPIs();
    
    // Calculate WIP Status and Process Pipeline Load
    this.calculateWIPStatus();
    this.calculateProcessPipelineLoad();
    this.updateWIPStatusPieChart();
    this.calculateKarigarLoad();
    this.calculateDelayedAndDueJobs();
  }
  
  private calculateDelayedAndDueJobs(): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const threeDaysLater = new Date(today);
    threeDaysLater.setDate(today.getDate() + 3);
    threeDaysLater.setHours(23, 59, 59, 999);
    
    // Filter active job slips
    const activeJobSlips = this.allJobSlips.filter(js => {
      const isActive = js.status !== 'Completed' && js.status !== 'Draft';
      return isActive && js.targetDueDate && js.pendingQty > 0;
    });
    
    this.delayedJobs = [];
    this.dueNext3DaysJobs = [];
    
    activeJobSlips.forEach(js => {
      let dueDate: Date;
      if (js.targetDueDate.toDate && typeof js.targetDueDate.toDate === 'function') {
        dueDate = js.targetDueDate.toDate();
      } else if (js.targetDueDate instanceof Date) {
        dueDate = js.targetDueDate;
      } else if (js.targetDueDate.seconds) {
        dueDate = new Date(js.targetDueDate.seconds * 1000);
      } else {
        dueDate = new Date(js.targetDueDate);
      }
      dueDate.setHours(0, 0, 0, 0);
      
      const daysDiff = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      
      // Get karigar phone number - first try karigarLoadData, then karigars array
      let karigarPhone = '';
      const karigarLoad = this.karigarLoadData.find(k => k.karigarId === js.karigarId);
      if (karigarLoad?.phone) {
        karigarPhone = karigarLoad.phone;
      } else {
        const karigar = this.karigars.find(k => k.id === js.karigarId);
        karigarPhone = karigar?.mobileNumber || karigar?.phone || '';
      }
      
      if (dueDate < today && js.pendingQty > 0) {
        // Delayed
        this.delayedJobs.push({
          ...js,
          daysDelayed: Math.abs(daysDiff),
          dueDate: dueDate,
          karigarPhone: karigarPhone
        });
      } else if (dueDate >= today && dueDate <= threeDaysLater && js.pendingQty > 0) {
        // Due in next 3 days
        this.dueNext3DaysJobs.push({
          ...js,
          daysUntilDue: daysDiff,
          dueDate: dueDate,
          karigarPhone: karigarPhone
        });
      }
    });
    
    // Sort delayed by most delayed first
    this.delayedJobs.sort((a, b) => b.daysDelayed - a.daysDelayed);
    
    // Sort due next 3 days by soonest first
    this.dueNext3DaysJobs.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  }
  
  getProgressPercentage(issued: number, received: number): number {
    if (!issued || issued === 0) return 0;
    return (received / issued) * 100;
  }
  
  getDaysUntilDue(dueDate: any): number {
    if (!dueDate) return 0;
    let d: Date;
    if (dueDate.toDate && typeof dueDate.toDate === 'function') {
      d = dueDate.toDate();
    } else if (dueDate instanceof Date) {
      d = dueDate;
    } else if (dueDate.seconds) {
      d = new Date(dueDate.seconds * 1000);
    } else {
      d = new Date(dueDate);
    }
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    
    return Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }
  
  navigateToJobSlipView(jobSlipId: string): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/view/${jobSlipId}`]);
  }
  
  callKarigar(phoneNumber: string): void {
    if (phoneNumber && phoneNumber.trim()) {
      // Remove any non-digit characters except +
      const cleanPhone = phoneNumber.replace(/[^\d+]/g, '');
      window.location.href = `tel:${cleanPhone}`;
    } else {
      this.toast.show('Phone number not available', 'error');
    }
  }
  
  private calculateKarigarLoad(): void {
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    
    // Filter active job slips in date range
    const activeJobSlips = this.allJobSlips.filter(js => {
      const jsDate = js.jobSlipDate;
      const inRange = jsDate && jsDate >= start && jsDate <= end;
      const isActive = js.status !== 'Completed' && js.status !== 'Draft';
      return inRange && isActive && js.karigarId;
    });
    
    // Group by karigar
    const karigarMap = new Map<string, {
      karigarId: string;
      karigarName: string;
      process: string;
      activeJobs: number;
      wipQty: number;
      delayed: number;
      phone?: string;
      jobSlips: any[];
    }>();
    
    // Initialize from karigars list
    this.karigars.forEach(k => {
      karigarMap.set(k.id, {
        karigarId: k.id,
        karigarName: k.fullName || k.name || 'Unknown',
        process: k.primaryProcess || 'Stitching',
        activeJobs: 0,
        wipQty: 0,
        delayed: 0,
        phone: k.mobileNumber || k.phone,
        jobSlips: []
      });
    });
    
    // Calculate stats for each karigar
    activeJobSlips.forEach(js => {
      const karigarId = js.karigarId;
      if (!karigarId) return;
      
      let karigar = karigarMap.get(karigarId);
      if (!karigar) {
        // If karigar not in list, create entry
        karigar = {
          karigarId: karigarId,
          karigarName: js.karigarName || 'Unknown',
          process: js.process || 'Stitching',
          activeJobs: 0,
          wipQty: 0,
          delayed: 0,
          jobSlips: []
        };
        karigarMap.set(karigarId, karigar);
      }
      
      karigar.activeJobs++;
      karigar.wipQty += js.pendingQty || 0;
      karigar.jobSlips.push(js);
      
      // Check if delayed
      if (js.targetDueDate) {
        let dueDate: Date;
        if (js.targetDueDate.toDate && typeof js.targetDueDate.toDate === 'function') {
          dueDate = js.targetDueDate.toDate();
        } else if (js.targetDueDate instanceof Date) {
          dueDate = js.targetDueDate;
        } else if (js.targetDueDate.seconds) {
          dueDate = new Date(js.targetDueDate.seconds * 1000);
        } else {
          dueDate = new Date(js.targetDueDate);
        }
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        dueDate.setHours(0, 0, 0, 0);
        if (dueDate < today && (js.pendingQty || 0) > 0) {
          karigar.delayed += js.pendingQty || 0;
        }
      }
    });
    
    // Convert to array and add capacity
    this.karigarLoadData = Array.from(karigarMap.values()).map(k => {
      // Get capacity from karigar data or use default
      const karigar = this.karigars.find(kg => kg.id === k.karigarId);
      const capacity = karigar?.capacity || (k.process === 'Stitching' ? 100 : 
                                            k.process === 'Embroidery' ? 50 :
                                            k.process === 'Handwork' ? 40 :
                                            k.process === 'Finishing' ? 200 : 100);
      
      return {
        ...k,
        capacity: capacity
      };
    }).filter(k => k.activeJobs > 0); // Only show karigars with active jobs
    
    // Sort by WIP Qty descending
    this.karigarLoadData.sort((a, b) => b.wipQty - a.wipQty);
    
    // Auto-select first karigar if none selected
    if (this.karigarLoadData.length > 0 && !this.selectedKarigar) {
      this.selectKarigar(this.karigarLoadData[0]);
    }
  }
  
  selectKarigar(karigarData: any): void {
    this.selectedKarigar = {
      ...karigarData,
      activeJobSlips: this.allJobSlips.filter(js => {
        const start = new Date(this.startDate());
        const end = new Date(this.endDate());
        end.setHours(23, 59, 59, 999);
        const jsDate = js.jobSlipDate;
        const inRange = jsDate && jsDate >= start && jsDate <= end;
        const isActive = js.status !== 'Completed' && js.status !== 'Draft';
        return js.karigarId === karigarData.karigarId && inRange && isActive;
      })
    };
  }
  
  closeKarigarDetail(): void {
    this.selectedKarigar = null;
  }
  
  openFullKhataLedger(karigarId: string): void {
    this.router.navigate([`/stores/${this.storeId}/karigar-khata`], {
      queryParams: { karigarId: karigarId }
    });
  }
  
  getKarigarWipQtyClass(wipQty: number, capacity: number): string {
    if (wipQty > capacity) return 'text-danger';
    if (wipQty > capacity * 0.8) return 'text-warning';
    return '';
  }
  
  getFormattedDate(date: any): string {
    if (!date) return '—';
    try {
      if (date.toDate && typeof date.toDate === 'function') {
        return new Date(date.toDate()).toISOString().split('T')[0];
      }
      if (date instanceof Date) {
        return date.toISOString().split('T')[0];
      }
      if (date.seconds) {
        return new Date(date.seconds * 1000).toISOString().split('T')[0];
      }
    } catch (e) {
      console.error('Date formatting error:', e);
    }
    return '—';
  }
  
  private updateWIPStatusPieChart(): void {
    const statusLabels = ['Draft', 'Issued', 'In Progress', 'Partially Received', 'Delayed', 'Completed'];
    const statusColors = [
      '#94a3b8', // Draft - Gray
      '#3b82f6', // Issued - Blue
      '#f59e0b', // In Progress - Amber
      '#10b981', // Partially Received - Green
      '#ef4444', // Delayed - Red
      '#22c55e'  // Completed - Green (darker)
    ];
    
    const data = statusLabels.map(label => this.wipStatusCounts[label] || 0);
    const hasData = data.some(val => val > 0);
    
    if (hasData) {
      this.wipStatusPieData = {
        labels: statusLabels,
        datasets: [{
          data: data,
          backgroundColor: statusColors,
          borderColor: '#ffffff',
          borderWidth: 2
        }]
      };
    } else {
      this.wipStatusPieData = {
        labels: ['No Data'],
        datasets: [{
          data: [1],
          backgroundColor: ['#e5e7eb'],
          borderColor: '#ffffff',
          borderWidth: 2
        }]
      };
    }
  }
  
  private calculateWIPStatus(): void {
    // Reset counts
    this.wipStatusCounts = {
      'Draft': 0,
      'Issued': 0,
      'In Progress': 0,
      'Partially Received': 0,
      'Delayed': 0,
      'Completed': 0
    };
    
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    
    // Filter job slips in date range
    const jobSlipsInRange = this.allJobSlips.filter(js => {
      const jsDate = js.jobSlipDate;
      return jsDate && jsDate >= start && jsDate <= end;
    });
    
    jobSlipsInRange.forEach(js => {
      const status = js.status || 'Draft';
      if (this.wipStatusCounts.hasOwnProperty(status)) {
        this.wipStatusCounts[status]++;
      } else {
        // For any other status, count as Draft
        this.wipStatusCounts['Draft']++;
      }
    });
  }
  
  private calculateProcessPipelineLoad(): void {
    // Reset loads
    this.processPipelineLoad = {
      'Cutting': 0,
      'Stitching': 0,
      'Embroidery': 0,
      'Handwork': 0,
      'Finishing': 0,
      'Packing': 0
    };
    
    const start = new Date(this.startDate());
    const end = new Date(this.endDate());
    end.setHours(23, 59, 59, 999);
    
    // Filter active job slips (not completed)
    const activeJobSlips = this.allJobSlips.filter(js => {
      const jsDate = js.jobSlipDate;
      const inRange = jsDate && jsDate >= start && jsDate <= end;
      const isActive = js.status !== 'Completed';
      return inRange && isActive;
    });
    
    // Count pending quantities by process
    activeJobSlips.forEach(js => {
      const process = js.process || 'Stitching';
      const pendingQty = js.pendingQty || 0;
      
      if (this.processPipelineLoad.hasOwnProperty(process)) {
        this.processPipelineLoad[process] += pendingQty;
      } else {
        // If process not in list, add to Stitching
        this.processPipelineLoad['Stitching'] += pendingQty;
      }
    });
    
    // Find max load for percentage calculation
    this.maxProcessLoad = Math.max(...Object.values(this.processPipelineLoad), 1);
  }
  
  getProcessLoadPercentage(process: string): number {
    const load = this.processPipelineLoad[process] || 0;
    return this.maxProcessLoad > 0 ? (load / this.maxProcessLoad) * 100 : 0;
  }

  private sliceOrdersByBuckets(buckets: {start:Date; end:Date; key:string}[]) {
    const bucketRevenue = new Array(buckets.length).fill(0);
    const bucketOrders  = new Array(buckets.length).fill(0);
    const all: OrderDoc[] = [];

    this.allOrders.forEach(o => {
      const d = o.createdAt as Date;
      for (let i=0;i<buckets.length;i++) {
        const b = buckets[i];
        if (d >= b.start && d <= b.end) {
          all.push(o);
          bucketRevenue[i] += this.orderRevenue(o);
          bucketOrders[i]  += 1;
          break;
        }
      }
    });
    return { all, bucketRevenue, bucketOrders };
  }

  private sliceSessionsByBuckets(buckets: {start:Date; end:Date}[]) {
    if (!this.allSessions.length) return 0;
    let total = 0;
    this.allSessions.forEach(s => {
      const d = this.normalizeTimestamp(s.createdAt);
      if (!d) return;
      for (let i=0;i<buckets.length;i++) {
        const b = buckets[i];
        if (d >= b.start && d <= b.end) { total++; break; }
      }
    });
    return total;
  }

  private key(d: Date) { return d.toISOString().slice(0,10); }
  private ym(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }

  /* ------------------------------ Summaries ------------------------------- */
private summarizeOrders(list: OrderDoc[]) {
  // If subtotal exists, use it as gross; else sum item totals
  const gross = list.reduce((s,o)=> s + (o.subtotal ?? this.orderRevenue(o)), 0);
  
  // Net should reflect actual total after all deductions
  const netSales = list.reduce((s,o)=> s + (o.total ?? this.orderRevenue(o)), 0);

  // Now compute other components safely
  const discounts  = list.reduce((s,o)=> s + (o.discounts || 0), 0);
  const returns    = list.reduce((s,o)=> s + (o.returns || 0), 0);
  const shipping   = list.reduce((s,o)=> s + (o.shipping || 0), 0);
  const taxes      = list.reduce((s,o)=> s + (o.taxes || 0), 0);
  const returnFees = list.reduce((s,o)=> s + (o.returnFees || 0), 0);
  const cost       = list.reduce((s,o)=> s + (o.cost || 0), 0);

  // Total = net sales + shipping + taxes - return fees
  const totalSales = netSales + shipping - returnFees + taxes;

  return { gross, discounts, returns, shipping, taxes, returnFees, netSales, totalSales, cost };
}


  private deltaPct(now: number, prev: number) { if (!prev) return 0; return +(((now - prev) / prev) * 100).toFixed(1); }

  private customersInOrders(orders: OrderDoc[]) {
    const cids = new Set<string>();
    orders.forEach(o => o.customerId && cids.add(o.customerId));
    return this.allCustomers.filter(c => c.id && cids.has(c.id));
  }
  private computeTopCity(customers: CustomerDoc[]) {
    const cityMap: Record<string, number> = {};
    customers.forEach(c => { if (c.city) cityMap[c.city] = (cityMap[c.city] || 0) + 1; });
    return Object.keys(cityMap).sort((a,b)=> (cityMap[b]-cityMap[a]))[0] || '—';
  }


private computeTopProducts(inRange: OrderDoc[]) {
  const revenueByProduct: Record<string, number> = {};
  const quantityByProduct: Record<string, number> = {};

  // 1️⃣ Gather product-wise revenue & quantities from orders
  inRange.forEach(o => {
    // if order has detailed items
    if (Array.isArray(o.items) && o.items.length) {
      o.items.forEach(it => {
        const pid = it.productId?.trim();
        if (!pid) return;
        const itemRevenue = this.itemRevenue(it);
        const itemQty = this.num(it.qty, 1);

        revenueByProduct[pid] = (revenueByProduct[pid] || 0) + itemRevenue;
        quantityByProduct[pid] = (quantityByProduct[pid] || 0) + itemQty;
      });
    }
    // fallback for old/flat order schema
    else if ((o as any).productId) {
      const pid = (o as any).productId.trim();
      const orderTotal = this.num(o.total || o.subtotal);
      revenueByProduct[pid] = (revenueByProduct[pid] || 0) + orderTotal;
      quantityByProduct[pid] = (quantityByProduct[pid] || 0) + 1;
    }
  });

  // 2️⃣ Fallback if no order data — use product collection’s totalSold
  let arr = Object.keys(revenueByProduct).map(id => {
    const prod = this.allProducts.find(p => p.id === id);
    return {
      id,
      name: prod?.name ?? 'Unknown Product',
      photo: prod?.photos?.[0] ?? 'assets/no-image.png',
      revenue: revenueByProduct[id],
      qty: quantityByProduct[id] || 0
    };
  });

  if (!arr.length) {
    arr = this.allProducts
      .filter(p => (p.totalSold ?? 0) > 0)
      .map(p => ({
        id: p.id!,
        name: p.name ?? '—',
        photo: p.photos?.[0] ?? 'assets/no-image.png',
        revenue: (p.totalSold ?? 0) * (p.price ?? 0),
        qty: p.totalSold ?? 0
      }));
  }

  // 3️⃣ Sort & limit
  const top = arr.sort((a,b)=> b.revenue - a.revenue).slice(0, 6);
  const max = top[0]?.revenue || 1;

  // 4️⃣ Normalize & save for UI
  this.topProducts = top.map(t => ({
    ...t,
    percent: Math.max(10, Math.min(100, (t.revenue / max) * 100))
  }));
}



  /* -------------------------------- Charts -------------------------------- */
  private updateOverviewChart(
    curBuckets: {label:string}[], nowRev: number[], nowOrd: number[],
    compBuckets: {label:string}[], prevRev: number[], prevOrd: number[]
  ) {
    this.overviewLineData = {
      labels: curBuckets.map(b => b.label),
      datasets: [
        { label: 'Sales (current)', data: nowRev, borderWidth: 2, pointRadius: 0, borderColor: '#007ace' },
        { label: this.compareMode==='prevYear' ? 'Sales (prev year)' : 'Sales (prev period)',
          data: this.alignLength(prevRev, nowRev.length), borderWidth: 2, pointRadius: 0, borderDash: [6, 6], borderColor: '#9ca3af' }
      ]
    };
  }
  private updateAOVChart(
    curBuckets: {label:string}[], nowRev: number[], nowOrd: number[],
    compBuckets: {label:string}[], prevRev: number[], prevOrd: number[]
  ) {
    const aovNow = nowOrd.map((n,i)=> (n ? nowRev[i]/n : 0));
    const aovPrev = prevOrd.map((n,i)=> (n ? prevRev[i]/n : 0));
    this.aovLineData = {
      labels: curBuckets.map(b => b.label),
      datasets: [
        { label: 'AOV (current)', data: aovNow, borderColor: '#007ace', borderWidth: 2, pointRadius: 0 },
        { label: this.compareMode==='prevYear' ? 'AOV (prev year)' : 'AOV (prev period)',
          data: this.alignLength(aovPrev, aovNow.length), borderColor: '#9ca3af', borderWidth: 2, borderDash: [6,6], pointRadius: 0 }
      ]
    };
  }
  private updateSparklines(curBuckets: {label:string}[], nowRev: number[], nowOrd: number[]) {
    this.kpiSparklines['revenue'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: nowRev, borderColor: '#10B981', pointRadius: 0, borderWidth: 2 }]
    };
    this.kpiSparklines['orders'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: nowOrd, borderColor: '#3B82F6', pointRadius: 0, borderWidth: 2 }]
    };
    // A simple momentum sparkline: % change vs previous bucket
    const pct = nowOrd.map((v, i, arr) => {
      const prev = i ? arr[i-1] : v;
      return prev ? +(((v - prev)/Math.max(prev,1))*100).toFixed(1) : 0;
    });
    this.kpiSparklines['returns'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: pct, borderColor: '#7C3AED', pointRadius: 0, borderWidth: 2 }]
    };
  }
  private alignLength<T>(arr: T[], len: number): T[] {
    if (arr.length === len) return arr;
    if (arr.length > len) return arr.slice(-len);
    const pad = new Array(len - arr.length).fill(0 as any);
    return [...pad, ...arr];
  }

  private updateSalesChannel(curr: OrderDoc[]) {
    const map: Record<string, number> = {};
    curr.forEach(o => {
      const ch = (o.channel || 'Online Store').trim();
      map[ch] = (map[ch] || 0) + this.orderRevenue(o);
    });
    const labels = Object.keys(map).length ? Object.keys(map) : ['Online Store'];
    const data = labels.map(l => map[l] ?? 0);
    this.salesChannelDoughnutData = {
      labels,
      datasets: [{ data, backgroundColor: ['#007ace','#10B981','#F59E0B','#EF4444','#6366F1','#06B6D4'].slice(0,labels.length) }]
    };
  }

  /* =============================== Cohorts ================================ */
  private buildCohorts(monthsBack = 12) {
    const end = new Date(); end.setDate(1);
    const months: string[] = [];
    const m = new Date(end);
    for (let i=0;i<monthsBack;i++) {
      months.unshift(`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}`);
      m.setMonth(m.getMonth()-1);
    }
    this.cohortMonths = months;

    const byCustomer: Record<string, OrderDoc[]> = {};
    this.allOrders.forEach(o => {
      const cid = o.customerId || '—';
      byCustomer[cid] ??= [];
      byCustomer[cid].push(o);
    });
    this.ordersByCustomer = byCustomer;

    const firstMonth: Record<string, string> = {};
    Object.keys(byCustomer).forEach(cid => {
      const first = byCustomer[cid].map(x => x.createdAt as Date).sort((a,b)=>a.getTime()-b.getTime())[0];
      if (first) firstMonth[cid] = this.ym(first);
    });
    this.cohortFirstMonth = firstMonth;

    const rows: CohortRow[] = [];
    months.forEach((cohortYM) => {
      const cohortCustomers = Object.keys(firstMonth).filter(cid => firstMonth[cid] === cohortYM);
      const size = cohortCustomers.length;
      if (!size) { rows.push({ cohort: cohortYM, size: 0, retention: new Array(months.length).fill(0) }); return; }
      const retention: number[] = months.map((ym) => {
        const retained = cohortCustomers.filter(cid => (byCustomer[cid] || []).some(o => this.ym(o.createdAt as Date) === ym)).length;
        return +((retained / size) * 100).toFixed(0);
      });
      rows.push({ cohort: cohortYM, size, retention });
    });
    this.cohortRows = rows;
  }

  /* ================================ R F M ================================= */
  private buildRFM() {
    const custMap: Record<string, { last: Date; cnt: number; rev: number }> = {};
    this.allOrders.forEach(o => {
      const cid = o.customerId || '—';
      const d = o.createdAt as Date;
      const rev = this.orderRevenue(o);
      const rec = custMap[cid];
      if (!rec) custMap[cid] = { last: d, cnt: 1, rev };
      else { if (d > rec.last) rec.last = d; rec.cnt += 1; rec.rev += rev; }
    });

    const today = new Date();
    const data = Object.keys(custMap).map(cid => {
      const rDays = Math.max(1, Math.ceil((today.getTime() - custMap[cid].last.getTime())/(24*60*60*1000)));
      return { cid, recencyDays: rDays, frequency: custMap[cid].cnt, monetary: custMap[cid].rev };
    });
    if (!data.length) { this.rfmSegments = []; this.rfmTotals = { customers: 0, revenue: 0 }; return; }

    const score = (arr: number[], v: number, reverse=false) => {
      const sorted = [...arr].sort((a,b)=> a-b);
      const q = (p: number) => sorted[Math.min(sorted.length-1, Math.floor(p * sorted.length))];
      const q20=q(0.2), q40=q(0.4), q60=q(0.6), q80=q(0.8);
      const s = (x:number) => x<=q20?1:x<=q40?2:x<=q60?3:x<=q80?4:5;
      const sr = (x:number)=> 6 - s(x);
      return reverse ? sr(v) : s(v);
    };

    const recArr = data.map(d=>d.recencyDays);
    const freArr = data.map(d=>d.frequency);
    const monArr = data.map(d=>d.monetary);

    const scored = data.map(d => {
      const R = score(recArr, d.recencyDays, true);
      const F = score(freArr, d.frequency, false);
      const M = score(monArr, d.monetary, false);
      const key = `${R}${F}${M}`;
      return { ...d, R, F, M, key };
    });

    const segmentName = (R:number,F:number,M:number) => {
      const sum = R+F+M;
      if (R>=4 && F>=4 && M>=4) return 'Champions';
      if (R>=4 && F>=3) return 'Loyal';
      if (R>=3 && M>=4) return 'Big Spenders';
      if (R<=2 && F>=4) return 'At Risk';
      if (R<=2 && F<=2 && M<=2) return 'Hibernating';
      if (R>=3 && F<=2) return 'New Customers';
      return sum>=9 ? 'Potential Loyalist' : 'Others';
    };

    const segMap: Record<string, RFMSegment> = {};
    let totalRev = 0;
    scored.forEach(s => {
      const name = segmentName(s.R, s.F, s.M);
      segMap[name] ??= { key: name, name, count: 0, revenue: 0 };
      segMap[name].count++;
      segMap[name].revenue += s.monetary;
      totalRev += s.monetary;
    });

    this.rfmSegments = Object.values(segMap).sort((a,b)=> b.revenue - a.revenue);
    this.rfmTotals = { customers: scored.length, revenue: totalRev };
  }

  /* ============================ Heatmap (7x24) ============================ */
  private buildHeatmap(_curDates: string[], inRangeOrders: OrderDoc[]) {
    const rows = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const cols = [...Array(24)].map((_,i)=> i);
    const matrix = rows.map(()=> cols.map(()=> 0));
    let max = 0, total = 0;
    inRangeOrders.forEach(o => {
      const d = o.createdAt as Date;
      const r = d.getDay();
      const c = d.getHours();
      matrix[r][c] += 1;
      total++; if (matrix[r][c] > max) max = matrix[r][c];
    });
    this.heatmap = { matrix, max, total, cols, rows };
  }

  /* =================== Weekday performance & Hour AOV =================== */
  private computeWeekdayPerformance(inRangeOrders: OrderDoc[]) {
    const names = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const map: Record<number, { o:number; r:number }> = { 0:{o:0,r:0},1:{o:0,r:0},2:{o:0,r:0},3:{o:0,r:0},4:{o:0,r:0},5:{o:0,r:0},6:{o:0,r:0} };
    let totalOrders = 0;
    inRangeOrders.forEach(o => {
      const d = (o.createdAt as Date).getDay(); // 0 Sun .. 6 Sat
      const idx = (d + 6) % 7; // 0 Mon .. 6 Sun
      map[idx].o += 1;
      const revenue = this.orderRevenue(o);
      map[idx].r += revenue;
      totalOrders++;
    });
    this.weekdayPerf = Object.keys(map).map(k => {
      const i = Number(k);
      const o = map[i].o, r = map[i].r;
      return { dow: names[i], orders: o, revenue: r, aov: o ? r/o : 0, share: totalOrders ? (o/totalOrders*100) : 0 };
    });
  }
  private computeHourAov(inRangeOrders: OrderDoc[]) {
    const hours = [...Array(24)].map((_,i)=> i);
    const rev = hours.map(()=>0); const cnt = hours.map(()=>0);
    inRangeOrders.forEach(o => { 
        const h = (o.createdAt as Date).getHours(); 
        const revenue = this.orderRevenue(o);
        rev[h] += revenue; 
        cnt[h] += 1; 
    });
    const aov = hours.map(h => cnt[h] ? rev[h]/cnt[h] : 0);
    this.hourAovLineData = { labels: hours.map(h => `${h}:00`), datasets: [{ data: aov, borderColor: '#007ace', borderWidth: 2, pointRadius: 0, label: 'AOV by hour' }] };
  }

  /* ============================== Cohort LTV ============================== */
  private computeCohortLtv() {
    const labels: string[] = []; const ltv: number[] = [];
    this.cohortMonths.forEach(cohortYM => {
      const cohortCustomers = Object.keys(this.cohortFirstMonth).filter(cid => this.cohortFirstMonth[cid] === cohortYM);
      const size = cohortCustomers.length || 0;
      if (!size) { labels.push(cohortYM); ltv.push(0); return; }
      let revenue = 0;
      cohortCustomers.forEach(cid => (this.ordersByCustomer[cid] || []).forEach(o => {
        revenue += this.orderRevenue(o);
      }));
      labels.push(cohortYM); ltv.push(revenue / size);
    });
    this.cohortLtvData = { labels, datasets: [{ data: ltv, label: 'Avg LTV', backgroundColor: '#3371ff' }] };
  }

  /* ==================== Date Picker (existing UX retained) ==================== */
  public toggleDatePicker() {
    this.dateRangeOpen = !this.dateRangeOpen;
    if (this.dateRangeOpen) {
      this.tempStartStr = this.startDate();
      this.tempEndStr = this.endDate();
      this.panelMonth = this.tempStartStr ? new Date(this.tempStartStr) : new Date();
      this.buildCalendars();
      setTimeout(() => {
        const onDocClick = (ev: any) => {
          const pop = document.querySelector('.daterange-popover');
          const button = document.querySelector('.filter-button');
          if (pop && !pop.contains(ev.target) && button && !button.contains(ev.target)) {
            document.removeEventListener('click', onDocClick);
            this.cancelDatePicker();
          }
        };
        document.addEventListener('click', onDocClick);
      });
    }
  }
  public cancelDatePicker() { this.dateRangeOpen = false; this.previewPreset = null; }
  public applyDatePicker() {
    if (!this.tempStartStr || !this.tempEndStr) return;
    const s = new Date(this.tempStartStr);
    const e = new Date(this.tempEndStr);
    if (s > e) { const t = this.tempStartStr; this.tempStartStr = this.tempEndStr; this.tempEndStr = t; }
    this.startDate.set(this.tempStartStr);
    this.endDate.set(this.tempEndStr);
    this.recompute();
    this.dateRangeOpen = false; this.previewPreset = null;
  }
  public applyPresetAndPreview(code: any) {
    this.previewPreset = code;
    const now = new Date();
    const toISO = (d: Date) => d.toISOString().slice(0, 10);
    let s = new Date(now), e = new Date(now);
    switch (code) {
      case 'today': break;
      case 'yesterday': s.setDate(s.getDate() - 1); e.setDate(e.getDate() - 1); break;
      case '7d': s.setDate(s.getDate() - 6); break;
      case '30d': s.setDate(s.getDate() - 29); break;
      case '90d': s.setDate(s.getDate() - 89); break;
      case '365d': s.setDate(s.getDate() - 364); break;
      case 'lastWeek':
        const d = this.startOfISOWeek(now);
        e = new Date(d); e.setDate(d.getDate()-1);
        s = this.startOfISOWeek(e);
        break;
      case 'lastMonth': s = new Date(now.getFullYear(), now.getMonth() - 1, 1); e = new Date(now.getFullYear(), now.getMonth(), 0); break;
    }
    this.tempStartStr = toISO(s); this.tempEndStr = toISO(e); this.panelMonth = new Date(this.tempStartStr); this.buildCalendars();
  }
  public shiftPanelMonth(delta: number) { const d = new Date(this.panelMonth); d.setMonth(d.getMonth() + delta); this.panelMonth = d; this.buildCalendars(); }
  private buildCalendars() {
    const left = this.monthCells(this.panelMonth.getFullYear(), this.panelMonth.getMonth());
    const rightAnchor = new Date(this.panelMonth); rightAnchor.setMonth(rightAnchor.getMonth() + 1);
    const right = this.monthCells(rightAnchor.getFullYear(), rightAnchor.getMonth());
    this.leftMonthCells = left; this.rightMonthCells = right;
  }
  private monthCells(year: number, month0: number) {
    const first = new Date(year, month0, 1);
    const firstDow = first.getDay();
    const daysInMonth = new Date(year, month0 + 1, 0).getDate();
    const prevDays = new Date(year, month0, 0).getDate();
    const cells: { date: Date | null; inMonth: boolean }[] = [];
    for (let i = 0; i < firstDow; i++) {
      const d = new Date(year, month0 - 1, prevDays - (firstDow - 1) + i);
      cells.push({ date: d, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) { cells.push({ date: new Date(year, month0, d), inMonth: true }); }
    while (cells.length < 42) { const lastCell = cells[cells.length - 1].date!; const nd = new Date(lastCell); nd.setDate(nd.getDate() + 1); cells.push({ date: nd, inMonth: false }); }
    return cells;
  }
  public pickTempDate(d: Date) {
    if (!this.tempStartStr || (this.tempStartStr && this.tempEndStr)) {
      this.tempStartStr = d.toISOString().slice(0, 10); this.tempEndStr = '';
    } else {
      const s = new Date(this.tempStartStr);
      if (d < s) { this.tempEndStr = this.tempStartStr; this.tempStartStr = d.toISOString().slice(0, 10); }
      else { this.tempEndStr = d.toISOString().slice(0, 10); }
    }
  }
  public isSelected(d?: Date | null) {
    if (!d) return false; const iso = d.toISOString().slice(0, 10);
    return iso === this.tempStartStr || iso === this.tempEndStr;
  }
  public inTempRange(d?: Date | null) {
    if (!d || !this.tempStartStr || !this.tempEndStr) return false;
    const ms = d.getTime(); const s = new Date(this.tempStartStr).getTime(); const e = new Date(this.tempEndStr).getTime();
    return ms > Math.min(s, e) && ms < Math.max(s, e);
  }
}