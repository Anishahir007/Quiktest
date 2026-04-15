import { Component, OnInit, signal, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  setDoc,
  collection,
  addDoc,
  Timestamp,
  query,
  orderBy,
  limit,
} from '@angular/fire/firestore';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { BaseChartDirective } from 'ng2-charts';
import type { ChartData, ChartOptions } from 'chart.js';
import 'chart.js/auto';

/* ---------------------- Types ---------------------- */
type TabKey = 'overview' | 'products' | 'orders' | 'subscriptions' | 'settings' | 'activity';

interface OrderItem { productId?: string; qty?: number; price?: number; total?: number; }
interface OrderDoc {
  id: string;
  orderNumber?: string;
  customerName?: string;
  customerId?: string;
  total?: number;
  subtotal?: number;
  discounts?: number;
  returns?: number;
  shipping?: number;
  taxes?: number;
  cost?: number;
  channel?: string;
  status?: string;
  createdAt?: Timestamp | any;
  items?: OrderItem[];
}

interface ProductDoc {
  id: string;
  name?: string;
  category?: string;
  price?: number;
  createdAt?: Timestamp | any;
  status?: string;
  photos?: string[];
  totalSold?: number;
}

interface SubscriptionDoc {
  id: string;
  plan?: string;
  startDate?: Timestamp | any;
  endDate?: Timestamp | any;
  amount?: number;
  status?: string;
}

interface StoreDoc {
  id: string;
  name?: string;
  slug?: string;
  type?: string;
  email?: string;
  phone?: string;
  logoUrl?: string;
  status?: string;
  emailVerified?: boolean;
  createdAt?: Timestamp | any;
  validUpto?: Timestamp | any;
  subscriptionPlan?: string;
  gstNo?: string;
  address?: string;
  currency?: string;
}

interface CustomerInsight {
  name: string;
  totalSpent: number;
  orderCount: number;
}

interface StoreActivity {
  id?: string;
  type?: 'order' | 'status_change' | 'setting_update' | 'product_add' | string;
  description?: string;
  timestamp?: Timestamp | any;
}

