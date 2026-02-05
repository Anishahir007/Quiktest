import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule, formatDate, NgClass, NgStyle } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore, collection, getDocs, query, where, orderBy, Timestamp, DocumentData
} from '@angular/fire/firestore';

import { BaseChartDirective } from 'ng2-charts';
import type { ChartData, ChartOptions } from 'chart.js';
import 'chart.js/auto';

import { GoogleGenerativeAI } from '@google/generative-ai';
import { environment } from '../../../environments/environment';

/* ----------------------------- Types ----------------------------- */

export type ReportPlan = {
  timeRange: { preset?: 'last_7d'|'last_30d'|'last_90d', start?: string, end?: string };
  groupBy?: 'day'|'week'|'month';
  reportType:
    | 'sales-summary'
    | 'product-performance'
    | 'category-performance'
    | 'customers-ltv'
    | 'orders-detailed'
    | 'inventory-snapshot'
    | 'gst-monthly';
  filters?: { status?: string[]; channel?: string[]; categories?: string[]; minTotal?: number; };
  focus?: {
    compare?: Array<'weekday_vs_weekend'|'this_vs_last_period'|'top_vs_bottom_category'|'new_vs_repeat_customers'>;
    find?: Array<'low_aov_hours'|'high_return_risk'|'inventory_risk'|'churn_risk'>;
  };
  output?: { kpis?: Array<'revenue'|'orders'|'aov'|'customers'>; table?: boolean; chart?: 'line'|'bar'|'area'; narrativeStyle?: 'executive'|'detailed'|'bullet'; };
};

type OrderItem = {
  id: string;               // product id in your DB
  name?: string;
  quantity: number;
  unitPrice?: number;
  total?: number;
  // enriched
  category?: string;
  productPrice?: number;
};

type OrderDoc = {
  id?: string;
  orderNumber?: string;
  customerId?: string;
  customerName?: string;
  channel?: string;
  status?: string;
  total?: number;
  subtotal?: number;
  discounts?: number;
  taxes?: number;
  shipping?: number;
  cost?: number;
  createdAt?: Timestamp | { seconds: number; nanoseconds: number };
  items?: OrderItem[];
};

type ProductDoc = {
  id?: string;
  name?: string;
  category?: string;
  price?: number;
  totalInventory?: number;
  activeStatus?: string | boolean;
};

type ReportRow = Record<string, any>;

/* --------------------------- Component --------------------------- */

