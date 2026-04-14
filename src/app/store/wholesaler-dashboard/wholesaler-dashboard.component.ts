import { Component, OnInit, ViewEncapsulation, signal } from '@angular/core';
import { Firestore, collection, getDocs, doc, getDoc, query, orderBy, limit, Timestamp } from '@angular/fire/firestore';
import { CommonModule, DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { ChartData, ChartOptions } from 'chart.js';
import 'chart.js/auto';
import { BaseChartDirective } from 'ng2-charts';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { CreditManagementService } from '../credit-management/credit-management.service';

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
type ProductDoc = { id?: string; name?: string; category?: string; totalSold?: number; photos?: string[]; price?: number; costPerItem?: number }; // Added price and costPerItem to ProductDoc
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
  selector: 'app-wholesaler-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, NgClass, BaseChartDirective, RouterLink],
  templateUrl: './wholesaler-dashboard.component.html',
  styleUrls: ['./wholesaler-dashboard.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class WholesalerDashboardComponent implements OnInit {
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

  // New KPIs for second row
  totalProfit = 0; profitChange = 0;
  totalInvoices = 0; invoicesChange = 0;
  totalPayments = 0; paymentsChange = 0;
  totalInvoiceDue = 0; invoiceDueChange = 0;
  totalPaymentDue = 0; paymentDueChange = 0;

  // Modal states for detailed views
  showProfitModal = false;
  showInvoicesModal = false;
  showPaymentsModal = false;
  showDuesModal = false;
  modalData: any[] = [];
  modalTitle = '';

  /** Job Slips / Karigar KPIs (from stores/{storeId}/jobslips). */
  jobSlipsLoading = false;
  activeJobsCount = 0;
  totalWipQty = 0;
  completedQty = 0;
  totalJobSlipsCount = 0;
  totalIssuedQty = 0;
  activeJobsPercent = 0;
  wipQtyPercent = 0;
  completedQtyPercent = 0;
  allJobSlips: any[] = [];
  karigars: any[] = [];
  wipStatusCounts: Record<string, number> = {
    'Draft': 0, 'Issued': 0, 'In Progress': 0, 'Partially Received': 0, 'Delayed': 0, 'Completed': 0
  };
  processPipelineLoad: Record<string, number> = {
    'Cutting': 0, 'Stitching': 0, 'Embroidery': 0, 'Handwork': 0, 'Finishing': 0, 'Packing': 0
  };
  maxProcessLoad = 0;
  wipStatusPieData: ChartData<'pie'> = { labels: [], datasets: [] };
  wipStatusPieOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: {
      legend: { position: 'right' as const, labels: { boxWidth: 12, font: { size: 12 }, padding: 12 } },
      tooltip: {
        callbacks: {
          label: (context: any) => {
            const label = context.label || '';
            const value = context.parsed || 0;
            const total = (context.dataset?.data as number[])?.reduce((a, b) => a + b, 0) || 1;
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
            return `${label}: ${value} (${percentage}%)`;
          }
        }
      }
    }
  };
  karigarLoadData: Array<{
    karigarId: string; karigarName: string; process: string; activeJobs: number;
    wipQty: number; capacity: number; delayed: number; phone?: string; activeJobSlips?: any[];
  }> = [];
  selectedKarigar: any | null = null;
  jobsTab: 'dueNext3Days' | 'delayed' = 'dueNext3Days';
  delayedJobs: any[] = [];
  dueNext3DaysJobs: any[] = [];

  /** Credit Management KPI (expandable with 4 sub-KPIs). */
  creditManagementExpanded = false;
  totalCreditLimit = 0;
  creditUtilized = 0;
  availableCredit = 0;
  creditOverdue = 0;
  get creditUtilizationPercent(): number {
    return this.totalCreditLimit > 0 ? Math.min(100, (this.creditUtilized / this.totalCreditLimit) * 100) : 0;
  }
  get availableCreditPercent(): number {
    return this.totalCreditLimit > 0 ? Math.min(100, (this.availableCredit / this.totalCreditLimit) * 100) : 0;
  }
  get overduePercent(): number {
    return this.totalCreditLimit > 0 ? Math.min(100, (this.creditOverdue / this.totalCreditLimit) * 100) : 0;
  }

  toggleCreditManagement(): void {
    this.creditManagementExpanded = !this.creditManagementExpanded;
  }

  /** Load credit management KPIs from creditAccounts (CreditManagementService). */
  private async loadCreditManagementMetrics(): Promise<void> {
    try {
      const accounts = await this.creditService.getCreditAccounts(this.storeId);
      this.totalCreditLimit = accounts.reduce((s, a) => s + (a.limitInr || 0), 0);
      this.creditUtilized = accounts.reduce((s, a) => s + (a.outstandingAmount || 0), 0);
      this.availableCredit = accounts.reduce(
        (s, a) => s + Math.max(0, (a.limitInr || 0) - (a.outstandingAmount || 0)),
        0
      );
      this.creditOverdue = await this.getTotalOverdueFromTransactions(accounts);
    } catch {
      this.totalCreditLimit = 0;
      this.creditUtilized = 0;
      this.availableCredit = 0;
      this.creditOverdue = 0;
    }
  }

  /** Sum of overdue/unpaid credit_sale amounts for given accounts (for dashboard KPI). */
  private async getTotalOverdueFromTransactions(
    accounts: { id: string; outstandingAmount?: number }[]
  ): Promise<number> {
    try {
      let total = 0;
      for (const acc of accounts) {
        if ((acc.outstandingAmount || 0) <= 0) continue;
        const txns = await this.creditService.getTransactionsForAccount(
          this.storeId,
          acc.id,
          200
        );
        const overdue = txns.filter(
          (t) =>
            t.type === 'credit_sale' &&
            (t.status === 'overdue' || t.status === 'unpaid')
        );
        total += overdue.reduce((s, t) => s + (t.amount || 0), 0);
      }
      return total;
    } catch {
      return 0;
    }
  }

  /* -------------------------------- Charts -------------------------------- */
  public overviewLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public kpiSparklines: Record<string, ChartData<'line'>> = {};
  public salesChannelDoughnutData: ChartData<'doughnut'> = { labels: [], datasets: [] };
  public aovLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public hourAovLineData: ChartData<'line'> = { labels: [], datasets: [] };
  public cohortLtvData: ChartData<'bar'> = { labels: [], datasets: [] };

  public get overviewLineOptions(): ChartOptions {
    const symbol = this.curSymbol;
    return {
      responsive: true, maintainAspectRatio: false,
      plugins: { 
        legend: { position:'bottom', labels: { boxWidth: 10, font: { size: 11 } } },
        tooltip: {
          enabled: true,
          mode: 'index',
          intersect: false,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          padding: 12,
          titleColor: '#ffffff',
          bodyColor: '#ffffff',
          borderColor: 'rgba(255, 255, 255, 0.1)',
          borderWidth: 1,
          displayColors: true,
          callbacks: {
            title: (items: any[]) => {
              return items[0]?.label || '';
            },
            label: (context: any) => {
              const value = context.parsed.y || 0;
              return `${context.dataset.label || 'Sales'}: ${symbol}${value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
            }
          }
        } as any
      },
      elements: { 
        line: { tension: 0.35 },
        point: { 
          radius: 0, 
          hoverRadius: 6, 
          hoverBorderWidth: 2
        }
      },
      scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } },
      interaction: { mode: 'index', intersect: false }
    };
  }
  public sparklineOptions: ChartOptions = {
    responsive:true,
    plugins:{ legend:{ display:false }, tooltip: {enabled:false} },
    elements:{ line:{ tension:0.35 } }, scales:{ x:{ display:false }, y:{ display:false } }
  };
  public doughnutOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { position: 'right' as const, labels: { boxWidth: 10, font: { size: 11 } } } }
  };
  public get channelDoughnutOptions(): ChartOptions {
    return {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context: any) => {
              const total = (context.dataset?.data as number[])?.reduce((a: number, b: number) => a + b, 0) || 1;
              const value = context.parsed || 0;
              const pct = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
              return `${context.label}: ${this.curSymbol}${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (${pct}%)`;
            }
          }
        } as any
      }
    } as ChartOptions;
  }
  getChannelColor(index: number): string {
    const colors = this.salesChannelDoughnutData?.datasets?.[0]?.backgroundColor;
    if (Array.isArray(colors)) return (colors[index] as string) || '#008060';
    return '#008060';
  }
  getChannelPercent(index: number): number {
    const data = this.salesChannelDoughnutData?.datasets?.[0]?.data as number[] | undefined;
    if (!data?.length) return 0;
    const total = data.reduce((a, b) => a + b, 0);
    const value = data[index] ?? 0;
    return total > 0 ? Math.round((value / total) * 100) : 0;
  }
  public get aovLineOptions(): ChartOptions {
    const symbol = this.curSymbol;
    return {
      responsive: true, maintainAspectRatio: false,
      plugins: { 
        legend: { display: false },
        tooltip: {
          enabled: true,
          mode: 'index',
          intersect: false,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          padding: 12,
          titleColor: '#ffffff',
          bodyColor: '#ffffff',
          borderColor: 'rgba(255, 255, 255, 0.1)',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            title: (items: any[]) => {
              return items[0]?.label || '';
            },
            label: (context: any) => {
              const value = context.parsed.y || 0;
              return `${context.dataset.label || 'AOV'}: ${symbol}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
          }
        } as any
      },
      elements: { 
        line: { tension: 0.35 }, 
        point: { 
          radius: 0, 
          hoverRadius: 6, 
          hoverBorderWidth: 2,
          hoverBackgroundColor: '#007ace',
          hoverBorderColor: '#ffffff'
        } 
      },
      scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } },
      interaction: { mode: 'index', intersect: false }
    };
  }
  public get hourAovOptions(): ChartOptions {
    const symbol = this.curSymbol;
    return {
      responsive: true, maintainAspectRatio: false,
      plugins: { 
        legend: { display: false },
        tooltip: {
          enabled: true,
          mode: 'index',
          intersect: false,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          padding: 12,
          titleColor: '#ffffff',
          bodyColor: '#ffffff',
          borderColor: 'rgba(255, 255, 255, 0.1)',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            title: (items: any[]) => {
              return items[0]?.label || 'Hour';
            },
            label: (context: any) => {
              const value = context.parsed.y || 0;
              return `AOV: ${symbol}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            }
          }
        } as any
      },
      elements: { 
        line: { tension: 0.25 }, 
        point: { 
          radius: 0, 
          hoverRadius: 6, 
          hoverBorderWidth: 2,
          hoverBackgroundColor: '#007ace',
          hoverBorderColor: '#ffffff'
        } 
      },
      scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } },
      interaction: { mode: 'index', intersect: false }
    };
  }
  public cohortLtvOptions: ChartOptions = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };

  /* -------------------------------- Caches -------------------------------- */
  private allOrders: OrderDoc[] = [];
  private allProducts: ProductDoc[] = [];
  private allCustomers: CustomerDoc[] = [];
  private allSessions: { createdAt?: Timestamp | any }[] = [];
  private allPurchases: any[] = []; // Cache purchases for cost calculation
  private allVendors: { id: string; name: string }[] = [];

  /** Revenue by Buyer (Top 5) + Vendor Performance section */
  revenueByBuyerView: 'value' | 'quantity' = 'value';
  topBuyersByValue: { name: string; revenue: number }[] = [];
  topBuyersByQuantity: { name: string; orders: number }[] = [];
  revenueByBuyerChartData: ChartData<'bar'> = { labels: [], datasets: [] };
  vendorPerformance: { vendorId: string; vendorName: string; revenue: number }[] = [];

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

  /* ===================== Date Range Picker State (UI) ===================== */
  public dateRangeOpen = false;
  public previewPreset: string | null = null;
  public tempStartStr = '';
  public tempEndStr   = '';
  private savedRangeBeforePicker: { start: string; end: string } | null = null;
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
    private router: Router,
    private toast: ToastService,
    private creditService: CreditManagementService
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
      await this.loadJobSlipsKpis();
      await this.loadCreditManagementMetrics();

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

    const [ordersSnap, boutiqueOrdersSnap, productsSnap, customersSnap, purchasesSnap, vendorsSnap] = await Promise.all([
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/orders`), orderBy('createdAt', 'desc'), limit(1000))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/boutiqueOrders`), orderBy('createdAt', 'desc'), limit(500))).catch(() => ({ docs: [] })),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/products`), limit(500))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/customers`), limit(1000))),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/purchases`), orderBy('createdAt', 'desc'), limit(500))).catch(() => ({ docs: [] })),
      getDocs(query(collection(this.firestore, `stores/${this.storeId}/vendors`), limit(200))).catch(() => ({ docs: [] })),
    ]);

    const regularOrders = safeDocs<OrderDoc>(ordersSnap).map(this.normalizeOrder);
    const boutiqueOrders = safeDocs<OrderDoc>(boutiqueOrdersSnap).map(this.normalizeBoutiqueOrder);
    this.allOrders = [...regularOrders, ...boutiqueOrders];
    this.allProducts = safeDocs<ProductDoc>(productsSnap);
    this.allCustomers = safeDocs<CustomerDoc>(customersSnap).map(this.normalizeCustomer);
    this.allPurchases = safeDocs<any>(purchasesSnap);
    this.allVendors = (vendorsSnap?.docs || []).map((d: any) => ({ id: d.id, name: (d.data()?.name || d.data()?.vendorName || 'Unknown').trim() || d.id }));
    this.totalProducts = this.allProducts.length;

    try {
      const sessionsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/analytics/sessions`), limit(500)));
      this.allSessions = safeDocs<{ createdAt?: any }>(sessionsSnap).map((s: { createdAt: any; }) => ({
        ...s,
        createdAt: this.normalizeTimestamp(s.createdAt)
      }));
    } catch { this.allSessions = []; }

    this.hasData = !!(this.allOrders.length || this.allSessions.length || this.allCustomers.length);
  }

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
    
    // Handle discount: can be 'discount' (singular) or 'discounts' (plural)
    const discountValue = this.num((o as any).discount ?? o.discounts);
    
    // Handle tax: can be object {total, cgst, sgst, igst} or number
    let taxValue = 0;
    if (o.taxes) {
      taxValue = this.num(o.taxes);
    } else if ((o as any).tax) {
      const taxObj = (o as any).tax;
      if (typeof taxObj === 'object' && taxObj !== null) {
        taxValue = this.num(taxObj.total ?? (taxObj.cgst || 0) + (taxObj.sgst || 0) + (taxObj.igst || 0));
      } else {
        taxValue = this.num(taxObj);
      }
    }
    
    // Handle returns: use returnTotal field (set by return service) or fallback to returns
    const returnsValue = this.num((o as any).returnTotal ?? o.returns ?? 0);
    
    const customerName = this.getOrderCustomerName(o);
    return {
      ...o,
      createdAt: created || new Date(0),
      customerName: customerName || o.customerName,
      customerId: o.customerId ?? (o as any).customerId,
      subtotal: this.num(o.subtotal),
      total: this.num(o.total),
      discounts: discountValue,
      returns: returnsValue,
      shipping: this.num(o.shipping),
      taxes: taxValue,
      returnFees: this.num(o.returnFees),
      cost: this.num(o.cost),
      items: Array.isArray(o.items) ? o.items : []
    };
  };

  /** Derive display name for order (POS/manual order saves firstName+lastName; view-order uses same). */
  private getOrderCustomerName(o: any): string {
    const first = (o.firstName ?? o.customer?.firstName ?? '').toString().trim();
    const last = (o.lastName ?? o.customer?.lastName ?? '').toString().trim();
    const full = `${first} ${last}`.trim();
    if (full) return full;
    const fromCustomer = (o.customer?.name ?? o.customerName ?? '').toString().trim();
    if (fromCustomer) return fromCustomer;
    return '';
  }
  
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

  /**
   * Calculate cost of goods sold (COGS) for an order
   * Uses FIFO: Finds most recent purchase cost for each product before order date
   */
  private orderCost(o: OrderDoc): number {
    // If order already has cost calculated, use it
    if (o.cost && o.cost > 0) {
      return o.cost;
    }

    // Otherwise calculate from order items × purchase cost (FIFO)
    const items = o.items || [];
    if (!items.length) return 0;

    const orderDate = this.normalizeTimestamp(o.createdAt);
    if (!orderDate) return 0;

    return items.reduce((totalCost, item) => {
      const productId = item.productId?.trim();
      if (!productId) return totalCost;

      // Calculate total quantity for this line item
      let totalQty = 0;
      
      // First try: direct qty field
      if (item.qty) {
        totalQty = Number(item.qty);
      }
      // Second try: quantity field (alternative naming)
      else if ((item as any).quantity) {
        totalQty = Number((item as any).quantity);
      }
      // Third try: sizes array (each size has qty)
      else if (Array.isArray((item as any).sizes)) {
        totalQty = (item as any).sizes.reduce((sum: number, size: any) => {
          const sizeQty = Number(size.qty || size.quantity || 0);
          return sum + sizeQty;
        }, 0);
      }
      // Fourth try: selectedSetSizes array (for sets)
      else if (Array.isArray((item as any).selectedSetSizes) && (item as any).selectedSetSizes.length > 0) {
        const setPieces = (item as any).selectedSetSizes.length;
        const setQty = Number(item.qty || (item as any).quantity || 1);
        totalQty = setPieces * setQty;
      }
      // Fallback: default to 1
      else {
        totalQty = 1;
      }

      if (totalQty <= 0) return totalCost;

      // Find cost per item using FIFO: Most recent purchase before order date
      const costPerItem = this.getProductCostAtDate(productId, orderDate);
      
      if (costPerItem <= 0) {
        // Fallback to product's costPerItem if no purchase found
        const product = this.allProducts.find(p => p.id === productId);
        const fallbackCost = Number(product?.costPerItem || 0);
        if (fallbackCost > 0) {
          const lineCost = fallbackCost * totalQty;
          return totalCost + lineCost;
        }
        return totalCost;
      }

      // Calculate cost for this line item: total quantity × cost per item
      const lineCost = costPerItem * totalQty;
      
      return totalCost + lineCost;
    }, 0);
  }

  /**
   * Get product cost per item at a specific date using FIFO
   * Returns the unit cost from the most recent purchase before the given date
   */
  private getProductCostAtDate(productId: string, date: Date): number {
    // Filter purchases for this product before the order date, sorted by date (newest first)
    const productPurchases = this.allPurchases
      .filter(p => {
        const purchaseDate = this.normalizeTimestamp(p.invoiceDate || p.createdAt);
        if (!purchaseDate || purchaseDate > date) return false;
        
        // Check if this purchase contains the product
        const items = p.items || [];
        return items.some((item: any) => (item.productId || '').trim() === productId.trim());
      })
      .sort((a, b) => {
        const dateA = this.normalizeTimestamp(a.invoiceDate || a.createdAt);
        const dateB = this.normalizeTimestamp(b.invoiceDate || b.createdAt);
        if (!dateA || !dateB) return 0;
        return dateB.getTime() - dateA.getTime(); // Newest first
      });

    // Get unit cost from most recent purchase
    for (const purchase of productPurchases) {
      const items = purchase.items || [];
      for (const item of items) {
        if ((item.productId || '').trim() === productId.trim()) {
          const unitCost = Number(item.unitCost || 0);
          if (unitCost > 0) {
            return unitCost;
          }
        }
      }
    }

    return 0; // No purchase found
  }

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

    // Calculate returning customer rate from actual orders data
    const nowCust  = this.customersInOrders(inRangeOrders.all);
    const prevCust = this.customersInOrders(compareOrders.all);
    this.activeCustomers = nowCust.length;
    
    // Count orders per customer from actual orders (not from customer document)
    const nowOrderCounts = this.countOrdersPerCustomer(inRangeOrders.all);
    const prevOrderCounts = this.countOrdersPerCustomer(compareOrders.all);
    
    // Returning customers = those with 2+ orders in the selected range
    const nowReturning = Object.values(nowOrderCounts).filter(count => count > 1).length;
    const prevReturning = Object.values(prevOrderCounts).filter(count => count > 1).length;
    
    this.repeatCustomerRate = Object.keys(nowOrderCounts).length ? (nowReturning / Object.keys(nowOrderCounts).length) * 100 : 0;
    const prevRepeatRate = Object.keys(prevOrderCounts).length ? (prevReturning / Object.keys(prevOrderCounts).length) * 100 : 0;
    this.repeatRateChange = this.deltaPct(this.repeatCustomerRate, prevRepeatRate);

    this.topCity = this.computeTopCity(nowCust);
    this.computeTopProducts(inRangeOrders.all);

    // New KPIs: Profit, Invoices, Payments, Dues
    this.calculateNewKPIs(inRangeOrders.all, compareOrders.all);

    // Charts
    this.updateOverviewChart(curBuckets, inRangeOrders.bucketRevenue, inRangeOrders.bucketOrders,
                             compBuckets, compareOrders.bucketRevenue, compareOrders.bucketOrders);
    this.updateAOVChart(curBuckets, inRangeOrders.bucketRevenue, inRangeOrders.bucketOrders,
                        compBuckets, compareOrders.bucketRevenue, compareOrders.bucketOrders);
    this.updateSparklines(curBuckets, inRangeOrders, compareOrders);
    this.updateSalesChannel(inRangeOrders.all);

    // Revenue by Buyer (Top 5) + Vendor Performance
    this.buildTopBuyers(inRangeOrders.all);
    this.buildVendorPerformance();
    this.updateRevenueByBuyerChart();

    // Job slips / WIP / Karigar / Due-Delayed
    this.calculateWIPStatus();
    this.calculateProcessPipelineLoad();
    this.updateWIPStatusPieChart();
    this.calculateKarigarLoad();
    this.calculateDelayedAndDueJobs();

    // Advanced
    this.buildCohorts(12);
    this.buildRFM();
    this.buildHeatmap(this.buildDateArray(this.startDate(), this.endDate()), inRangeOrders.all);

    this.computeWeekdayPerformance(inRangeOrders.all);
    this.computeHourAov(inRangeOrders.all);
    this.computeCohortLtv();
  }

  /** Load job slips and karigars; compute KPIs and populate allJobSlips for WIP/Process/Karigar/Due sections. */
  private async loadJobSlipsKpis(): Promise<void> {
    try {
      this.jobSlipsLoading = true;
      const jobSlipsRef = collection(this.firestore, `stores/${this.storeId}/jobslips`);
      const q = query(jobSlipsRef, orderBy('jobSlipDate', 'desc'));
      const snap = await getDocs(q);
      this.allJobSlips = snap.docs.map(d => this.normalizeJobSlip({ id: d.id, ...d.data() as any }));

      try {
        const karigarsSnap = await getDocs(query(collection(this.firestore, `stores/${this.storeId}/karigars`), limit(200)));
        this.karigars = karigarsSnap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      } catch { this.karigars = []; }

      const slips = this.allJobSlips;
      this.totalJobSlipsCount = slips.length;
      this.totalIssuedQty = slips.reduce((s, j) => s + (j.issuedQty || 0), 0);
      const completed = slips.filter(j => (j.status || '').toLowerCase() === 'completed');
      const active = slips.filter(j => (j.status || '').toLowerCase() !== 'completed');
      this.activeJobsCount = active.length;
      this.totalWipQty = active.reduce((s, j) => s + (j.pendingQty || 0), 0);
      this.completedQty = completed.reduce((s, j) => s + (j.receivedQty || 0), 0);
      this.activeJobsPercent = this.totalJobSlipsCount > 0 ? Math.min(100, Math.round((this.activeJobsCount / this.totalJobSlipsCount) * 100)) : 0;
      this.wipQtyPercent = this.totalIssuedQty > 0 ? Math.min(100, Math.round((this.totalWipQty / this.totalIssuedQty) * 100)) : 0;
      this.completedQtyPercent = this.totalIssuedQty > 0 ? Math.min(100, Math.round((this.completedQty / this.totalIssuedQty) * 100)) : 0;
    } catch {
      this.allJobSlips = [];
      this.karigars = [];
      this.activeJobsCount = 0;
      this.totalWipQty = 0;
      this.completedQty = 0;
      this.totalJobSlipsCount = 0;
      this.totalIssuedQty = 0;
      this.activeJobsPercent = 0;
      this.wipQtyPercent = 0;
      this.completedQtyPercent = 0;
    } finally {
      this.jobSlipsLoading = false;
    }
  }

  private normalizeJobSlip(js: any): any {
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
  }

  private calculateWIPStatus(): void {
    this.wipStatusCounts = { 'Draft': 0, 'Issued': 0, 'In Progress': 0, 'Partially Received': 0, 'Delayed': 0, 'Completed': 0 };
    const start = new Date(this.startDate()); const end = new Date(this.endDate()); end.setHours(23, 59, 59, 999);
    const inRange = this.allJobSlips.filter(js => {
      const d = js.jobSlipDate; return d && d >= start && d <= end;
    });
    inRange.forEach(js => {
      const s = js.status || 'Draft';
      if (this.wipStatusCounts.hasOwnProperty(s)) this.wipStatusCounts[s]++;
      else this.wipStatusCounts['Draft']++;
    });
  }

  private calculateProcessPipelineLoad(): void {
    this.processPipelineLoad = { 'Cutting': 0, 'Stitching': 0, 'Embroidery': 0, 'Handwork': 0, 'Finishing': 0, 'Packing': 0 };
    const start = new Date(this.startDate()); const end = new Date(this.endDate()); end.setHours(23, 59, 59, 999);
    const active = this.allJobSlips.filter(js => {
      const d = js.jobSlipDate; return d && d >= start && d <= end && js.status !== 'Completed';
    });
    active.forEach(js => {
      const process = js.process || 'Stitching';
      const qty = js.pendingQty || 0;
      if (this.processPipelineLoad.hasOwnProperty(process)) this.processPipelineLoad[process] += qty;
      else this.processPipelineLoad['Stitching'] += qty;
    });
    this.maxProcessLoad = Math.max(...Object.values(this.processPipelineLoad), 1);
  }

  getProcessLoadPercentage(process: string): number {
    const load = this.processPipelineLoad[process] || 0;
    return this.maxProcessLoad > 0 ? (load / this.maxProcessLoad) * 100 : 0;
  }

  private updateWIPStatusPieChart(): void {
    const labels = ['Draft', 'Issued', 'In Progress', 'Partially Received', 'Delayed', 'Completed'];
    const colors = ['#94a3b8', '#3b82f6', '#f59e0b', '#10b981', '#ef4444', '#22c55e'];
    const data = labels.map(l => this.wipStatusCounts[l] || 0);
    const hasData = data.some(v => v > 0);
    if (hasData) {
      this.wipStatusPieData = { labels, datasets: [{ data, backgroundColor: colors, borderColor: '#fff', borderWidth: 2 }] };
    } else {
      this.wipStatusPieData = { labels: ['No Data'], datasets: [{ data: [1], backgroundColor: ['#e5e7eb'], borderColor: '#fff', borderWidth: 2 }] };
    }
  }

  private calculateKarigarLoad(): void {
    const start = new Date(this.startDate()); const end = new Date(this.endDate()); end.setHours(23, 59, 59, 999);
    const activeSlips = this.allJobSlips.filter(js => {
      const d = js.jobSlipDate; return d && d >= start && d <= end && js.status !== 'Completed' && js.status !== 'Draft' && js.karigarId;
    });
    const map = new Map<string, { karigarId: string; karigarName: string; process: string; activeJobs: number; wipQty: number; delayed: number; phone?: string }>();
    this.karigars.forEach((k: any) => map.set(k.id, { karigarId: k.id, karigarName: k.fullName || k.name || 'Unknown', process: k.primaryProcess || 'Stitching', activeJobs: 0, wipQty: 0, delayed: 0, phone: k.mobileNumber || k.phone }));
    activeSlips.forEach(js => {
      const kid = js.karigarId;
      let k = map.get(kid);
      if (!k) { k = { karigarId: kid, karigarName: js.karigarName || 'Unknown', process: js.process || 'Stitching', activeJobs: 0, wipQty: 0, delayed: 0 }; map.set(kid, k); }
      k.activeJobs++; k.wipQty += js.pendingQty || 0;
      if (js.targetDueDate) {
        const due = js.targetDueDate instanceof Date ? js.targetDueDate : new Date(js.targetDueDate?.seconds ? js.targetDueDate.seconds * 1000 : js.targetDueDate);
        const today = new Date(); today.setHours(0, 0, 0, 0); due.setHours(0, 0, 0, 0);
        if (due < today && (js.pendingQty || 0) > 0) k.delayed += js.pendingQty || 0;
      }
    });
    this.karigarLoadData = Array.from(map.values()).map(k => ({
      ...k,
      capacity: this.karigars.find((kg: any) => kg.id === k.karigarId)?.capacity ?? 100
    })).filter(k => k.activeJobs > 0).sort((a, b) => b.wipQty - a.wipQty);
    // By default select first karigar so detail panel is visible
    if (this.karigarLoadData.length > 0 && !this.selectedKarigar) {
      this.selectKarigar(this.karigarLoadData[0]);
    }
  }

  selectKarigar(karigarData: any): void {
    const start = new Date(this.startDate()); const end = new Date(this.endDate()); end.setHours(23, 59, 59, 999);
    this.selectedKarigar = {
      ...karigarData,
      activeJobSlips: this.allJobSlips.filter(js => {
        const d = js.jobSlipDate; const inRange = d && d >= start && d <= end;
        return js.karigarId === karigarData.karigarId && inRange && js.status !== 'Completed' && js.status !== 'Draft';
      })
    };
  }

  closeKarigarDetail(): void { this.selectedKarigar = null; }

  openFullKhataLedger(karigarId: string): void {
    this.router.navigate([`/stores/${this.storeId}/karigar-khata`], { queryParams: { karigarId } });
  }

  getKarigarWipQtyClass(wipQty: number, capacity: number): string {
    if (wipQty > capacity) return 'text-danger';
    if (wipQty > capacity * 0.8) return 'text-warning';
    return '';
  }

  private calculateDelayedAndDueJobs(): void {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const threeDaysLater = new Date(today); threeDaysLater.setDate(today.getDate() + 3); threeDaysLater.setHours(23, 59, 59, 999);
    const active = this.allJobSlips.filter(js => js.status !== 'Completed' && js.status !== 'Draft' && js.targetDueDate && (js.pendingQty || 0) > 0);
    this.delayedJobs = []; this.dueNext3DaysJobs = [];
    active.forEach(js => {
      const due = js.targetDueDate instanceof Date ? js.targetDueDate : (js.targetDueDate?.toDate ? js.targetDueDate.toDate() : new Date(js.targetDueDate?.seconds ? js.targetDueDate.seconds * 1000 : js.targetDueDate));
      due.setHours(0, 0, 0, 0);
      const daysDiff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const phone = this.karigarLoadData.find(k => k.karigarId === js.karigarId)?.phone || this.karigars.find((k: any) => k.id === js.karigarId)?.mobileNumber || '';
      if (due < today) this.delayedJobs.push({ ...js, daysDelayed: Math.abs(daysDiff), karigarPhone: phone });
      else if (due >= today && due <= threeDaysLater) this.dueNext3DaysJobs.push({ ...js, daysUntilDue: daysDiff, karigarPhone: phone });
    });
    this.delayedJobs.sort((a, b) => b.daysDelayed - a.daysDelayed);
    this.dueNext3DaysJobs.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  }

  getProgressPercentage(issued: number, received: number): number {
    return !issued ? 0 : (received / issued) * 100;
  }

  getDaysUntilDue(dueDate: any): number {
    if (!dueDate) return 0;
    const d = dueDate instanceof Date ? dueDate : (dueDate?.toDate ? dueDate.toDate() : new Date(dueDate?.seconds ? dueDate.seconds * 1000 : dueDate));
    const today = new Date(); today.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
    return Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  navigateToJobSlipView(id: string): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/view/${id}`]);
  }

  callKarigar(phone: string): void {
    if (phone?.trim()) window.location.href = `tel:${phone.replace(/[^\d+]/g, '')}`;
    else this.toast.show('Phone number not available', 'error');
  }

  getFormattedDate(date: any): string {
    if (!date) return '—';
    try {
      if (date.toDate && typeof date.toDate === 'function') return new Date(date.toDate()).toISOString().slice(0, 10);
      if (date instanceof Date) return date.toISOString().slice(0, 10);
      if (date.seconds) return new Date(date.seconds * 1000).toISOString().slice(0, 10);
    } catch (_) {}
    return '—';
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
  // Sum all components from orders first
  const discounts  = list.reduce((s,o)=> s + (o.discounts || 0), 0);
  const returns    = list.reduce((s,o)=> s + (o.returns || 0), 0);
  const shipping   = list.reduce((s,o)=> s + (o.shipping || 0), 0);
  const taxes      = list.reduce((s,o)=> s + (o.taxes || 0), 0);
  const returnFees = list.reduce((s,o)=> s + (o.returnFees || 0), 0);
  const cost       = list.reduce((s,o)=> s + this.orderCost(o), 0); // Use calculated COGS from products
  
  // Gross sales: Reconstruct original gross from current order state
  // Current subtotal + current tax + discounts + returns = original gross (before deductions)
  // This works because: if order had discounts/returns, they were deducted from gross
  // So gross = current_net + discounts + returns
  const gross = list.reduce((s, o) => {
    const subtotal = o.subtotal ?? this.orderRevenue(o);
    const tax = o.taxes || 0;
    const discount = o.discounts || 0;
    const returnAmount = o.returns || 0;
    // Original gross = current net subtotal + current tax + discounts + returns
    return s + subtotal + tax + discount + returnAmount;
  }, 0);

  // Net sales = Gross sales - Discounts - Returns
  const netSales = Math.max(0, gross - discounts - returns);

  // Total sales = Net sales + Shipping + Taxes - Return fees
  // Note: Use current taxes (which may be adjusted for returns) for total sales
  const totalSales = Math.max(0, netSales + shipping + taxes - returnFees);

  return { gross, discounts, returns, shipping, taxes, returnFees, netSales, totalSales, cost };
}


  private deltaPct(now: number, prev: number) { if (!prev) return 0; return +(((now - prev) / prev) * 100).toFixed(1); }

  private customersInOrders(orders: OrderDoc[]) {
    const cids = new Set<string>();
    orders.forEach(o => o.customerId && cids.add(o.customerId));
    return this.allCustomers.filter(c => c.id && cids.has(c.id));
  }

  /**
   * Count orders per customer from actual orders data
   * Returns a map: { customerId: orderCount }
   */
  private countOrdersPerCustomer(orders: OrderDoc[]): Record<string, number> {
    const counts: Record<string, number> = {};
    orders.forEach(o => {
      if (o.customerId) {
        counts[o.customerId] = (counts[o.customerId] || 0) + 1;
      }
    });
    return counts;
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
        { 
          label: 'Sales (current)', 
          data: nowRev, 
          borderWidth: 2, 
          pointRadius: 0,
          pointHoverRadius: 6,
          pointHoverBorderWidth: 2,
          pointHoverBackgroundColor: '#007ace',
          pointHoverBorderColor: '#ffffff',
          borderColor: '#007ace' 
        },
        { 
          label: this.compareMode==='prevYear' ? 'Sales (prev year)' : 'Sales (prev period)',
          data: this.alignLength(prevRev, nowRev.length), 
          borderWidth: 2, 
          pointRadius: 0,
          pointHoverRadius: 6,
          pointHoverBorderWidth: 2,
          pointHoverBackgroundColor: '#9ca3af',
          pointHoverBorderColor: '#ffffff',
          borderDash: [6, 6], 
          borderColor: '#9ca3af' 
        }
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
  private updateSparklines(curBuckets: {key: string; label: string; start: Date; end: Date}[], nowOrders: {all: OrderDoc[]; bucketRevenue: number[]; bucketOrders: number[]}, prevOrders: {all: OrderDoc[]; bucketRevenue: number[]; bucketOrders: number[]}) {
    this.kpiSparklines['revenue'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: nowOrders.bucketRevenue, borderColor: '#10B981', pointRadius: 0, borderWidth: 2 }]
    };
    this.kpiSparklines['orders'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: nowOrders.bucketOrders, borderColor: '#3B82F6', pointRadius: 0, borderWidth: 2 }]
    };
    // A simple momentum sparkline: % change vs previous bucket
    const pct = nowOrders.bucketOrders.map((v, i, arr) => {
      const prev = i ? arr[i-1] : v;
      return prev ? +(((v - prev)/Math.max(prev,1))*100).toFixed(1) : 0;
    });
    this.kpiSparklines['returns'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: pct, borderColor: '#7C3AED', pointRadius: 0, borderWidth: 2 }]
    };

    // Calculate profit, invoices, payments, dues sparklines by buckets
    // curBuckets already has start/end dates from buildBuckets
    const profitByBucket = curBuckets.map((b) => {
      const ordersInBucket = nowOrders.all.filter(o => {
        const d = o.createdAt as Date;
        return d >= b.start && d <= b.end;
      });
      return ordersInBucket.reduce((sum, o) => {
        const revenue = this.orderRevenue(o);
        const cost = this.orderCost(o); // Use calculated COGS from products
        return sum + (revenue - cost);
      }, 0);
    });

    const invoicesByBucket = nowOrders.bucketOrders;
    
    const paymentsByBucket = curBuckets.map((b) => {
      const ordersInBucket = nowOrders.all.filter(o => {
        const d = o.createdAt as Date;
        return d >= b.start && d <= b.end;
      });
      return ordersInBucket.reduce((sum, o) => {
        const payments = Array.isArray((o as any).payments) ? (o as any).payments : [];
        return sum + payments.length;
      }, 0);
    });

    const duesByBucket = curBuckets.map((b) => {
      const ordersInBucket = nowOrders.all.filter(o => {
        const d = o.createdAt as Date;
        return d >= b.start && d <= b.end;
      });
      return ordersInBucket.reduce((sum, o) => {
        const paymentStatus = ((o as any).paymentStatus || '').toLowerCase();
        const total = o.total || this.orderRevenue(o);
        const paidAmount = (o as any).paidAmount || 0;
        if (paymentStatus !== 'complete' && paymentStatus !== 'paid') {
          return sum + Math.max(0, total - paidAmount);
        }
        return sum;
      }, 0);
    });

    this.kpiSparklines['profit'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: profitByBucket, borderColor: '#10B981', pointRadius: 0, borderWidth: 2 }]
    };
    this.kpiSparklines['invoices'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: invoicesByBucket, borderColor: '#F59E0B', pointRadius: 0, borderWidth: 2 }]
    };
    this.kpiSparklines['payments'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: paymentsByBucket, borderColor: '#06B6D4', pointRadius: 0, borderWidth: 2 }]
    };
    this.kpiSparklines['dues'] = {
      labels: curBuckets.map(b=>b.label),
      datasets: [{ data: duesByBucket, borderColor: '#EF4444', pointRadius: 0, borderWidth: 2 }]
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

  private buildTopBuyers(orders: OrderDoc[]) {
    const byCustomer: Record<string, { revenue: number; orders: number; customerName?: string }> = {};
    orders.forEach(o => {
      const cid = (o.customerId || 'walk-in').trim() || 'walk-in';
      const orderName = (o.customerName as string)?.trim();
      if (!byCustomer[cid]) byCustomer[cid] = { revenue: 0, orders: 0, customerName: orderName || undefined };
      else if (orderName && !byCustomer[cid].customerName) byCustomer[cid].customerName = orderName;
      byCustomer[cid].revenue += this.orderRevenue(o);
      byCustomer[cid].orders += 1;
    });
    const resolveName = (cid: string, orderName?: string): string => {
      if (orderName && orderName.trim()) return orderName.trim();
      if (cid === 'walk-in') return 'Walk-in';
      const cust = this.allCustomers.find(c => c.id === cid);
      if (cust?.name && (cust.name as string).trim()) return (cust.name as string).trim();
      return orderName?.trim() || 'Unknown';
    };
    this.topBuyersByValue = Object.entries(byCustomer)
      .map(([cid, v]) => ({ name: resolveName(cid, v.customerName), revenue: v.revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    this.topBuyersByQuantity = Object.entries(byCustomer)
      .map(([cid, v]) => ({ name: resolveName(cid, v.customerName), orders: v.orders }))
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 5);
  }

  private buildVendorPerformance() {
    const start = new Date(this.startDate()); const end = new Date(this.endDate()); end.setHours(23, 59, 59, 999);
    const byVendor: Record<string, number> = {};
    this.allPurchases.forEach((p: any) => {
      const d = this.normalizeTimestamp(p.invoiceDate || p.createdAt);
      if (!d || d < start || d > end) return;
      const vid = p.vendorId || p.vendor || '—';
      const amt = this.num(p.total ?? p.grandTotal ?? p.totalAmount ?? 0);
      byVendor[vid] = (byVendor[vid] || 0) + amt;
    });
    const vendorMap = new Map(this.allVendors.map(v => [v.id, v.name]));
    this.vendorPerformance = Object.entries(byVendor)
      .filter(([, rev]) => rev > 0)
      .map(([vendorId, revenue]) => ({ vendorId, vendorName: vendorMap.get(vendorId) || vendorId || 'Unknown', revenue }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  updateRevenueByBuyerChart() {
    const isValue = this.revenueByBuyerView === 'value';
    const labels = isValue ? this.topBuyersByValue.map(b => b.name) : this.topBuyersByQuantity.map(b => b.name);
    const data = isValue ? this.topBuyersByValue.map(b => b.revenue) : this.topBuyersByQuantity.map(b => b.orders);
    const colors = ['#3371ff', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
    this.revenueByBuyerChartData = {
      labels,
      datasets: [{ label: isValue ? 'Revenue' : 'Orders', data, backgroundColor: colors.slice(0, data.length) }]
    };
  }

  get revenueByBuyerChartOptions(): ChartOptions<'bar'> {
    const isValue = this.revenueByBuyerView === 'value';
    const symbol = this.curSymbol;
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c: any) => isValue ? `${symbol}${(c.raw as number).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : `${c.raw} orders`
          }
        } as any
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 45, minRotation: 0, font: { size: 11 } } },
        y: { grid: { display: true }, ticks: { precision: 0, callback: (v: any) => isValue ? `${symbol}${Number(v) / 1000}k` : v } }
      }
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
      this.savedRangeBeforePicker = { start: this.startDate(), end: this.endDate() };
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
  /** Undo: revert to the range that was active when the picker was opened. */
  public undoDatePicker() {
    if (this.savedRangeBeforePicker) {
      this.startDate.set(this.savedRangeBeforePicker.start);
      this.endDate.set(this.savedRangeBeforePicker.end);
      this.recompute();
    }
    this.dateRangeOpen = false;
    this.previewPreset = null;
    this.savedRangeBeforePicker = null;
  }
  /** Keep: apply the currently selected temp range and close. */
  public keepDatePicker() {
    if (!this.tempStartStr || !this.tempEndStr) return;
    const s = new Date(this.tempStartStr);
    const e = new Date(this.tempEndStr);
    if (s > e) { const t = this.tempStartStr; this.tempStartStr = this.tempEndStr; this.tempEndStr = t; }
    this.startDate.set(this.tempStartStr);
    this.endDate.set(this.tempEndStr);
    this.recompute();
    this.dateRangeOpen = false;
    this.previewPreset = null;
    this.savedRangeBeforePicker = null;
  }
  public applyDatePicker() {
    this.keepDatePicker();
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

  /* ==================== New KPI Calculations ==================== */
  private calculateNewKPIs(nowOrders: OrderDoc[], prevOrders: OrderDoc[]) {
    // Calculate Profit: Revenue - Cost (COGS)
    const nowProfit = nowOrders.reduce((sum, o) => {
      const revenue = this.orderRevenue(o);
      const cost = this.orderCost(o); // Use calculated COGS from products
      return sum + (revenue - cost);
    }, 0);
    
    const prevProfit = prevOrders.reduce((sum, o) => {
      const revenue = this.orderRevenue(o);
      const cost = this.orderCost(o); // Use calculated COGS from products
      return sum + (revenue - cost);
    }, 0);
    
    this.totalProfit = Math.max(0, nowProfit);
    this.profitChange = this.deltaPct(nowProfit, prevProfit);

    // Calculate Invoices (count of orders)
    this.totalInvoices = nowOrders.length;
    this.invoicesChange = this.deltaPct(nowOrders.length, prevOrders.length);

    // Calculate Payments (count from payments array in orders)
    const nowPayments = nowOrders.reduce((sum, o) => {
      const payments = Array.isArray((o as any).payments) ? (o as any).payments : [];
      return sum + payments.length;
    }, 0);
    
    const prevPayments = prevOrders.reduce((sum, o) => {
      const payments = Array.isArray((o as any).payments) ? (o as any).payments : [];
      return sum + payments.length;
    }, 0);
    
    this.totalPayments = nowPayments;
    this.paymentsChange = this.deltaPct(nowPayments, prevPayments);

    // Calculate Invoice Due / Payment Due (unpaid amounts)
    // Invoice Due = orders with payment status != 'complete'
    const nowInvoiceDue = nowOrders.reduce((sum, o) => {
      const paymentStatus = ((o as any).paymentStatus || '').toLowerCase();
      const total = o.total || this.orderRevenue(o);
      const paidAmount = (o as any).paidAmount || 0;
      if (paymentStatus !== 'complete' && paymentStatus !== 'paid') {
        return sum + Math.max(0, total - paidAmount);
      }
      return sum;
    }, 0);

    const prevInvoiceDue = prevOrders.reduce((sum, o) => {
      const paymentStatus = ((o as any).paymentStatus || '').toLowerCase();
      const total = o.total || this.orderRevenue(o);
      const paidAmount = (o as any).paidAmount || 0;
      if (paymentStatus !== 'complete' && paymentStatus !== 'paid') {
        return sum + Math.max(0, total - paidAmount);
      }
      return sum;
    }, 0);

    // Payment Due = same as Invoice Due (outstanding payments)
    this.totalInvoiceDue = Math.max(0, nowInvoiceDue);
    this.totalPaymentDue = Math.max(0, nowInvoiceDue); // Same calculation
    this.invoiceDueChange = this.deltaPct(nowInvoiceDue, prevInvoiceDue);
    this.paymentDueChange = this.deltaPct(nowInvoiceDue, prevInvoiceDue);
  }

  /* ==================== Modal Handlers ==================== */
  openProfitModal() {
    const curBuckets = this.buildBuckets(this.startDate(), this.endDate(), this.interval());
    const inRangeOrders = this.sliceOrdersByBuckets(curBuckets);
    this.modalTitle = 'Profit Details';
    this.modalData = inRangeOrders.all.map(o => {
      const revenue = this.orderRevenue(o);
      const cost = this.orderCost(o); // Use calculated COGS from products
      const profit = revenue - cost;
      return {
        invoiceNumber: o.orderNumber || o.id || '—',
        date: this.formatDate(this.normalizeTimestamp(o.createdAt)),
        revenue: revenue.toFixed(2),
        cost: cost.toFixed(2),
        profit: profit.toFixed(2),
        profitMargin: revenue > 0 ? ((profit / revenue) * 100).toFixed(2) + '%' : '0%'
      };
    }).filter(item => Number(item.profit) !== 0).sort((a, b) => Number(b.profit) - Number(a.profit));
    this.showProfitModal = true;
  }

  openInvoicesModal() {
    const curBuckets = this.buildBuckets(this.startDate(), this.endDate(), this.interval());
    const inRangeOrders = this.sliceOrdersByBuckets(curBuckets);
    this.modalTitle = 'Invoice Details';
    this.modalData = inRangeOrders.all.map(o => ({
      invoiceNumber: o.orderNumber || o.id || '—',
      date: this.formatDate(this.normalizeTimestamp(o.createdAt)),
      customer: o.customerName || 'Walk-in',
      amount: (o.total || this.orderRevenue(o)).toFixed(2),
      status: (o as any).status || 'pending',
      paymentStatus: ((o as any).paymentStatus || 'pending').toLowerCase()
    })).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    this.showInvoicesModal = true;
  }

  openPaymentsModal() {
    const curBuckets = this.buildBuckets(this.startDate(), this.endDate(), this.interval());
    const inRangeOrders = this.sliceOrdersByBuckets(curBuckets);
    this.modalTitle = 'Payment Details';
    const payments: any[] = [];
    inRangeOrders.all.forEach(o => {
      const orderPayments = Array.isArray((o as any).payments) ? (o as any).payments : [];
      orderPayments.forEach((p: any) => {
        payments.push({
          invoiceNumber: o.orderNumber || o.id || '—',
          date: this.formatDate(p.createdAt ? this.normalizeTimestamp(p.createdAt) : this.normalizeTimestamp(o.createdAt)),
          amount: (p.amount || 0).toFixed(2),
          mode: p.mode || 'cash',
          transactionId: p.transactionId || '—',
          customer: o.customerName || 'Walk-in'
        });
      });
    });
    this.modalData = payments.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    this.showPaymentsModal = true;
  }

  openDuesModal() {
    const curBuckets = this.buildBuckets(this.startDate(), this.endDate(), this.interval());
    const inRangeOrders = this.sliceOrdersByBuckets(curBuckets);
    this.modalTitle = 'Invoice Due / Payment Due';
    this.modalData = inRangeOrders.all
      .map(o => {
        const paymentStatus = ((o as any).paymentStatus || '').toLowerCase();
        const total = o.total || this.orderRevenue(o);
        const paidAmount = (o as any).paidAmount || 0;
        const dueAmount = Math.max(0, total - paidAmount);
        
        if (paymentStatus !== 'complete' && paymentStatus !== 'paid' && dueAmount > 0) {
          const invoiceDate = this.normalizeTimestamp(o.createdAt);
          return {
            invoiceNumber: o.orderNumber || o.id || '—',
            date: this.formatDate(invoiceDate),
            customer: o.customerName || 'Walk-in',
            totalAmount: total.toFixed(2),
            paidAmount: paidAmount.toFixed(2),
            dueAmount: dueAmount.toFixed(2),
            paymentStatus: paymentStatus || 'pending',
            daysOverdue: invoiceDate ? this.calculateDaysOverdue(invoiceDate) : 0
          };
        }
        return null;
      })
      .filter(item => item !== null)
      .sort((a: any, b: any) => Number(b.dueAmount) - Number(a.dueAmount)) as any[];
    this.showDuesModal = true;
  }

  private calculateDaysOverdue(date: Date | null): number {
    if (!date) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const invoiceDate = new Date(date);
    invoiceDate.setHours(0, 0, 0, 0);
    const diffTime = today.getTime() - invoiceDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays - 30); // Assuming 30 days payment terms
  }

  private formatDate(date: Date | null): string {
    if (!date) return '—';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // Helper method for template to convert string to number
  toNumber(value: any): number {
    const num = Number(value);
    return isNaN(num) ? 0 : num;
  }

  closeModal() {
    this.showProfitModal = false;
    this.showInvoicesModal = false;
    this.showPaymentsModal = false;
    this.showDuesModal = false;
    this.modalData = [];
    this.modalTitle = '';
  }
}