/* ---------------------- Component ---------------------- */
@Component({
  selector: 'app-view-store',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BaseChartDirective],
  templateUrl: './view-store.component.html',
  styleUrls: ['./view-store.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ViewStoreComponent implements OnInit {
  // route/store
  storeId = '';
  storeData: StoreDoc | null = null;
  loading = true;
  savingSettings = false;
  sendingOwnerReset = false;

  // tabs
  tabs: TabKey[] = ['overview','products','orders','subscriptions','settings','activity'];
  activeTab = signal<TabKey>('overview');

  // collections
  products: ProductDoc[] = [];
  orders: OrderDoc[] = [];
  subscriptions: SubscriptionDoc[] = [];
  settingsObj: Record<string, any> = {};
  storeActivities: StoreActivity[] = [];

  // searches (plain strings for ngModel)
  productSearchTerm: string = '';
  orderSearchTerm: string = '';

  // insights
  customerInsights: CustomerInsight[] = [];
  showInsights = signal<boolean>(false);

  // chart (30-day revenue)
  salesChartData: ChartData<'line'> = { labels: [], datasets: [] };
  salesChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom' } },
    elements: { line: { tension: 0.35 } },
    scales: { x: { grid: { display: false } }, y: { ticks: { precision: 0 } } }
  };

  // editable settings model for the form
  editableSettings: Record<string, any> = {};

  /** Theme options for storefront (same as store theme settings). */
  themeOptions: { id: 'classic' | 'modern' | 'minimal'; name: string }[] = [
    { id: 'classic', name: 'Classic' },
    { id: 'modern', name: 'Modern' },
    { id: 'minimal', name: 'Minimal' },
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService,
    public router: Router,
    private authService: AuthService
  ) {}

  /* ------------------ computed helpers ------------------ */
  get totalRevenue(): number {
    return this.orders.reduce((s, o) => s + (o.total || 0), 0);
  }
  get productsCount(): number { return this.products.length; }
  get ordersCount(): number { return this.orders.length; }

  /* ------------------ lifecycle ------------------ */
  async ngOnInit() {
    try {
      const id = this.route.snapshot.paramMap.get('storeId');
      if (!id) { this.toast.show('Invalid store ID', 'error'); return; }
      this.storeId = id;
      await this.loadStoreDetails();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to initialize store view', 'error');
    }
  }

  /* ------------------ load data ------------------ */
  async loadStoreDetails() {
    this.loading = true;
    try {
      const storeRef = doc(this.firestore, 'stores', this.storeId);
      const storeSnap = await getDoc(storeRef);
      if (!storeSnap.exists()) { this.toast.show('Store not found', 'error'); return; }
      this.storeData = { id: storeSnap.id, ...(storeSnap.data() as any) } as StoreDoc;

      // Fetch commonly needed subcollections in parallel
      await Promise.all([
        this.fetchCollection('products'),
        this.fetchCollection('orders'),
        this.fetchCollection('subscriptions'),
        this.fetchCollection('settings'),
        this.fetchCollection('activity')
      ]);

      // derived data
      this.prepareCustomerInsights();
      this.prepareSalesChart();
      this.computeTopProducts();

      // prepare editable settings for the form
      const themeValue = await this.loadStoreTheme();
      this.editableSettings = {
        name: this.storeData?.name || '',
        email: this.storeData?.email || '',
        phone: this.storeData?.phone || '',
        type: this.storeData?.type || '',
        status: this.storeData?.status || '',
        gstNo: this.storeData?.gstNo || '',
        address: this.storeData?.address || '',
        currency: this.storeData?.currency || 'INR',
        validUpto: this.storeData?.validUpto ? this.normalizeTimestamp(this.storeData.validUpto)?.toISOString().slice(0,10) : '',
        theme: themeValue,
      };

    } catch (err) {
      console.error('loadStoreDetails', err);
      this.toast.show('Failed to load store details', 'error');
    } finally {
      this.loading = false;
    }
  }

  /* ------------------ fetch collections ------------------ */
  async fetchCollection(type: 'products' | 'orders' | 'subscriptions' | 'settings' | 'activity') {
    try {
      const colPath = collection(this.firestore, 'stores', this.storeId, type);
      // For activity we want latest first
      let snap;
      if (type === 'activity') {
        const q = query(colPath, orderBy('timestamp', 'desc'), limit(100));
        snap = await getDocs(q);
      } else if (type === 'orders') {
        snap = await getDocs(query(colPath, orderBy('createdAt', 'desc'), limit(500)));
      } else if (type === 'products') {
        snap = await getDocs(query(colPath, limit(500)));
      } else {
        snap = await getDocs(query(colPath, limit(100)));
      }

      switch (type) {
        case 'products':
          this.products = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) } as ProductDoc));
          break;
        case 'orders':
          this.orders = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) } as OrderDoc));
          break;
        case 'subscriptions':
          this.subscriptions = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) } as SubscriptionDoc));
          // fallback default subscription when not present
          if (this.subscriptions.length === 0 && this.storeData) {
            this.subscriptions = [{
              id: 'default',
              plan: this.storeData.subscriptionPlan || '1-Year Plan',
              startDate: this.storeData.createdAt,
              endDate: this.storeData.validUpto,
              amount: 0,
              status: this.storeData.status === 'active' ? 'Active' : 'Inactive'
            }];
          }
          break;
        case 'settings':
          // settings subcollection is saved as multiple docs (settings/general etc).
          // We'll merge them into an object.
          this.settingsObj = snap.docs.reduce((acc, d) => ({ ...acc, ...(d.data() as any) }), {});
          break;
        case 'activity':
          this.storeActivities = snap.docs
            .map(d => ({ id: d.id, ...(d.data() as any) } as StoreActivity))
            .sort((a,b) => (b.timestamp?.toDate?.()?.getTime?.() || 0) - (a.timestamp?.toDate?.()?.getTime?.() || 0));
          break;
      }
    } catch (err) {
      console.error('fetchCollection', type, err);
      this.toast.show(`Failed to load ${type}`, 'error');
    }
  }

  /* ------------------ search / filtered lists ------------------ */
  get filteredProducts(): ProductDoc[] {
    const term = (this.productSearchTerm || '').trim().toLowerCase();
    if (!term) return this.products;
    return this.products.filter(p =>
      (p.name || '').toLowerCase().includes(term) ||
      (p.category || '').toLowerCase().includes(term) ||
      (p.id || '').toLowerCase().includes(term)
    );
  }

  get filteredOrders(): OrderDoc[] {
    const term = (this.orderSearchTerm || '').trim().toLowerCase();
    if (!term) return this.orders;
    return this.orders.filter(o =>
      (o.customerName || '').toLowerCase().includes(term) ||
      (o.status || '').toLowerCase().includes(term) ||
      (o.id || '').toLowerCase().includes(term) ||
      (o.orderNumber || '').toLowerCase().includes(term)
    );
  }

  /* ------------------ insights ------------------ */
  prepareCustomerInsights() {
    const map: Record<string, CustomerInsight> = {};
    for (const o of this.orders) {
      const name = (o.customerName || 'Guest').trim();
      if (!map[name]) map[name] = { name, totalSpent: 0, orderCount: 0 };
      const amt = typeof o.total === 'number' ? o.total : Number(o.total || 0);
      map[name].totalSpent += amt;
      map[name].orderCount += 1;
    }
    this.customerInsights = Object.values(map).sort((a,b)=> b.totalSpent - a.totalSpent).slice(0,5);
  }

  toggleInsights() { this.showInsights.set(!this.showInsights()); }

  /* ------------------ chart ------------------ */
  prepareSalesChart(days = 30) {
    // Build last N days labels and revenue
    const labels: string[] = [];
    const revData: number[] = [];
    for (let i = days-1; i >= 0; i--) {
      const d = new Date();
      d.setHours(0,0,0,0);
      d.setDate(d.getDate() - i);
      labels.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
      // compute revenue for this date
      const total = this.orders.reduce((sum, o) => {
        const od = this.normalizeTimestamp(o.createdAt);
        if (!od) return sum;
        if (od.getDate() === d.getDate() && od.getMonth() === d.getMonth() && od.getFullYear() === d.getFullYear()) {
          return sum + (o.total || 0);
        }
        return sum;
      }, 0);
      revData.push(Math.round(total * 100)/100);
    }

    this.salesChartData = {
      labels,
      datasets: [
        {
          label: 'Revenue',
          data: revData,
          borderColor: '#007bff',
          backgroundColor: 'rgba(0,123,255,0.12)',
          fill: true,
          borderWidth: 2,
          pointRadius: 0
        }
      ]
    };
  }

  /* ------------------ top products ------------------ */
  topProducts: { id: string; name: string; photo?: string; revenue: number; qty: number; percent?: number }[] = [];
  computeTopProducts() {
    const revenueById: Record<string, number> = {};
    const qtyById: Record<string, number> = {};

    // prefer order.items if present
    for (const o of this.orders) {
      if (Array.isArray(o.items) && o.items.length) {
        for (const it of o.items) {
          const pid = (it.productId || '').toString();
          if (!pid) continue;
          const itemRev = (typeof it.total === 'number' && !isNaN(it.total)) ? it.total : ( (it.price || 0) * (it.qty || 1) );
          revenueById[pid] = (revenueById[pid] || 0) + itemRev;
          qtyById[pid] = (qtyById[pid] || 0) + (it.qty || 1);
        }
      } else {
        // fallback: if order has productId (legacy)
        const pid = (o as any).productId;
        if (pid) {
          const id = pid.toString();
          const orderRev = o.total || 0;
          revenueById[id] = (revenueById[id] || 0) + orderRev;
          qtyById[id] = (qtyById[id] || 0) + 1;
        }
      }
    }

    let arr = Object.keys(revenueById).map(id => {
      const prod = this.products.find(p => p.id === id);
      return {
        id,
        name: prod?.name || 'Unknown',
        photo: prod?.photos?.[0],
        revenue: revenueById[id],
        qty: qtyById[id] || 0
      };
    });

    if (!arr.length) {
      // fallback: use products totalSold * price
      arr = this.products
        .filter(p => (p.totalSold || 0) > 0)
        .map(p => ({ id: p.id!, name: p.name||'—', photo: p.photos?.[0], revenue: (p.totalSold! * (p.price||0)), qty: p.totalSold || 0 }));
    }

    const top = arr.sort((a,b)=> b.revenue - a.revenue).slice(0,6);
    const max = top[0]?.revenue || 1;
    this.topProducts = top.map(t => ({ ...t, percent: Math.max(6, Math.min(100, Math.round((t.revenue/max)*100))) }));
  }

  /** Load current storefront theme from stores/{storeId}/settings/theme. */
  private async loadStoreTheme(): Promise<'classic' | 'modern' | 'minimal'> {
    try {
      const themeRef = doc(this.firestore, 'stores', this.storeId, 'settings', 'theme');
      const themeSnap = await getDoc(themeRef);
      if (themeSnap.exists()) {
        const data = themeSnap.data() as any;
        const t = data['theme'];
        if (t === 'classic' || t === 'modern' || t === 'minimal') return t;
      }
      const storeData = this.storeData as any;
      if (storeData?.theme === 'classic' || storeData?.theme === 'modern' || storeData?.theme === 'minimal') {
        return storeData.theme;
      }
    } catch (_) {}
    return 'classic';
  }

  /* ------------------ settings / updates ------------------ */
  async saveSettings() {
    if (!this.storeData) return;
    try {
      this.savingSettings = true;
      const ref = doc(this.firestore, 'stores', this.storeId);
      const payload: any = {
        name: this.editableSettings['name'],
        email: String(this.editableSettings['email'] || '')
          .trim()
          .toLowerCase(),
        phone: this.editableSettings['phone'],
        type: this.editableSettings['type'],
        gstNo: this.editableSettings['gstNo'],
        address: this.editableSettings['address'],
        currency: this.editableSettings['currency'],
        status: this.editableSettings['status']
      };
      if (this.editableSettings['validUpto']) {
        payload.validUpto = Timestamp.fromDate(new Date(this.editableSettings['validUpto']));
      }
      await updateDoc(ref, payload);

      // Save theme to stores/{storeId}/settings/theme
      const themeValue = this.editableSettings['theme'];
      if (themeValue === 'classic' || themeValue === 'modern' || themeValue === 'minimal') {
        const themeRef = doc(this.firestore, 'stores', this.storeId, 'settings', 'theme');
        await setDoc(themeRef, {
          theme: themeValue,
          themeUpdatedAt: Timestamp.now(),
        }, { merge: true });
      }

      this.toast.show('Settings saved', 'success');

      // Update local storeData in-place — no need to re-fetch all 1200+ docs
      if (this.storeData) {
        this.storeData = {
          ...this.storeData,
          name: payload.name,
          email: payload.email,
          phone: payload.phone,
          type: payload.type,
          status: payload.status,
          gstNo: payload.gstNo,
          address: payload.address,
          currency: payload.currency,
          ...(payload.validUpto ? { validUpto: payload.validUpto } : {})
        };
      }

      // write activity entry (also pushes to local storeActivities)
      await this.createActivityLog('setting_update', 'Store settings updated by admin.');
    } catch (err) {
      console.error('saveSettings', err);
      this.toast.show('Failed to save settings', 'error');
    } finally {
      this.savingSettings = false;
    }
  }

  async toggleStoreStatus() {
    if (!this.storeData) return;
    const newStatus = this.storeData.status === 'active' ? 'inactive' : 'active';
    try {
      await updateDoc(doc(this.firestore, 'stores', this.storeId), { status: newStatus });
      this.storeData.status = newStatus;
      this.toast.show(`Store marked ${newStatus}`, 'success');
      await this.createActivityLog('status_change', `Store status changed to ${newStatus}`);
    } catch (err) {
      console.error('toggleStoreStatus', err);
      this.toast.show('Failed to update status', 'error');
    }
  }

  async markEmailAsVerified() {
    if (!this.storeData) return;
    try {
      await updateDoc(doc(this.firestore, 'stores', this.storeId), { emailVerified: true });
      this.storeData.emailVerified = true;
      this.toast.show('Email marked as verified', 'success');
      await this.createActivityLog('setting_update', 'Email manually marked as verified by admin.');
    } catch (err) {
      console.error('markEmailAsVerified', err);
      this.toast.show('Failed to mark email verified', 'error');
    }
  }

  /** Same Firebase flow as login “Forgot password” — works for store-admin and all email/password users. */
  sendOwnerPasswordReset(): void {
    const raw =
      (this.editableSettings['email'] || this.storeData?.email || '').trim();
    const email = raw.toLowerCase();
    if (!email) {
      this.toast.show('No store email on file', 'error');
      return;
    }
    this.sendingOwnerReset = true;
    this.authService.sendPasswordResetEmail(email).subscribe({
      next: () => {
        this.sendingOwnerReset = false;
        this.toast.show(
          'Password reset link sent to the store email. Owner can set a new password from the email.',
          'success'
        );
        void this.createActivityLog(
          'setting_update',
          `Password reset email sent to store owner (${email}) by admin.`
        );
      },
      error: (err: any) => {
        this.sendingOwnerReset = false;
        const code = String(err?.code || '');
        if (code === 'auth/user-not-found') {
          this.toast.show(
            err?.message ||
              'No login account found for this email. Check the email or recreate the owner user.',
            'error'
          );
        } else if (code === 'auth/no-email-password-provider') {
          this.toast.show(err?.message || 'This account does not use email/password.', 'error');
        } else if (
          code === 'auth/unauthorized-continue-uri' ||
          code === 'auth/invalid-continue-uri'
        ) {
          this.toast.show(
            'Add your admin app domain under Firebase → Authentication → Authorized domains.',
            'error'
          );
        } else {
          console.error('sendOwnerPasswordReset', err);
          this.toast.show(err?.message || 'Could not send reset email', 'error');
        }
      }
    });
  }

  /* ------------------ activity log helper ------------------ */
  private async createActivityLog(type: string, description: string) {
    try {
      const colRef = collection(this.firestore, 'stores', this.storeId, 'activity');
      const payload: StoreActivity = {
        type,
        description,
        timestamp: Timestamp.now()
      };
      await addDoc(colRef, payload);
      // also push locally (optimistic UI)
      this.storeActivities.unshift({ ...(payload as any), id: `${Date.now()}` });
    } catch (err) {
      console.error('createActivityLog', err);
    }
  }

  /* ------------------ utilities ------------------ */
  normalizeTimestamp(ts: any): Date | null {
    if (!ts) return null;
    if (typeof ts?.toDate === 'function') return ts.toDate();
    if (ts?.seconds) return new Date(ts.seconds * 1000);
    if (typeof ts === 'number') return new Date(ts);
    const d = new Date(ts); return isNaN(d.getTime()) ? null : d;
  }

  timeAgo(ts?: any): string {
    if (!ts) return '';
    const d = this.normalizeTimestamp(ts);
    if (!d) return '';
    const diff = Date.now() - d.getTime();
    const SEC=1000, MIN=60*SEC, HOUR=60*MIN, DAY=24*HOUR;
    if (diff < MIN) return 'Just now';
    if (diff < HOUR) { const m=Math.floor(diff/MIN); return `${m} min${m>1?'s':''} ago`; }
    if (diff < DAY) { const h=Math.floor(diff/HOUR); return `${h} hr${h>1?'s':''} ago`; }
    const days = Math.floor(diff/DAY); return `${days} day${days>1?'s':''} ago`;
  }

  // safe numeric helper
  private num(v: any, fallback = 0) {
    const n = Number(v); return isNaN(n) ? fallback : n;
  }

  /* ------------------ reorder / refresh helpers ------------------ */
  async refreshAll() {
    await this.loadStoreDetails();
  }
}