@Component({
  selector: 'app-report',
  standalone: true,
  imports: [CommonModule, FormsModule, NgClass, NgStyle, BaseChartDirective],
  templateUrl: './report.component.html',
  styleUrls: ['./report.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ReportComponent implements OnInit {
  /* ---------- Base state (no signals) ---------- */
  loading = false;
  storeId = '';

  reportType:
    | 'sales-summary'
    | 'product-performance'
    | 'category-performance'
    | 'customers-ltv'
    | 'orders-detailed'
    | 'inventory-snapshot'
    | 'gst-monthly' = 'sales-summary';

  groupBy: 'day' | 'week' | 'month' = 'day';

  startStr = this.toYmd(this.addDays(new Date(), -30));
  endStr   = this.toYmd(new Date());

  // Optional client-side filters (used by AI plan too)
  statusFilter: string[] = [];
  channelFilter: string[] = [];
  categoryFilter: string[] = [];
  minTotalFilter?: number;

  /** Loaded data */
  orders: OrderDoc[] = [];
  products: ProductDoc[] = [];
  productsById = new Map<string, ProductDoc>();

  /** Derived */
  rows: ReportRow[] = [];
  kpi = { revenue: 0, orders: 0, aov: 0, topProduct: '-', topCategory: '-', customers: 0 };
  weekdayPerf: { weekday: string; orders: number; revenue: number; aov: number }[] = [];
  hourPerf:    { hour: number; orders: number; revenue: number; aov: number }[] = [];

  salesTrendData: ChartData<'line'> = {
    labels: [],
    datasets: [{ label: 'Revenue', data: [], tension: 0.35, fill: false, pointRadius: 2, borderWidth: 2 }]
  };

  // Chart.js v4-safe options (no deprecated drawBorder)
  salesTrendOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: true } },
    scales: {
      x: { grid: { display: false } },
      y: {
        ticks: {
          callback: (value) => `₹${value}`
        },
        border: { display: false } // instead of grid.drawBorder
      }
    }
  };

  insights: string[] = [];

  /* ---------- AI state ---------- */
  private genAI?: GoogleGenerativeAI;
  // Hardcoded per your ask (you can also read from localStorage if you want)
  geminiApiKey =  environment.gemini;
  aiLoading = false;
  aiPlan: ReportPlan | null = null;
  aiNarrativeMd = '';
  showAiPanel = false;
  aiPrompt = '';
  aiSuggestions = [
    'compare weekend vs weekdays for last 60 days by category',
    'show low AOV hours and best selling products last 30 days',
    'monthly GST summary for this quarter',
    'find churn risk & repeat vs new customers last 90 days',
  ];

  constructor(
    private fs: Firestore,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Safely pick slug from nested parent routes
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug')
      || this.route.parent?.snapshot.paramMap.get('slug')
      || this.route.snapshot.paramMap.get('slug')
      || '';

    if (!slug) { this.notify('Invalid store ID', 'error'); return; }
    this.storeId = slug;

    if (this.geminiApiKey) {
      try { this.genAI = new GoogleGenerativeAI(this.geminiApiKey); }
      catch { this.genAI = undefined; }
    }

    this.fetch();
  }

  /* ======================= Firestore fetch ======================= */
  async fetch() {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const sDate = this.parseYmd(this.startStr);
      const eDate = this.parseYmd(this.endStr);
      const startTs = Timestamp.fromDate(new Date(sDate.setHours(0, 0, 0, 0)));
      const endTs   = Timestamp.fromDate(new Date(eDate.setHours(23, 59, 59, 999)));

      // orders in selected period (regular + boutique)
      const ordersCol = collection(this.fs, `stores/${this.storeId}/orders`);
      const ordersQuery = query(
        ordersCol,
        orderBy('createdAt', 'asc'),
        where('createdAt', '>=', startTs),
        where('createdAt', '<=', endTs),
      );
      
      // Boutique orders: load all and filter by date in memory (no index required)
      const boutiqueOrdersCol = collection(this.fs, `stores/${this.storeId}/boutiqueOrders`);

      // products (needed for categories, price, inventory)
      const productsCol = collection(this.fs, `stores/${this.storeId}/products`);

      const [ordersSnap, boutiqueOrdersSnap, productsSnap] = await Promise.all([
        getDocs(ordersQuery), 
        getDocs(boutiqueOrdersCol).catch(() => ({ docs: [] as any[] })),
        getDocs(productsCol)
      ]);
      
      const startMs = startTs.toDate().getTime();
      const endMs = endTs.toDate().getTime();
      const isInRange = (ts: any) => {
        const t = ts?.toDate?.() ?? ts;
        const ms = t instanceof Date ? t.getTime() : new Date(t).getTime();
        return !isNaN(ms) && ms >= startMs && ms <= endMs;
      };

      const products: ProductDoc[] = [];
      productsSnap.forEach(doc => {
        const v = doc.data() as DocumentData;
        products.push({
          id: doc.id,
          name: v['name'],
          category: v['category'],
          price: typeof v['price'] === 'number' ? v['price'] : undefined,
          totalInventory: typeof v['totalInventory'] === 'number' ? v['totalInventory'] : undefined,
          activeStatus: v['activeStatus']
        });
      });
      this.products = products;
      this.productsById = new Map(products.map(p => [p.id!, p]));

      const ordersArr: OrderDoc[] = [];
      
      // Process regular orders
      ordersSnap.forEach(doc => {
        const v = doc.data() as DocumentData;
        const itemsRaw: any[] = Array.isArray(v['items']) ? v['items'] : [];

        // enrich items with product info (category/price) for correct aggregates
        const items: OrderItem[] = itemsRaw.map(it => {
          const pid = it.id || it.productId || '';
          const p = this.productsById.get(pid);
          const qty = Number(it.quantity ?? it.qty ?? 0);
          const unitPrice = (typeof it.unitPrice === 'number') ? it.unitPrice
                          : (typeof it.price === 'number') ? it.price
                          : (typeof it.total === 'number' && qty ? it.total / qty : (p?.price || 0));
          const total = (typeof it.total === 'number') ? it.total : (qty * unitPrice);
          return {
            id: pid,
            name: it.name || p?.name,
            quantity: qty,
            unitPrice,
            total,
            category: it.category || p?.category,
            productPrice: p?.price
          };
        });

        const o: OrderDoc = {
          id: doc.id,
          orderNumber: v['orderNumber'],
          customerId: v['customerId'],
          customerName: v['firstName'] && v['lastName'] ? `${v['firstName']} ${v['lastName']}` :
                        (v['customerName'] || v['firstName'] || v['lastName'] || ''),
          channel: v['channel'],
          status: v['status'],
          total: typeof v['total'] === 'number' ? v['total'] : (items.reduce((a,i)=>a+(i.total||0),0)),
          subtotal: typeof v['subtotal'] === 'number' ? v['subtotal'] : undefined,
          discounts: typeof v['discounts'] === 'number' ? v['discounts'] : undefined,
          taxes: typeof v['taxes'] === 'number' ? v['taxes'] : undefined,
          shipping: typeof v['shipping'] === 'number' ? v['shipping'] : undefined,
          cost: typeof v['cost'] === 'number' ? v['cost'] : undefined,
          createdAt: v['createdAt'] as Timestamp,
          items
        };
        ordersArr.push(o);
      });
      
      // Process boutique orders (iterate safely; filter by date in memory)
      const boutiqueDocs = boutiqueOrdersSnap?.docs ?? [];
      for (const doc of boutiqueDocs) {
        const v = doc.data() as DocumentData;
        const createdAt = v['createdAt'];
        if (!isInRange(createdAt)) continue; // skip if outside report date range

        const itemsRaw: any[] = Array.isArray(v['items']) ? v['items'] : [];

        const items: OrderItem[] = itemsRaw.map(it => {
          const qty = Number(it.quantity ?? 1);
          const unitPrice = Number(it.price ?? it.unitPrice ?? 0);
          const total = Number(it.totalWithGst ?? it.total ?? (qty * unitPrice));
          return {
            id: `boutique-${doc.id}`,
            name: it.productName || 'Boutique Item',
            quantity: qty,
            unitPrice,
            total,
            category: 'Boutique',
            productPrice: undefined
          };
        });

        const o: OrderDoc = {
          id: doc.id,
          orderNumber: v['orderNumber'] || `BO-${doc.id}`,
          customerId: v['customerId'],
          customerName: v['firstName'] && v['lastName'] ? `${v['firstName']} ${v['lastName']}`.trim() || 'Unknown' : 'Unknown',
          channel: 'Boutique POS',
          status: v['status'],
          total: typeof v['total'] === 'number' ? v['total'] : (items.reduce((a,i)=>a+(i.total||0),0)),
          subtotal: typeof v['subtotal'] === 'number' ? v['subtotal'] : undefined,
          discounts: 0,
          taxes: typeof v['totalGst'] === 'number' ? v['totalGst'] : 0,
          shipping: 0,
          cost: 0,
          createdAt: v['createdAt'] as Timestamp,
          items
        };
        ordersArr.push(o);
      }

      // client-side filters (if any, including from AI)
      this.orders = ordersArr.filter(o => {
        const passStatus  = this.statusFilter.length   ? this.statusFilter.includes(o.status || '') : true;
        const passChannel = this.channelFilter.length  ? this.channelFilter.includes(o.channel || '') : true;
        const passCat     = this.categoryFilter.length ? (o.items || []).some(i => this.categoryFilter.includes(i.category || '')) : true;
        const passMin     = this.minTotalFilter ? (o.total || 0) >= this.minTotalFilter : true;
        return passStatus && passChannel && passCat && passMin;
      });

      this.compute();

      // Build filter lists & inventory KPIs & columns & presets list
      this.rebuildAvailableFilters();
      this.computeInventoryKpi();
      this.restoreColumnPrefs();
      this.loadPresetList();
    } catch (err: any) {
      console.error('Fetch error:', err);
      this.notify(err?.message || 'Failed to load reports', 'error');
      this.orders = [];
      this.compute();

      this.rebuildAvailableFilters();
      this.computeInventoryKpi();
      this.restoreColumnPrefs();
      this.loadPresetList();
    } finally {
      this.loading = false;
    }
  }

  /* ======================== Derivations ========================= */
  private compute() {
    const list = this.orders;
    const g = this.groupBy;

    const toDate = (ts: OrderDoc['createdAt']) =>
      ts instanceof Timestamp ? ts.toDate() : new Date((ts as any)?.seconds * 1000);

    const fmt = (d: Date) => {
      if (g === 'day') return formatDate(d, 'MMM d', 'en-IN');
      if (g === 'week') return 'W' + this.getWeekNumber(d) + ' ' + d.getFullYear();
      return formatDate(d, 'MMM y', 'en-IN');
    };

    if (!list || list.length === 0) {
      this.rows = [];
      this.kpi = { revenue: 0, orders: 0, aov: 0, topProduct: '-', topCategory: '-', customers: 0 };
      this.weekdayPerf = [];
      this.hourPerf = [];
      this.salesTrendData = { labels: [], datasets: [{ label: 'Revenue', data: [], tension: 0.35, fill: false, pointRadius: 2, borderWidth: 2 }] };
      this.insights = [];
      this.aiNarrativeMd = '';
      // still restore columns to avoid UI glitches
      this.restoreColumnPrefs();
      this.computeInventoryKpi();
      return;
    }

    // KPIs (revenue from order total; fallback to items sum already handled in fetch)
    const revenue = list.reduce((a, b) => a + (b.total || 0), 0);
    const ordersCount = list.length;
    const aov = ordersCount ? revenue / ordersCount : 0;

    // Product, category, customers
    const productQty = new Map<string, number>();
    const productRev = new Map<string, number>();
    const categoryQty = new Map<string, number>();
    const categoryRev = new Map<string, number>();
    const customerSet = new Set<string>();

    list.forEach(o => {
      if (o.customerId || o.customerName) customerSet.add(o.customerId || o.customerName || '');
      (o.items || []).forEach(it => {
        const pname = it.name || it.id || 'Unknown';
        const cat = it.category || 'Uncategorized';
        const q = Number(it.quantity || 0);
        const rev = typeof it.total === 'number' ? it.total : (q * (it.unitPrice || 0));

        productQty.set(pname, (productQty.get(pname) || 0) + q);
        productRev.set(pname, (productRev.get(pname) || 0) + rev);

        categoryQty.set(cat, (categoryQty.get(cat) || 0) + q);
        categoryRev.set(cat, (categoryRev.get(cat) || 0) + rev);
      });
    });

    const topProduct = [...productQty.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '-';
    const topCategory = [...categoryQty.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '-';

    // trend buckets
    const bucket = new Map<string, { revenue: number; orders: number }>();
    list.forEach(o => {
      const d = toDate(o.createdAt);
      const key = fmt(d);
      const obj = bucket.get(key) || { revenue: 0, orders: 0 };
      obj.revenue += o.total || 0;
      obj.orders += 1;
      bucket.set(key, obj);
    });

    const labels = [...bucket.keys()];
    const values = labels.map(k => bucket.get(k)!.revenue);
    this.salesTrendData = {
      labels,
      datasets: [{ label: 'Revenue', data: values, tension: 0.35, fill: false, pointRadius: 2, borderWidth: 2 }]
    };

    // weekday performance
    const weekdayAgg = Array.from({ length: 7 }).map((_, i) => ({ idx: i, orders: 0, revenue: 0 }));
    list.forEach(o => {
      const d = toDate(o.createdAt);
      weekdayAgg[d.getDay()].orders += 1;
      weekdayAgg[d.getDay()].revenue += o.total || 0;
    });
    const weekdayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    this.weekdayPerf = weekdayAgg.map(w => ({
      weekday: weekdayNames[w.idx],
      orders: w.orders,
      revenue: w.revenue,
      aov: w.orders ? w.revenue / w.orders : 0
    }));

    // hour performance
    const hourAgg = Array.from({ length: 24 }).map((_, i) => ({ hour: i, orders: 0, revenue: 0 }));
    list.forEach(o => {
      const d = toDate(o.createdAt);
      const h = d.getHours();
      hourAgg[h].orders += 1;
      hourAgg[h].revenue += o.total || 0;
    });
    this.hourPerf = hourAgg.map(h => ({
      hour: h.hour,
      orders: h.orders,
      revenue: h.revenue,
      aov: h.orders ? h.revenue / h.orders : 0
    }));

    // rows table
    let table: ReportRow[] = [];
    switch (this.reportType) {
      case 'sales-summary':
        table = labels.map(l => ({
          Period: l,
          Orders: bucket.get(l)?.orders || 0,
          Revenue: bucket.get(l)?.revenue || 0,
          AOV: (bucket.get(l)?.orders || 0) ? (bucket.get(l)!.revenue / bucket.get(l)!.orders) : 0
        }));
        break;

      case 'product-performance': {
        const rows = [...productQty.keys()].map(name => ({
          Product: name,
          Qty: productQty.get(name) || 0,
          Revenue: productRev.get(name) || 0
        }));
        table = rows.sort((a, b) => (b.Revenue - a.Revenue) || (b.Qty - a.Qty));
        break;
      }

      case 'category-performance': {
        const rows = [...categoryQty.keys()].map(cat => ({
          Category: cat,
          Qty: categoryQty.get(cat) || 0,
          Revenue: categoryRev.get(cat) || 0
        }));
        table = rows.sort((a, b) => (b.Revenue - a.Revenue) || (b.Qty - a.Qty));
        break;
      }

      case 'customers-ltv': {
        const custMap = new Map<string, { name: string; orders: number; revenue: number; lastOrder: Date }>();
        list.forEach(o => {
          const key = o.customerId || o.customerName || 'Unknown';
          if (!custMap.has(key)) custMap.set(key, { name: o.customerName || key, orders: 0, revenue: 0, lastOrder: new Date(0) });
          const v = custMap.get(key)!;
          v.orders += 1;
          v.revenue += (o.total || 0);
          const d = toDate(o.createdAt);
          if (d > v.lastOrder) v.lastOrder = d;
        });
        table = [...custMap.values()].map(v => ({
          Customer: v.name,
          Orders: v.orders,
          LTV: v.revenue,
          'Last Order': formatDate(v.lastOrder, 'MMM d, y h:mm a', 'en-IN')
        })).sort((a, b) => b.LTV - a.LTV);
        break;
      }

      case 'orders-detailed':
        table = list.map(o => ({
          Order: o.orderNumber || o.id,
          Date: formatDate(toDate(o.createdAt), 'MMM d, y h:mm a', 'en-IN'),
          Customer: o.customerName || '—',
          Channel: o.channel || '—',
          Status: o.status || '—',
          Total: o.total || 0,
          Items: (o.items || []).reduce((a, i) => a + (i.quantity || 0), 0)
        })).reverse();
        break;

      case 'inventory-snapshot': {
        // Combine current inventory with sold-in-period
        const soldMap = new Map<string, number>();
        list.forEach(o => (o.items || []).forEach(i => {
          soldMap.set(i.id, (soldMap.get(i.id) || 0) + (i.quantity || 0));
        }));

        const rows = this.products.map(p => {
          const sold = soldMap.get(p.id!) || 0;
          const stock = typeof p.totalInventory === 'number' ? p.totalInventory : null;
          return {
            Product: p.name || p.id,
            Category: p.category || '—',
            'Sold (period)': sold,
            'In Stock (now)': stock ?? '—',
            'Low Stock?': (stock !== null && stock <= 5) ? 'Yes' : 'No'
          };
        });
        table = rows.sort((a, b) => (b['Sold (period)'] - a['Sold (period)']));
        break;
      }

      case 'gst-monthly': {
        const m = new Map<string, { net: number; taxes: number; orders: number }>();
        list.forEach(o => {
          const d = toDate(o.createdAt);
          const key = formatDate(d, 'MMM y', 'en-IN')!;
          const obj = m.get(key) || { net: 0, taxes: 0, orders: 0 };
          const taxes = o.taxes || 0;
          const gross = o.total || 0;
          const net = (typeof o.subtotal === 'number') ? o.subtotal : Math.max(gross - taxes, 0);
          obj.net += net;
          obj.taxes += taxes;
          obj.orders += 1;
          m.set(key, obj);
        });
        table = [...m.entries()].map(([k, v]) => ({
          Month: k, Orders: v.orders, 'Taxable Value': v.net, 'GST (Taxes)': v.taxes, 'Gross (incl. GST)': v.net + v.taxes
        }));
        break;
      }
    }

    this.rows = table;
    this.kpi = { revenue, orders: ordersCount, aov, topProduct, topCategory, customers: customerSet.size };

    // lightweight local insights
    const insights: string[] = [];
    const bestDay = [...this.weekdayPerf].sort((a, b) => b.revenue - a.revenue)[0];
    if (bestDay?.weekday) insights.push(`Highest revenue on <b>${bestDay.weekday}</b> with ₹${Math.round(bestDay.revenue).toLocaleString()}.`);
    const bestHour = [...this.hourPerf].sort((a, b) => b.revenue - a.revenue)[0];
    if (bestHour) insights.push(`Peak order hour: <b>${this.prettyHour(bestHour.hour)}</b> (AOV ₹${Math.round(bestHour.aov)}).`);
    if (topProduct !== '-') insights.push(`Bestseller (by qty): <b>${topProduct}</b>.`);
    if (topCategory !== '-') insights.push(`Top category: <b>${topCategory}</b>.`);
    if (aov > 0) insights.push(`AOV in period: <b>₹${Math.round(aov).toLocaleString()}</b>.`);
    if (labels.length > 2) {
      const head = values[0], tail = values[values.length - 1];
      const trend = tail >= head ? 'up' : 'down';
      const pct = head ? Math.round(((tail - head) / head) * 100) : 0;
      insights.push(`Revenue trend looks <b>${trend}${pct ? ` (${pct}%)` : ''}</b>.`);
    }
    this.insights = insights;

    // keep these in sync with each compute
    this.computeInventoryKpi();
    this.restoreColumnPrefs();

    if (this.aiPlan) void this.generateAINarrative();
  }

  /* ========================= Handlers =========================== */
  setReportType(val: any) { this.reportType = val; this.compute(); }
  setGroupBy(val: 'day' | 'week' | 'month') { this.groupBy = val; this.compute(); }
  setPresetDays(days: number) {
    const start = this.addDays(new Date(), -days);
    this.startStr = this.toYmd(start);
    this.endStr = this.toYmd(new Date());
    this.onDateChange();
  }
  onDateChange() { this.fetch(); }

  /* ============================ AI ============================== */

  async aiSearchReport(userPrompt: string) {
    if (!this.geminiApiKey) { this.notify('API key is missing', 'error'); return; }
    if (!this.genAI) { this.genAI = new GoogleGenerativeAI(this.geminiApiKey); }

    this.aiLoading = true;
    this.aiNarrativeMd = '';
    try {


      const system = `
You output ONLY valid JSON for a report plan with EXACTLY this type:

type ReportPlan = {
  timeRange: { preset?: 'last_7d'|'last_30d'|'last_90d', start?: string, end?: string };
  groupBy?: 'day'|'week'|'month';
  reportType: 'sales-summary'|'product-performance'|'category-performance'|'customers-ltv'|'orders-detailed'|'inventory-snapshot'|'gst-monthly';
  filters?: { status?: string[]; channel?: string[]; categories?: string[]; minTotal?: number; };
  focus?: { compare?: Array<'weekday_vs_weekend'|'this_vs_last_period'|'top_vs_bottom_category'|'new_vs_repeat_customers'>; find?: Array<'low_aov_hours'|'high_return_risk'|'inventory_risk'|'churn_risk'>; };
  output?: { kpis?: Array<'revenue'|'orders'|'aov'|'customers'>; table?: boolean; chart?: 'line'|'bar'|'area'; narrativeStyle?: 'executive'|'detailed'|'bullet'; };
};

Rules:
- If time is mentioned, set timeRange; else default preset last_30d.
- Prefer groupBy=day for ≤90d, month for ≥180d.
- Choose the closest reportType; do not invent new keys.
- Return RAW JSON only. No prose, no code fences.
`.trim();

      const user = `User prompt: ${userPrompt}\nReturn JSON only.`;

      const model = this.genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: `${system}\n\n${user}` }]}],
        // IMPORTANT: use a valid mime type for plan parsing
        generationConfig: { responseMimeType: 'application/json' }
      });

      // Some SDK versions expose text() differently; handle both
      let text = (result.response?.text?.() || '').trim();
      if (!text && (result as any).response?.candidates?.[0]?.content?.parts?.[0]?.text) {
        text = (result as any).response.candidates[0].content.parts[0].text;
      }

      // Trim code fences just in case
      text = text.replace(/```json\s*/i, '').replace(/```\s*$/i, '').trim();

      let plan: ReportPlan | null = null;
      try { plan = JSON.parse(text); } catch { /* ignore */ }
      if (!plan || !plan.reportType) {
        plan = { timeRange: { preset: 'last_30d' }, reportType: 'sales-summary', groupBy: 'day' };
      }
      this.aiPlan = plan;

      this.applyPlanFromAI(plan);
      await this.generateAINarrative();
    } catch (err) {
      console.error('AI search error', err);
      this.notify('AI search failed. Check key or prompt.', 'error');
    } finally {
      this.aiLoading = false;
    }
  }

  private applyPlanFromAI(plan: ReportPlan) {
    // time
    if (plan.timeRange?.preset) {
      const map: Record<string, number> = { last_7d: 7, last_30d: 30, last_90d: 90 };
      const days = map[plan.timeRange.preset];
      if (days) this.setPresetDays(days);
    } else if (plan.timeRange?.start && plan.timeRange?.end) {
      this.startStr = plan.timeRange.start.slice(0, 10);
      this.endStr   = plan.timeRange.end.slice(0, 10);
      this.onDateChange();
    }

    // grouping & type
    if (plan.groupBy) this.setGroupBy(plan.groupBy);
    if (plan.reportType) this.setReportType(plan.reportType);

    // filters (client-side)
    this.statusFilter   = Array.isArray(plan.filters?.status) ? plan.filters!.status! : [];
    this.channelFilter  = Array.isArray(plan.filters?.channel) ? plan.filters!.channel! : [];
    this.categoryFilter = Array.isArray(plan.filters?.categories) ? plan.filters!.categories! : [];
    this.minTotalFilter = typeof plan.filters?.minTotal === 'number' ? plan.filters!.minTotal : undefined;

    // fetch with new filters
    this.fetch();
  }

  private buildAggregatesForAI() {
    const topHours = [...this.hourPerf].sort((a,b)=>b.revenue-a.revenue).slice(0,3)
      .map(h=>({hour:h.hour, aov: Math.round(h.aov), revenue: Math.round(h.revenue)}));
    const lowHours = [...this.hourPerf].filter(h=>h.orders>0).sort((a,b)=>a.aov-b.aov).slice(0,3)
      .map(h=>({hour:h.hour, aov: Math.round(h.aov), revenue: Math.round(h.revenue)}));
    const topWeekday = [...this.weekdayPerf].sort((a,b)=>b.revenue-a.revenue)[0];

    return {
      period: { start: this.startStr, end: this.endStr },
      groupBy: this.groupBy,
      reportType: this.reportType,
      filters: { status: this.statusFilter, channel: this.channelFilter, categories: this.categoryFilter, minTotal: this.minTotalFilter },
      kpi: {
        revenue: Math.round(this.kpi.revenue),
        orders: this.kpi.orders,
        aov: Math.round(this.kpi.aov),
        customers: this.kpi.customers,
      },
      trend: {
        labels: this.salesTrendData.labels,
        revenue: this.salesTrendData.datasets?.[0]?.data || []
      },
      weekdayPerf: this.weekdayPerf,
      hourPerf: this.hourPerf,
      highlights: {
        topProduct: this.kpi.topProduct,
        topCategory: this.kpi.topCategory,
        topWeekday: topWeekday?.weekday,
        bestHours: topHours,
        lowAovHours: lowHours
      }
    };
  }

  private async generateAINarrative() {
    if (!this.genAI) return;
    const model = this.genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });

    const style = this.aiPlan?.output?.narrativeStyle || 'executive';
    const prompt = `
Create a concise ${style} summary for the following store report aggregates.
- Use short headings & bullet points.
- Be specific and actionable (time windows, categories/products).
- Avoid repeating obvious KPIs from the table.
- Add 3–5 tactical suggestions at the end.

INPUT JSON:
${JSON.stringify(this.buildAggregatesForAI())}
`.trim();

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }]}],
      // Use a valid response type (plain text). We'll trust content is Markdown-like.
      generationConfig: { responseMimeType: 'text/plain' }
    });

    let md = (result.response?.text?.() || '')
      .replace(/```(?:md|markdown)?\s*/i,'')
      .replace(/```\s*$/i,'')
      .trim();

    if (!md && (result as any).response?.candidates?.[0]?.content?.parts?.[0]?.text) {
      md = (result as any).response.candidates[0].content.parts[0].text;
    }
    this.aiNarrativeMd = md || '';
  }

  /* ============================ Export =========================== */
  exportCSV() {
    const data = this.rows;
    if (!data?.length) return;
    const cols = Object.keys(data[0]);
    const csv = [ cols.join(','), ...data.map(r => cols.map(c => this.escapeCsv(r[c])).join(',')) ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const file = `${this.reportType}_${this.startStr}_${this.endStr}.csv`;
    a.href = url; a.download = file; a.click();
    URL.revokeObjectURL(url);
  }
  private escapeCsv(val: any) {
    if (val === null || val === undefined) return '';
    const str = String(val);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  }

  printPDF() {
    const data = this.rows;
    const cols = data?.length ? Object.keys(data[0]) : [];
    const title = `Report — ${this.labelForType(this.reportType)} (${this.prettyDate(this.startStr)} → ${this.prettyDate(this.endStr)})`;

    const style = `
      <style>
        body{font-family:Inter,Arial,sans-serif;padding:24px;color:#111827}
        h2{margin:0 0 8px 0}
        .muted{color:#6b7280;margin:0 0 16px 0}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th,td{border:1px solid #e5e7eb;padding:8px;text-align:left}
        th{background:#f9fafb}
        .kpis{display:flex;gap:16px;margin:16px 0;flex-wrap:wrap}
        .kpi{border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px}
      </style>
    `;

    const k = this.kpi;
    const showSalesKpis = this.reportType !== 'inventory-snapshot';
    const kpiHtml = showSalesKpis ? `
      <div class="kpis">
        <div class="kpi"><b>Revenue</b><div>₹${Math.round(k.revenue).toLocaleString()}</div></div>
        <div class="kpi"><b>Orders</b><div>${k.orders}</div></div>
        <div class="kpi"><b>AOV</b><div>₹${Math.round(k.aov).toLocaleString()}</div></div>
        <div class="kpi"><b>Customers</b><div>${k.customers}</div></div>
      </div>
    ` : '';

    const table = data && data.length ? `
      <table>
        <thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
        <tbody>${data.map(r => `<tr>${cols.map(c => `<td>${r[c] ?? ''}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    ` : `<div class="muted">No data for the selected range.</div>`;

    const w = window.open('', '_blank', 'width=1024,height=768');
    if (!w) return;
    w.document.write(`<html><head><title>${title}</title>${style}</head><body>`);
    w.document.write(`<h2>${title}</h2>`);
    w.document.write(`<div class="muted">${this.labelForGroup(this.groupBy)}</div>`);
    w.document.write(kpiHtml);
    w.document.write(table);
    w.document.write(`</body></html>`);
    w.document.close(); w.focus(); w.print();
  }

  /* ============================ UI helpers ======================= */
  labelForType(t: string) {
    const map: Record<string, string> = {
      'sales-summary': 'Sales Summary',
      'product-performance': 'Product Performance',
      'category-performance': 'Category Performance',
      'customers-ltv': 'Customers (LTV)',
      'orders-detailed': 'Orders (Detailed)',
      'inventory-snapshot': 'Inventory Snapshot',
      'gst-monthly': 'GST (Monthly)'
    };
    return map[t] || t;
  }
  labelForGroup(g: 'day' | 'week' | 'month') {
    return g === 'day' ? 'Grouped by Day' : g === 'week' ? 'Grouped by Week' : 'Grouped by Month';
  }
  opacityWeekday(row: { revenue: number }) {
    const base = this.kpi.revenue || 1;
    return Math.min(1, (row.revenue / base) * 4 + 0.1);
  }
  opacityHour(row: { aov: number }) {
    const base = (this.kpi.aov || 1) * 2;
    return Math.min(1, (row.aov / base) + 0.1);
  }
  prettyHour(h: number) {
    const a = h === 0 ? 12 : (h > 12 ? h - 12 : h);
    const sfx = h < 12 ? 'AM' : 'PM';
    return `${a}:00 ${sfx}`;
  }

  // date helpers
  private addDays(d: Date, days: number) { const x = new Date(d); x.setDate(x.getDate() + days); return x; }
  toYmd(d: Date) { return formatDate(d, 'yyyy-MM-dd', 'en-IN'); }
  private parseYmd(s: string) { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); }
  private prettyDate(s: string) { return formatDate(this.parseYmd(s), 'MMM d, y', 'en-IN'); }
  private getWeekNumber(d: Date): number {
    const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = target.getUTCDay() || 7;
    target.setUTCDate(target.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
    return Math.ceil(((+target - +yearStart) / 86400000 + 1) / 7);
  }

  // simple notifier (replace with your ToastService if available)
  private notify(msg: string, type: 'success'|'error'|'info' = 'info') {
    console[type === 'error' ? 'error' : 'log'](msg);
    alert(msg);
  }

  /* ===================== Advanced UI Add-ons ===================== */
  // Drawer / column manager / presets / search / inspector

  // --- UI state ---
  drawerOpen = false;
  colPickerOpen = false;
  presetOpen = false;
  presetName = '';
  presetList: string[] = [];
  tableQuery = '';
  selectedRow: any = null;

  // Column visibility memory (per reportType)
  private colKey(type: string) { return `report_cols_${type}`; }
  isColVisibleMap = new Map<string, boolean>();

  toggleColPicker(){ this.colPickerOpen = !this.colPickerOpen; }
  isColVisible(key: string){ return this.isColVisibleMap.get(key) !== false; }
  toggleColumn(key: string, checked: boolean | null | undefined){
    const val = !!checked;
    this.isColVisibleMap.set(key, val);
    localStorage.setItem(this.colKey(this.reportType), JSON.stringify(Object.fromEntries(this.isColVisibleMap)));
  }
  showAllColumns(){
    if (!this.rows?.length) return;
    Object.keys(this.rows[0]).forEach(k=>this.isColVisibleMap.set(k,true));
    localStorage.setItem(this.colKey(this.reportType), JSON.stringify(Object.fromEntries(this.isColVisibleMap)));
  }
  hideAllColumns(){
    if (!this.rows?.length) return;
    Object.keys(this.rows[0]).forEach(k=>this.isColVisibleMap.set(k,false));
    localStorage.setItem(this.colKey(this.reportType), JSON.stringify(Object.fromEntries(this.isColVisibleMap)));
  }

  // Restore prefs after computing rows
  private restoreColumnPrefs(){
    const raw = localStorage.getItem(this.colKey(this.reportType));
    if (!this.rows?.length) { this.isColVisibleMap.clear(); return; }
    if (raw){
      const obj = JSON.parse(raw) || {};
      Object.keys(this.rows[0]).forEach(k=>{
        this.isColVisibleMap.set(k, obj[k] !== false);
      });
    } else {
      Object.keys(this.rows[0]).forEach(k=>this.isColVisibleMap.set(k,true));
    }
  }

  // Simple client-side search
  filteredRows(): any[] {
    if (!this.rows?.length) return [];
    const q = (this.tableQuery || '').toLowerCase().trim();
    if (!q) return this.rows;
    const keys = Object.keys(this.rows[0]);
    return this.rows.filter(r => keys.some(k => String(r[k] ?? '').toLowerCase().includes(q)));
  }

  // Row inspector
  selectRow(row: any){ this.selectedRow = row; }
  copyCell(val: any){
    try { navigator.clipboard.writeText(String(val ?? '')); } catch {}
  }

  // Available filter values (built from loaded data)
  availableStatuses: string[] = [];
  availableChannels: string[] = [];
  availableCategories: string[] = [];

  // Build available lists after fetch()
  private rebuildAvailableFilters(){
    const st = new Set<string>(); const ch = new Set<string>(); const cat = new Set<string>();
    this.orders.forEach(o => {
      if (o.status) st.add(o.status);
      if (o.channel) ch.add(o.channel);
      (o.items || []).forEach(i => { if (i.category) cat.add(i.category); });
    });
    this.availableStatuses = Array.from(st);
    this.availableChannels = Array.from(ch);
    this.availableCategories = Array.from(cat);
  }

  // Toggle filters (strict string[])
  toggleStatus(s: string){
    const i = this.statusFilter.indexOf(s); if (i >= 0) this.statusFilter.splice(i,1); else this.statusFilter.push(s);
  }
  toggleChannel(s: string){
    const i = this.channelFilter.indexOf(s); if (i >= 0) this.channelFilter.splice(i,1); else this.channelFilter.push(s);
  }
  toggleCategory(s: string){
    const i = this.categoryFilter.indexOf(s); if (i >= 0) this.categoryFilter.splice(i,1); else this.categoryFilter.push(s);
  }
  applyFilters(){ this.fetch(); }
  clearAllFilters(){
    this.statusFilter = []; this.channelFilter = []; this.categoryFilter = []; this.minTotalFilter = undefined;
    this.fetch();
  }

  // Inventory KPIs (calculated after compute)
  invKpi = { products: 0, totalStock: 0, lowStock: 0, soldThisPeriod: 0 };
  private computeInventoryKpi(){
    if (this.reportType !== 'inventory-snapshot') { this.invKpi = { products:0,totalStock:0,lowStock:0,soldThisPeriod:0 }; return; }
    const totalStock = this.products.reduce((a,p)=> a + (typeof p.totalInventory === 'number' ? p.totalInventory : 0), 0);
    const lowStock = this.products.filter(p => typeof p.totalInventory === 'number' && p.totalInventory <= 5).length;
    const soldMap = new Map<string, number>();
    this.orders.forEach(o => (o.items||[]).forEach(i => soldMap.set(i.id, (soldMap.get(i.id)||0) + (i.quantity||0))));
    const soldThisPeriod = Array.from(soldMap.values()).reduce((a,b)=>a+b,0);
    this.invKpi = { products: this.products.length, totalStock, lowStock, soldThisPeriod };
  }

  // Presets (save/load to localStorage)
  private presetKey = 'report_presets_v1';
  private loadPresetList(){
    const obj = JSON.parse(localStorage.getItem(this.presetKey) || '{}');
    this.presetList = Object.keys(obj);
  }
  savePreset(){
    const name = (this.presetName || '').trim();
    if (!name) return;
    const obj = JSON.parse(localStorage.getItem(this.presetKey) || '{}');
    obj[name] = {
      reportType: this.reportType, groupBy: this.groupBy,
      startStr: this.startStr, endStr: this.endStr,
      statusFilter: this.statusFilter, channelFilter: this.channelFilter,
      categoryFilter: this.categoryFilter, minTotalFilter: this.minTotalFilter,
      columns: Object.fromEntries(this.isColVisibleMap)
    };
    localStorage.setItem(this.presetKey, JSON.stringify(obj));
    this.presetName = '';
    this.loadPresetList();
  }
  loadPreset(name: string){
    const obj = JSON.parse(localStorage.getItem(this.presetKey) || '{}');
    const p = obj[name]; if (!p) return;
    this.reportType    = p.reportType || this.reportType;
    this.groupBy       = p.groupBy || this.groupBy;
    this.startStr      = p.startStr || this.startStr;
    this.endStr        = p.endStr || this.endStr;
    this.statusFilter  = Array.isArray(p.statusFilter) ? p.statusFilter : [];
    this.channelFilter = Array.isArray(p.channelFilter) ? p.channelFilter : [];
    this.categoryFilter= Array.isArray(p.categoryFilter) ? p.categoryFilter : [];
    this.minTotalFilter= typeof p.minTotalFilter === 'number' ? p.minTotalFilter : undefined;
    // columns restored after compute (when rows exist)
    this.fetch();
  }
  deletePreset(name: string){
    const obj = JSON.parse(localStorage.getItem(this.presetKey) || '{}');
    delete obj[name]; localStorage.setItem(this.presetKey, JSON.stringify(obj));
    this.loadPresetList();
  }

  onColumnToggleChange(key: string, ev: Event) {
  const input = ev.target as HTMLInputElement | null;
  const checked = !!input?.checked;
  this.toggleColumn(key, checked);
}

}
