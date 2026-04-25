import {
  Component,
  OnInit,
  ViewEncapsulation,
  AfterViewInit,
  NgZone,
  OnDestroy,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Firestore,
  doc,
  getDoc,
  collection,
  addDoc,
  query,
  where,
  Timestamp,
  getDocs,
  updateDoc,
  deleteDoc
} from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CommonModule, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartOptions } from 'chart.js';
import { Calendar } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';

@Component({
  selector: 'app-view',
  standalone: true,
  imports: [CommonModule, FormsModule, BaseChartDirective],
  templateUrl: './view.component.html',
  styleUrls: ['./view.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ViewComponent implements OnInit, AfterViewInit, OnDestroy {
  storeId = '';
  customerId = '';
  loading = true;

  customer: any = null;

  /** Prefer `customerGstNumber`; older leads may only have `gstNumber` when no transporter is set. */
  displayCustomerGstin(c: any): string {
    if (!c) return '—';
    const explicit = String(c.customerGstNumber || c.gstin || '').trim();
    if (explicit) return explicit;
    const hasTransporter = !!(
      String(c.transporterName || '').trim() || String(c.transportMasterId || '').trim()
    );
    if (!hasTransporter) {
      const legacy = String(c.gstNumber || '').trim();
      if (legacy) return legacy;
    }
    return '—';
  }
  currentUserRole: string = '';
  currentUserId: string = '';
  currentUserName: string = '';
  notes: any[] = [];
  reminders: any[] = [];
  emailLogs: any[] = [];
  orders: any[] = [];

  // Lead owner (assignee) — LEAD-LEVEL ONLY
  teamUsers: Array<{id:string; name:string; email?:string; role?:string; roleDisplay?: string; active?:boolean}> = [];
  assignedToUserId: string = '';
  assignedToName: string = '';
  assignedAt: Date | null = null;
  selectedAssigneeId: string = '';

  clv = 0;
  aov = 0;
  lastPurchaseDate = '';
  repeatIntervalDays = 0;
  mostPurchasedProduct = '';
  paymentReceived = 0;
  paymentPending = 0;

  // This property holds the final, MERGED list of tags for display.
  autoTags: string[] = [];
  topProducts: { [key: string]: { count: number; value: number } } = {};
  
  // 🔑 MANUAL TAGGING STATE (Saved/loaded from customer document)
  manualTags: string[] = [];
  manualTagInput: string = '';
  
  newNote = '';
  newReminder = '';
  reminderDate = '';
  selectedReminderDate: string = '';
  newReminderType: string = 'general';

  chartType: 'line' | 'bar' = 'line';
  chartLoading = true;
  private calendarInstance: Calendar | null = null;
  private ro?: ResizeObserver;

  selectedReminder: any = {
    id: '',
    text: '',
    dueDate: new Date(),
    type: 'general'
  };

  // ===== Pipeline / header chips =====
  pipelineStage: 'new'|'contacted'|'qualified'|'won'|'lost' = 'new';

  // ===== Discount workflow =====
  discountForm = {
    percent: '' as string | number,
    note: ''
  };
  discountMeta: any = null;

  // ===== Credit plan workflow (advance + credit limit) =====
  creditPlanForm = {
    advancePercent: '' as string | number,
    note: ''
  };
  creditPlanMeta: any = null;

  // ===== Lead Score & New Charts =====
  leadScore = 0;
  estCloseDays = 30;             
  estCloseText = 'medium confidence';

  leadGaugeData: ChartData<'doughnut'> = {
    labels: ['Score', 'Remain'],
    datasets: [{ data: [0, 100], borderWidth: 0 }]
  };
  leadGaugeOptions: ChartOptions<'doughnut'> = {
    cutout: '70%',
    rotation: -90,
    circumference: 180,
    plugins: { legend: { display: false } }
  };

  forecastBarData: ChartData<'bar'> = {
    labels: ['New', 'Contacted', 'Qualified', 'Won', 'Lost'],
    datasets: [{ label: 'Win %', data: [10, 30, 60, 95, 5] }]
  };
  forecastBarOptions: ChartOptions<'bar'> = {
    responsive: true,
    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.parsed.y}%` } } },
    scales: { y: { beginAtZero: true, max: 100, ticks: { callback: (v) => `${v}%` } } }
  };

  funnelBarData: ChartData<'bar'> = {
    labels: ['Touchpoints', 'Qualified', 'Proposals', 'Won'],
    datasets: [{ label: 'Count', data: [0,0,0,0] }]
  };
  funnelBarOptions: ChartOptions<'bar'> = {
    responsive: true,
    indexAxis: 'y',
    plugins: { legend: { display: false } },
    scales: { x: { beginAtZero: true, suggestedMax: 5 } }
  };

  productBarData: ChartData<'bar'> = { labels: [], datasets: [{ label: 'Win Likelihood %', data: [] }] };
  productBarOptions: ChartOptions<'bar'> = {
    responsive: true,
    plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true, max: 100, ticks: { callback: v => `${v}%` } } }
  };

  paymentDoughnutData: ChartData<'doughnut'> = {
    labels: ['Received', 'Pending'],
    datasets: [{ data: [0, 0] }]
  };
  doughnutOptions: ChartOptions<'doughnut'> = { plugins: { legend: { position: 'bottom' } } };

  revenueChartData: ChartConfiguration<'line'|'bar'>['data'] = { labels: [], datasets: [] };
  revenueChartOptions: ChartOptions<'line'|'bar'> = {
    responsive: true,
    plugins: { legend: { display: false } },
    scales: {
      x: { title: { display: true, text: 'Date' }, ticks: { color: '#6b7280' } },
      y: { title: { display: true, text: 'Value (₹)' }, ticks: { color: '#6b7280' }, beginAtZero: true }
    }
  };

  private _showCalendarView: boolean = true;
  get showCalendarView(): boolean { return this._showCalendarView; }
  set showCalendarView(value: boolean) {
    this._showCalendarView = value;
    if (value) setTimeout(() => this.renderCalendar(), 100);
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService,
    private zone: NgZone,
    private authSvc: AuthService
  ) {}

  ngOnInit(): void {
    // CRM is under loadChildren so slug may be one level higher; also fallback to URL parse
    let slug = this.route.parent?.parent?.parent?.snapshot?.paramMap?.get('slug') ?? null;
    if (!slug) slug = this.getSlugFromRouteTree(this.route);
    if (!slug && typeof window !== 'undefined') {
      const pathParts = window.location.pathname.split('/').filter(Boolean);
      const idx = pathParts.indexOf('stores');
      if (idx !== -1 && pathParts[idx + 1]) slug = pathParts[idx + 1];
    }
    const customerId = this.route.snapshot.paramMap.get('id');

    if (!slug || !customerId) {
      this.toast.show('Invalid customer path', 'error');
      return;
    }

    this.storeId = slug;
    this.customerId = customerId;
    this.initPage();
  }

  /** Returns to CRM list; filters are restored from session (saved when leaving the list). */
  backToAllLeads(): void {
    if (!this.storeId) return;
    this.router.navigate(['/stores', this.storeId, 'crm']);
  }

  private async initPage(): Promise<void> {
    try {
      this.currentUserId = String((await this.authSvc.getCurrentUserId()) || '');
      this.currentUserRole = await this.resolveEffectiveCurrentUserRole();
    } catch {
      this.currentUserRole = '';
      this.currentUserId = '';
      this.currentUserName = '';
    }
    this.loadTeam();        // load users for lead assignment
    this.loadCustomerData();
  }

  private async resolveEffectiveCurrentUserRole(): Promise<string> {
    // 1) Root role fallback
    const rootRole = String((await this.authSvc.getCurrentUserRole()) || '').trim();
    if (!this.currentUserId) return rootRole.toLowerCase();

    // 2) Prefer store-level role profile if present (e.g. "sales manager")
    try {
      const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${this.currentUserId}`);
      const storeUserSnap = await getDoc(storeUserRef);
      if (storeUserSnap.exists()) {
        const data: any = storeUserSnap.data();
        const roleProfileName = String(data?.roleProfileName || '').trim();
        if (roleProfileName) return roleProfileName.toLowerCase();
        const storeRole = String(data?.role || '').trim();
        if (storeRole) return storeRole.toLowerCase();
      }
    } catch (e) {
      console.warn('Failed to resolve store user role, using root role', e);
    }

    return rootRole.toLowerCase();
  }

  private getSlugFromRouteTree(route: ActivatedRoute): string | null {
    let r: ActivatedRoute | null = route;
    while (r) {
      const slug = r.snapshot?.paramMap?.get('slug');
      if (slug) return slug;
      r = r.parent;
    }
    return null;
  }

  ngAfterViewInit(): void {
    setTimeout(() => { if (this.showCalendarView) this.renderCalendar(); }, 300);

    this.zone.runOutsideAngular(() => {
      const root = document.querySelector('.container');
      if (!root || (window as any).ResizeObserver === undefined) return;
      this.ro = new ResizeObserver(() => {
        window.dispatchEvent(new Event('resize'));
        if (this.calendarInstance) this.calendarInstance.updateSize();
      });
      this.ro.observe(root);
    });
  }

  ngOnDestroy(): void {
    if (this.calendarInstance) this.calendarInstance.destroy();
    if (this.ro) this.ro.disconnect();
  }
  
  // ===== Assign / Team (Lead-level only) =====
  async loadTeam() {
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/users`);
      const snap = await getDocs(ref);
      const allUsers = snap.docs
        .map(d => ({ id: d.id, ...(d.data() as any) }))
        .filter(u => u.active !== false);
      const currentUser = allUsers.find((u) => String(u.id || '').trim() === this.currentUserId);
      this.currentUserName = String(currentUser?.name || currentUser?.fullName || currentUser?.email || '').trim();
      const filteredUsers = this.isSalesManagerRole
        ? allUsers.filter((u) => {
            const mappedManagerId = String(u?.managerUserId || '').trim();
            const mappedManagerName = String(u?.managerUserName || '').trim().toLowerCase();
            const roleName = this.normalizeRoleKey(String(u?.roleProfileName || u?.role || ''));
            const isSalesPerson = roleName === 'sales person';
            if (!isSalesPerson) return false;
            if (mappedManagerId && mappedManagerId === this.currentUserId) return true;
            if (!mappedManagerId && mappedManagerName && this.currentUserName) {
              return mappedManagerName === this.currentUserName.toLowerCase();
            }
            return false;
          })
        : allUsers;
      this.teamUsers = filteredUsers
        .map(u => ({
          id: u.id,
          name: u.name || u.fullName || u.email || 'User',
          email: u.email,
          role: u.role || 'User',
          roleDisplay: this.resolveRoleDisplay(u),
          active: u.active !== false
        }));
    } catch (e) {
      console.warn('Failed to load team users', e);
      this.teamUsers = [];
    }
  }

  private resolveRoleDisplay(user: any): string {
    const roleProfileName = String(user?.roleProfileName || '').trim();
    if (roleProfileName) return roleProfileName;
    const roleRaw = String(user?.role || '').trim();
    if (!roleRaw) return 'User';
    const known: Record<string, string> = {
      'store-admin': 'Store Admin',
      'sales-person': 'Sales Person',
      'inventory-manager': 'Inventory Manager',
      'store-owner': 'Store Owner'
    };
    const lower = roleRaw.toLowerCase();
    if (known[lower]) return known[lower];
    return roleRaw
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  openAssignModal() {
    if (!this.canManageLeadOwner) {
      this.toast.show('Sales Person cannot change lead owner', 'error');
      return;
    }
    this.selectedAssigneeId = this.assignedToUserId || '';
    const el = document.getElementById('assignOwnerModal');
    (window as any).bootstrap?.Modal.getOrCreateInstance(el)?.show();
  }

  async assignLead() {
    if (!this.canManageLeadOwner) {
      this.toast.show('Sales Person cannot change lead owner', 'error');
      return;
    }
    if (!this.selectedAssigneeId) return;
    const found = this.teamUsers.find(u => u.id === this.selectedAssigneeId);
    const name = found?.name || 'User';
    const payload: any = {
      assignedToUserId: this.selectedAssigneeId,
      assignedToName: name,
      assignedAt: new Date()
    };
    const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
    await updateDoc(ref, payload);
    this.assignedToUserId = payload.assignedToUserId;
    this.assignedToName = payload.assignedToName;
    this.assignedAt = payload.assignedAt;
    this.toast.show('Lead assigned', 'success');

    try {
      const notesRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/notes`);
      await addDoc(notesRef, { text: `Lead assigned to ${name}`, createdAt: new Date(), type: 'System' });
    } catch {}
  }

  async unassignLead() {
    if (!this.canManageLeadOwner) {
      this.toast.show('Sales Person cannot unassign lead', 'error');
      return;
    }
    const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
    await updateDoc(ref, { assignedToUserId: '', assignedToName: '', assignedAt: null });
    this.assignedToUserId = '';
    this.assignedToName = '';
    this.assignedAt = null;
    this.toast.show('Lead unassigned', 'success');
  }

  // ===== Data load =====
  private normalizeEmail(value: any): string {
    return String(value || '').trim().toLowerCase();
  }

  private normalizePhone(value: any): string {
    return String(value || '').replace(/\D+/g, '');
  }

  private async fetchOrdersByField(
    colPath: string,
    field: string,
    value: string,
    channelLabel: string
  ): Promise<any[]> {
    const normalized = String(value || '').trim();
    if (!normalized) return [];
    try {
      const ref = collection(this.firestore, colPath);
      const snap = await getDocs(query(ref, where(field, '==', normalized)));
      return snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        channel: d.data()['channel'] || channelLabel
      }));
    } catch {
      return [];
    }
  }

  private isOrderForCurrentCustomer(order: any): boolean {
    const orderCustomerId = String(order?.customerId || '').trim();
    if (orderCustomerId && this.customerId && orderCustomerId === this.customerId) return true;

    const customerEmail = this.normalizeEmail(this.customer?.email);
    const orderEmail = this.normalizeEmail(order?.email);
    if (customerEmail && orderEmail && customerEmail === orderEmail) return true;

    const customerPhone = this.normalizePhone(this.customer?.phone);
    const orderPhone = this.normalizePhone(
      order?.phone || order?.customerPhone || order?.mobile || order?.contactNo
    );
    if (customerPhone && orderPhone && customerPhone === orderPhone) return true;

    return false;
  }

  private async loadOrdersForCustomer(colPath: string, channelLabel: string): Promise<any[]> {
    const byCustomerId = await this.fetchOrdersByField(colPath, 'customerId', this.customerId, channelLabel);
    const byEmail = await this.fetchOrdersByField(colPath, 'email', String(this.customer?.email || '').trim(), channelLabel);
    const byPhone = await this.fetchOrdersByField(colPath, 'phone', String(this.customer?.phone || '').trim(), channelLabel);
    const byCustomerPhone = await this.fetchOrdersByField(colPath, 'customerPhone', String(this.customer?.phone || '').trim(), channelLabel);

    const dedup = new Map<string, any>();
    for (const row of [...byCustomerId, ...byEmail, ...byPhone, ...byCustomerPhone]) {
      if (!row?.id) continue;
      if (this.isOrderForCurrentCustomer(row)) dedup.set(String(row.id), row);
    }
    return Array.from(dedup.values());
  }

  async loadCustomerData() {
    this.loading = true;

    try {
      const customerRef = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      const snap = await getDoc(customerRef);
      this.customer = snap.exists() ? snap.data() : null;
      if (this.customer) {
        this.customer = {
          ...this.customer,
          activities: this.normalizeCustomerActivities((this.customer as any).activities)
        };
      }
      this.discountMeta = this.customer?.discount || null;
      this.creditPlanMeta = this.customer?.creditPlan || null;

      this.assignedToUserId = this.customer?.['assignedToUserId'] || '';
      this.assignedToName = this.customer?.['assignedToName'] || '';
      const _assignedAt = this.customer?.['assignedAt'];
      this.assignedAt = _assignedAt?.toDate?.() || (_assignedAt ? new Date(_assignedAt) : null);

      this.pipelineStage = (this.customer?.pipelineStage as any) || this.pipelineStage;
      // Backward/forward compatibility: some leads store stage in `stage` instead of `pipelineStage`
      const stageFromStageField = (this.customer?.stage as any) || '';
      if (stageFromStageField) {
        this.pipelineStage = String(stageFromStageField).toLowerCase() as any;
      }

      const activeDiscountPercent =
        this.discountMeta?.approvedPercent ?? this.discountMeta?.requestedPercent ?? this.customer?.discountPercent;
      this.discountForm.percent = activeDiscountPercent ?? '';
      this.discountForm.note = this.discountMeta?.note || '';

      const activeAdvance =
        this.creditPlanMeta?.approvedAdvancePercent ??
        this.creditPlanMeta?.requestedAdvancePercent ??
        this.creditPlanMeta?.approvedAdvanceInr ??
        this.creditPlanMeta?.requestedAdvanceInr;
      this.creditPlanForm.advancePercent = activeAdvance ?? '';
      this.creditPlanForm.note = this.creditPlanMeta?.note || '';

      // Load customer-specific regular orders (ID/phone/email based + de-dup)
      const regularOrders = await this.loadOrdersForCustomer(`stores/${this.storeId}/orders`, 'Online');
      
      // Load customer-specific boutique orders (same matching strategy)
      let boutiqueOrders: any[] = [];
      try {
        boutiqueOrders = await this.loadOrdersForCustomer(`stores/${this.storeId}/boutiqueOrders`, 'Boutique POS');
      } catch {}
      
      // Merge and sort by date (newest first)
      this.orders = [...regularOrders, ...boutiqueOrders].sort((a, b) => {
        const aDate = a.createdAt?.toDate?.() || new Date(a.createdAt || 0);
        const bDate = b.createdAt?.toDate?.() || new Date(b.createdAt || 0);
        return bDate.getTime() - aDate.getTime();
      });

      const notesRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/notes`);
      const notesSnap = await getDocs(notesRef);
      this.notes = notesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

      const remindersRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/reminders`);
      const remindersSnap = await getDocs(remindersRef);
      this.reminders = remindersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

      const emailsRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/emails`);
      const emailSnap = await getDocs(emailsRef);
      this.emailLogs = emailSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      
      // 🔑 1. Load Manual Tags (saved directly on customer document)
      this.manualTags = Array.isArray(this.customer?.manualTags) 
                        ? this.customer.manualTags.filter((t: string) => t && typeof t === 'string') 
                        : [];
      
      this.calculateOrderStats();
      // 🔑 2. Calculate Auto Tags and merge them with fetched manual tags
      this.autoTags = this.calculateAndMergeTags();
      this.updateCustomerContactedDate();

      this.leadScore = this.computeLeadScore();
      this.updateLeadGauge();
      this.updateForecastBar();
      this.updateFunnel();
      this.updatePaymentDoughnut();
      this.updateProductWinLikelihood();
      this.updateEstClose();

      if (this.showCalendarView) this.renderCalendar();
    } catch (error) {
      this.toast.show('Error loading customer data', 'error');
      console.error(error);
    }

    this.loading = false;
  }

  // ===== Stats & Charts (omitted for brevity) =====
  
  calculateOrderStats() {
    this.chartLoading = true;

    if (!this.orders?.length) {
      this.revenueChartData = { labels: [], datasets: [{ data: [], label: 'Order Value' }] };
      this.paymentReceived = 0;
      this.paymentPending = 0;
      this.chartLoading = false;
      return;
    }

    this.clv = 0;
    this.paymentReceived = 0;
    this.paymentPending = 0;
    this.topProducts = {};
    this.lastPurchaseDate = '';
    this.repeatIntervalDays = 0;

    const orderDates: Date[] = [];
    const labels: string[] = [];
    const series: number[] = [];

    for (const order of this.orders) {
      const total = order.total || 0;
      const paid = (order.payments || []).reduce((sum: any, p: { amount: any; }) => sum + (Number(p.amount) || 0), 0);
      this.paymentReceived += paid;
      this.paymentPending += Math.max(0, total - paid);

      const createdAt = order.createdAt?.toDate?.() || new Date();
      this.clv += total;
      orderDates.push(createdAt);
      labels.push(formatDate(createdAt, 'dd MMM', 'en-IN'));
      series.push(total);

      for (const item of order.items || []) {
        const name = item.name || item.productName || 'Unknown';
        const qty = item.quantity || 1;
        const value = item.total || (item.unitPrice || item.price || 0) * qty;

        if (!this.topProducts[name]) this.topProducts[name] = { count: 0, value: 0 };
        this.topProducts[name].count += qty;
        this.topProducts[name].value += value;
      }
    }

    this.aov = Math.round(this.clv / this.orders.length);

    if (orderDates.length > 1) {
      orderDates.sort((a, b) => a.getTime() - b.getTime());
      const totalGap = (orderDates[orderDates.length - 1].getTime() - orderDates[0].getTime()) / 86400000;
      this.repeatIntervalDays = Math.round(totalGap / (orderDates.length - 1));
    }

    const lastOrderDate = orderDates[orderDates.length - 1];
    if (lastOrderDate) this.lastPurchaseDate = formatDate(lastOrderDate, 'dd MMM yyyy', 'en-IN');

    this.revenueChartData = {
      labels,
      datasets: [{
        data: series,
        label: 'Order Value',
        tension: 0.4,
        borderColor: '#0c66ee',
        backgroundColor: this.chartType === 'line' ? 'rgba(12,102,238,0.1)' : '#0c66ee',
        fill: this.chartType === 'line',
        pointRadius: 4,
        pointHoverRadius: 6,
      }]
    };

    this.chartLoading = false;

    this.mostPurchasedProduct = this.getTopProductKeys().reduce((top, key) =>
      this.topProducts[key].count > (this.topProducts[top]?.count || 0) ? key : top,
      ''
    );
  }

  updatePaymentDoughnut() {
    this.paymentDoughnutData = {
      labels: ['Received', 'Pending'],
      datasets: [{ data: [this.paymentReceived, this.paymentPending] }]
    };
  }
  
  // ... (rest of the chart and stats logic omitted for brevity, assumed functional) ...
  
  renderCalendar() {
    const calendarEl = document.getElementById('calendar');
    if (!calendarEl) return;

    if (this.calendarInstance) this.calendarInstance.destroy();

    this.calendarInstance = new Calendar(calendarEl, {
      plugins: [dayGridPlugin, interactionPlugin],
      initialView: 'dayGridMonth',
      height: 'auto',
      contentHeight: 320,
      aspectRatio: 1.6,
      events: this.reminders.map(r => ({
        title: r.text,
        date: r.dueDate?.toDate?.() || r.dueDate,
        extendedProps: { type: r.type || 'general', id: r.id, text: r.text },
        backgroundColor: '#10b981',
        textColor: '#ffffff',
        borderColor: 'transparent'
      })),
      eventDidMount(info) {
        info.el.setAttribute('title', `${info.event.title} (${info.event.extendedProps['type']})`);
      },
      eventClick: (info) => {
        this.selectedReminder = {
          ...info.event.extendedProps,
          id: info.event.extendedProps['id'],
          text: info.event.extendedProps['text'],
          dueDate: info.event.start
        };
        this.selectedReminderDate = this.formatForInput(this.selectedReminder.dueDate);
        const modalEl = document.getElementById('viewReminderModal');
        (window as any).bootstrap.Modal.getOrCreateInstance(modalEl)?.show();
      }
    });

    this.calendarInstance.render();
  }
  
  private stageWeight(stage: string): number {
    const map: Record<string, number> = { new: 20, contacted: 35, qualified: 65, won: 95, lost: 5 };
    return map[stage] ?? 20;
  }

  private recencyBoost(): number {
    let latest = 0;
    const lastOrder = this.orders?.[this.orders.length - 1]?.createdAt;
    if (lastOrder?.toDate) latest = Math.max(latest, lastOrder.toDate().getTime());
    else if (lastOrder) latest = Math.max(latest, new Date(lastOrder).getTime());
    for (const n of this.notes) {
      const d = n.createdAt?.toDate?.() || n.createdAt;
      if (d) latest = Math.max(latest, new Date(d).getTime());
    }
    for (const r of this.reminders) {
      const d = r.dueDate?.toDate?.() || r.dueDate;
      if (d) latest = Math.max(latest, new Date(d).getTime());
    }
    if (!latest) return 0;
    const days = (Date.now() - latest) / 86400000;
    if (days <= 7) return 15;
    if (days <= 30) return 8;
    if (days <= 90) return 3;
    return 0;
  }

  private engagementBoost(): number {
    const touches = (this.notes?.length || 0) + (this.reminders?.length || 0);
    if (touches >= 6) return 12;
    if (touches >= 3) return 8;
    if (touches >= 1) return 4;
    return 0;
  }

  private valueBoost(): number {
    const v = this.clv;
    if (v > 100000) return 18;
    if (v > 50000)  return 12;
    if (v > 20000)  return 8;
    if (v >  5000)  return 4;
    return 0;
  }

  private computeLeadScore(): number {
    const base = this.stageWeight(this.pipelineStage);
    const score = Math.min(100, Math.round(base + this.recencyBoost() + this.engagementBoost() + this.valueBoost()));
    return score;
  }
  
  private updateLeadGauge() {
    this.leadGaugeData = {
      labels: ['Score', 'Remain'],
      datasets: [{
        data: [this.leadScore, Math.max(0, 100 - this.leadScore)],
        backgroundColor: ['#10b981', 'rgba(16,185,129,0.15)'],
        borderWidth: 0
      }]
    };
  }

  private updateForecastBar() {
    const probs = { new: 10, contacted: 30, qualified: 60, won: 95, lost: 5 };
    const labels = ['New', 'Contacted', 'Qualified', 'Won', 'Lost'];
    const values = [probs.new, probs.contacted, probs.qualified, probs.won, probs.lost];
    const idx = ['new','contacted','qualified','won','lost'].indexOf(this.pipelineStage);

    this.forecastBarData = {
      labels,
      datasets: [{
        label: 'Win %',
        data: values,
        backgroundColor: labels.map((_, i) => i === idx ? '#0ea5e9' : 'rgba(14,165,233,0.25)'),
        borderWidth: 0
      }]
    };
  }

  private updateFunnel() {
    const touchpoints = (this.notes?.length || 0) + (this.reminders?.length || 0);
    const qualified   = this.pipelineStage === 'qualified' || this.pipelineStage === 'won' ? 1 : 0;
    const proposals   = (this.reminders?.some(r => r.type === 'meeting' || r.type === 'payment') ? 1 : 0) || (this.orders?.length ? 1 : 0);
    const won         = this.pipelineStage === 'won' || (this.orders?.length > 0 ? 1 : 0);

    const t = Math.max(1, Math.min(8, touchpoints));
    const q = qualified ? Math.min(t, 3) : 0;
    const p = proposals ? Math.min(t, 2) : 0;
    const w = won ? 1 : 0;

    this.funnelBarData = {
      labels: ['Touchpoints', 'Qualified', 'Proposals', 'Won'],
      datasets: [{ label: 'Count', data: [t, q, p, w], backgroundColor: ['#e5f6ff','#cdeafe','#bfe0fd','#93c5fd'], borderWidth: 0 }]
    };

    this.funnelBarOptions = { ...this.funnelBarOptions, scales: { x: { beginAtZero: true, suggestedMax: Math.max(4, t) } } };
  }

  private updateProductWinLikelihood() {
    const keys = this.getTopProductKeys();
    if (keys.length === 0) {
      this.productBarData = { labels: [], datasets: [{ label: 'Win Likelihood %', data: [] }] };
      return;
    }

    const maxCount = Math.max(...keys.map(k => this.topProducts[k].count || 0), 1);
    const recentBoost = Math.min(15, this.recencyBoost()); 
    const leadBoost = Math.round(this.leadScore / 10); 

    const data = keys.map(k => {
      const base = Math.round((this.topProducts[k].count / maxCount) * 70); 
      return Math.min(100, base + recentBoost + leadBoost);
    });

    this.productBarData = {
      labels: keys,
      datasets: [{ label: 'Win Likelihood %', data, backgroundColor: 'rgba(16,185,129,0.35)', borderWidth: 0 }]
    };
  }

  private updateEstClose() {
    const baseDays = { new: 45, contacted: 30, qualified: 14, won: 1, lost: 90 }[this.pipelineStage] ?? 30;
    const recency = this.recencyBoost();   
    const engage  = this.engagementBoost(); 
    const scoreAdj = Math.floor((this.leadScore - 50) / 10); 

    const estimate = Math.max(1, Math.round(baseDays - recency/2 - engage/2 - scoreAdj));
    this.estCloseDays = estimate;

    if (this.leadScore >= 80) this.estCloseText = 'high confidence';
    else if (this.leadScore >= 55) this.estCloseText = 'medium confidence';
    else this.estCloseText = 'low confidence';
  }

  // ===== UI helpers =====
  leadChipClass(score: number) {
    if (score >= 80) return 'chip-high';
    if (score >= 55) return 'chip-med';
    return 'chip-low';
  }

  savePipelineStage() {
    if (!this.canChangeLeadStage) {
      this.toast.show('Sales Person cannot change lead stage', 'error');
      return;
    }
    if (!this.customerId) return;
    const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
    updateDoc(ref, { pipelineStage: this.pipelineStage, stage: this.pipelineStage }).catch(() => {});
    this.leadScore = this.computeLeadScore();
    this.updateLeadGauge();
    this.updateForecastBar();
    this.updateFunnel();
    this.updateProductWinLikelihood();
    this.updateEstClose();
  }

  private stripUndefined(value: any): any {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (Array.isArray(value)) return value;
    if (typeof value === 'object') {
      const out: any = {};
      for (const [k, v] of Object.entries(value)) {
        if (v === undefined) continue;
        out[k] = v;
      }
      return out;
    }
    return value;
  }

  async saveLeadExtraFields() {
    if (!this.customerId) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);

      const gstPercentRaw = this.customer?.gstPercent;
      const gstPercent =
        gstPercentRaw === '' || gstPercentRaw === null || gstPercentRaw === undefined
          ? null
          : Number(gstPercentRaw);

      const payload: any = {
        transporterName: this.customer?.transporterName || '',
        customerGstNumber: this.customer?.customerGstNumber || '',
        gstNumber: this.customer?.gstNumber || '',
        gstPercent,
        agencyName: this.customer?.agencyName || '',
        dateOfBirth: String(this.customer?.dateOfBirth || '').trim() || '',
        anniversaryDate: String(this.customer?.anniversaryDate || '').trim() || ''
      };

      await updateDoc(ref, this.stripUndefined(payload));
      this.toast.show('Lead details saved', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save lead details', 'error');
    }
  }

  get isAdminRole(): boolean {
    const role = this.normalizeRoleKey(this.currentUserRole);
    return role === 'store admin' || role === 'admin' || role === 'store owner';
  }

  get isSalesManagerRole(): boolean {
    return this.normalizeRoleKey(this.currentUserRole) === 'sales manager';
  }

  get isSalesPersonRole(): boolean {
    return this.normalizeRoleKey(this.currentUserRole) === 'sales person';
  }

  get canManageLeadOwner(): boolean {
    return this.isAdminRole || this.isSalesManagerRole;
  }

  get canChangeLeadStage(): boolean {
    return !this.isSalesPersonRole;
  }

  get canManageDiscount(): boolean {
    return this.isAdminRole || this.isSalesManagerRole;
  }

  get canManageLeadDiscount(): boolean {
    return !!this.currentUserId;
  }

  private normalizeRoleKey(role: string | null | undefined): string {
    return String(role || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  get discountStatusLabel(): string {
    const status = String(this.discountMeta?.status || 'none').toLowerCase();
    if (status === 'approved') return 'Approved';
    if (status === 'pending') return 'Pending Approval';
    if (status === 'rejected') return 'Rejected';
    return 'Not set';
  }

  get activeDiscountPercent(): number {
    const approved = Number(this.discountMeta?.approvedPercent);
    if (!Number.isNaN(approved) && approved > 0) return approved;
    const direct = Number(this.customer?.discountPercent);
    if (!Number.isNaN(direct) && direct > 0) return direct;
    return 0;
  }

  async requestDiscountSave(): Promise<void> {
    if (!this.customerId || !this.canManageLeadDiscount) return;
    const percent = Number(this.discountForm.percent);
    if (Number.isNaN(percent) || percent <= 0 || percent > 100) {
      this.toast.show('Enter a valid discount % between 0 and 100', 'error');
      return;
    }
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      const now = Timestamp.now();
      if (!this.isAdminRole) {
        const payload = {
          discount: {
            requestedPercent: percent,
            note: String(this.discountForm.note || '').trim() || '',
            status: 'pending',
            requestedByRole: this.currentUserRole || 'user',
            requestedByUserId: this.currentUserId || '',
            requestedAt: now,
            approvedPercent: this.discountMeta?.approvedPercent ?? null
          }
        };
        await updateDoc(ref, payload);
        this.toast.show('Discount request saved as pending', 'success');
      } else {
        const payload = {
          discountPercent: percent,
          discount: {
            requestedPercent: percent,
            approvedPercent: percent,
            note: String(this.discountForm.note || '').trim() || '',
            status: 'approved',
            requestedByRole: this.currentUserRole || 'admin',
            requestedByUserId: this.currentUserId || '',
            requestedAt: now,
            approvedByRole: this.currentUserRole || 'admin',
            approvedByUserId: this.currentUserId || '',
            approvedAt: now
          }
        };
        await updateDoc(ref, payload);
        this.toast.show('Discount saved and approved', 'success');
      }
      await this.loadCustomerData();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save discount', 'error');
    }
  }

  async approvePendingDiscount(): Promise<void> {
    if (!this.customerId || !this.isAdminRole) return;
    const pending = Number(this.discountMeta?.requestedPercent);
    if (Number.isNaN(pending) || pending <= 0) {
      this.toast.show('No pending discount to approve', 'error');
      return;
    }
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      const now = Timestamp.now();
      await updateDoc(ref, {
        discountPercent: pending,
        discount: {
          ...this.discountMeta,
          approvedPercent: pending,
          status: 'approved',
          approvedByRole: this.currentUserRole || 'admin',
          approvedByUserId: this.currentUserId || '',
          approvedAt: now
        }
      });
      this.toast.show('Pending discount approved', 'success');
      await this.loadCustomerData();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to approve discount', 'error');
    }
  }

  get creditPlanStatusLabel(): string {
    const status = String(this.creditPlanMeta?.status || 'none').toLowerCase();
    if (status === 'approved') return 'Approved';
    if (status === 'pending') return 'Pending Approval';
    if (status === 'rejected') return 'Rejected';
    return 'Not set';
  }

  get activeAdvancePercent(): number {
    const approved = Number(this.creditPlanMeta?.approvedAdvancePercent ?? this.creditPlanMeta?.approvedAdvanceInr);
    if (!Number.isNaN(approved) && approved >= 0) return approved;
    const requested = Number(this.creditPlanMeta?.requestedAdvancePercent ?? this.creditPlanMeta?.requestedAdvanceInr);
    if (!Number.isNaN(requested) && requested >= 0) return requested;
    return 0;
  }

  async requestCreditPlanSave(): Promise<void> {
    if (!this.customerId || !this.canManageDiscount) return;
    const advancePercent = Number(this.creditPlanForm.advancePercent);
    if (Number.isNaN(advancePercent) || advancePercent < 0 || advancePercent > 100) {
      this.toast.show('Enter valid advance % between 0 and 100', 'error');
      return;
    }
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      const now = Timestamp.now();
      if (this.isSalesManagerRole) {
        await updateDoc(ref, {
          creditPlan: {
            requestedAdvancePercent: advancePercent,
            note: String(this.creditPlanForm.note || '').trim() || '',
            status: 'pending',
            requestedByRole: this.currentUserRole || 'sales-manager',
            requestedByUserId: this.currentUserId || '',
            requestedAt: now,
            approvedAdvancePercent: this.creditPlanMeta?.approvedAdvancePercent ?? null
          }
        });
        this.toast.show('Credit plan request saved as pending', 'success');
      } else if (this.isAdminRole) {
        await updateDoc(ref, {
          creditPlan: {
            requestedAdvancePercent: advancePercent,
            approvedAdvancePercent: advancePercent,
            note: String(this.creditPlanForm.note || '').trim() || '',
            status: 'approved',
            requestedByRole: this.currentUserRole || 'admin',
            requestedByUserId: this.currentUserId || '',
            requestedAt: now,
            approvedByRole: this.currentUserRole || 'admin',
            approvedByUserId: this.currentUserId || '',
            approvedAt: now
          }
        });
        this.toast.show('Credit plan saved and approved', 'success');
      }
      await this.loadCustomerData();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save credit plan', 'error');
    }
  }

  async approvePendingCreditPlan(): Promise<void> {
    if (!this.customerId || !this.isAdminRole) return;
    const pendingAdvance = Number(this.creditPlanMeta?.requestedAdvancePercent ?? this.creditPlanMeta?.requestedAdvanceInr);
    if (Number.isNaN(pendingAdvance) || pendingAdvance < 0 || pendingAdvance > 100) {
      this.toast.show('No valid pending credit plan to approve', 'error');
      return;
    }
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      await updateDoc(ref, {
        creditPlan: {
          ...this.creditPlanMeta,
          approvedAdvancePercent: pendingAdvance,
          status: 'approved',
          approvedByRole: this.currentUserRole || 'admin',
          approvedByUserId: this.currentUserId || '',
          approvedAt: Timestamp.now()
        }
      });
      this.toast.show('Pending credit plan approved', 'success');
      await this.loadCustomerData();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to approve credit plan', 'error');
    }
  }

  addNoteFromQuick() {
    this.newNote = '';
    const modalEl = document.getElementById('noteModal');
    (window as any).bootstrap.Modal.getOrCreateInstance(modalEl)?.show();
  }

  openReminder(reminder: any) {
    this.selectedReminder = { 
      ...reminder, 
      dueDate: reminder.dueDate?.toDate?.() || reminder.dueDate
    };
    this.selectedReminderDate = this.formatForInput(this.selectedReminder.dueDate);
    const modalEl = document.getElementById('viewReminderModal');
    (window as any).bootstrap.Modal.getOrCreateInstance(modalEl)?.show();
  }

  formatForInput(date: Date): string { return new Date(date).toISOString().slice(0, 16); }

  updateCustomerContactedDate() {
    if (this.notes.length > 0) {
      const latestNote = this.notes.reduce((a: any, b: any) =>
        new Date(a.createdAt?.toDate?.() || a.createdAt) > new Date(b.createdAt?.toDate?.() || b.createdAt) ? a : b
      );
      this.customer.lastContactedOn = formatDate(latestNote.createdAt?.toDate?.() || latestNote.createdAt, 'dd MMM yyyy', 'en-IN');
    }
  }

  getTopProductKeys(): string[] { return Object.keys(this.topProducts || {}); }

  formatDate(ts: any) { return formatDate(ts?.toDate?.() || ts, 'dd MMM yyyy', 'en-IN'); }


  // Function to calculate Auto Tags AND merge them with the current manualTags state.
  calculateAndMergeTags(): string[] {
    const calculatedAutoTags: string[] = [];
    
    // --- 1. Auto-Generated Tags ---
    if (this.clv > 20000) calculatedAutoTags.push('💰 High-Spender');
    if (this.orders.length > 3) calculatedAutoTags.push('🔁 Repeat Buyer');
    if (this.orders.length === 0) calculatedAutoTags.push('✨ New Prospect');
    const lastOrder = this.orders?.[this.orders.length - 1]?.createdAt?.toDate?.();
    if (lastOrder) {
      const daysSince = (Date.now() - new Date(lastOrder).getTime()) / 86400000;
      if (daysSince > 60) calculatedAutoTags.push('🚫 Churn Risk');
    }
    if (this.reminders.length > 0) calculatedAutoTags.push('📅 Engaged');
    
    // --- 2. Combine with Manual Tags ---
    // Use a Set to ensure uniqueness, then merge auto and manual tags.
    const combinedTags = Array.from(new Set([
        ...calculatedAutoTags, 
        ...(this.manualTags || []) 
    ]));
    
    return combinedTags;
  }
  

  toggleChartType() {
    this.chartType = this.chartType === 'line' ? 'bar' : 'line';
    const ds = this.revenueChartData.datasets?.[0] as any;
    if (ds) {
      ds.backgroundColor = this.chartType === 'line' ? 'rgba(12,102,238,0.1)' : '#0c66ee';
      ds.fill = this.chartType === 'line';
    }
  }

  // ===== Notes =====
  async addNote() {
    if (!this.newNote.trim()) return;
    const payload: any = { 
      text: this.newNote.trim(), 
      createdAt: new Date(), 
      pinned: false, 
      type: 'General'
    };
    const notesRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/notes`);
    await addDoc(notesRef, payload);
    this.toast.show('Note added', 'success');
    this.newNote = '';
    this.loadCustomerData();
  }

  // ===== Reminders =====
  async addReminder() {
    if (!this.newReminder.trim() || !this.reminderDate) return;
    const payload: any = { 
      text: this.newReminder.trim(), 
      dueDate: Timestamp.fromDate(new Date(this.reminderDate)), 
      createdAt: new Date(), 
      type: this.newReminderType
    };
    const remindersRef = collection(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/reminders`);
    await addDoc(remindersRef, payload);
    this.toast.show('Reminder added', 'success');
    this.newReminder = '';
    this.reminderDate = '';
    this.newReminderType = 'general';
    this.loadCustomerData();
  }

  async updateReminder() {
    if (!this.selectedReminder?.id) return;
    const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/reminders/${this.selectedReminder.id}`);
    await updateDoc(ref, { 
      text: this.selectedReminder.text, 
      type: this.selectedReminder.type || 'general', 
      dueDate: Timestamp.fromDate(new Date(this.selectedReminderDate))
    });
    this.toast.show('Reminder updated', 'success');
    this.loadCustomerData();
  }

  async deleteReminder() {
    if (!this.selectedReminder?.id) return;
    const ref = doc(
      this.firestore,
      `stores/${this.storeId}/customers/${this.customerId}/reminders/${this.selectedReminder.id}`
    );
    await deleteDoc(ref);
    this.toast.show('Reminder deleted', 'success');
    this.loadCustomerData();
  }

  async snoozeReminder(reminderId: string, days: number) {
    const reminderRef = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}/reminders/${reminderId}`);
    const newDue = new Date(); newDue.setDate(newDue.getDate() + days);
    await updateDoc(reminderRef, { dueDate: Timestamp.fromDate(newDue) });
    this.toast.show('Reminder snoozed', 'success');
    this.loadCustomerData();
  }
  
  // 🔑 MANUAL TAG MANAGEMENT
  addManualTag(event: Event) {
    const input = this.manualTagInput.trim().toLowerCase();
    if (!input) return;

    if (event instanceof KeyboardEvent) {
        event.preventDefault(); 
    }

    if (!this.manualTags.includes(input)) {
        this.manualTags.push(input);
    }
    this.manualTagInput = '';
  }

  removeManualTag(tag: string) {
    this.manualTags = this.manualTags.filter(t => t !== tag);
  }

  async saveManualTags() {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      // Filter out empty tags before saving
      const tagsToSave = this.manualTags.filter(t => t.trim().length > 0);
      
      // 1. Save only the manual tags to Firestore
      await updateDoc(ref, { manualTags: tagsToSave });
      this.toast.show('Manual tags saved', 'success');
      
      // 2. Fetch all customer data again, which re-runs tag loading (step 1 in loadCustomerData)
      // and recalculates the merged autoTags (step 2 in loadCustomerData) for display.
      await this.loadCustomerData(); 

    } catch (e) {
      this.toast.show('Failed to save manual tags', 'error');
      console.error(e);
    } finally {
      this.loading = false;
    }
  }


  // ===== Misc helpers =====
  getInitials(name: string): string {
    if (!name) return '';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  getPillClass(status: string): string {
    const s = (status || '').toLowerCase();
    if (s.includes('vip')) return 'vip';
    if (s.includes('frequent')) return 'frequent';
    if (s.includes('dormant')) return 'dormant';
    return '';
  }

  get customerStatus(): string[] {
    const out: string[] = [];

    if ((this.clv || 0) > 20_000) out.push('💎 VIP');
    if ((this.orders?.length || 0) >= 4) out.push('🔁 Frequent Buyer');

    const last = this.orders?.length
      ? (this.orders[this.orders.length - 1]?.createdAt?.toDate?.() ||
        this.orders[this.orders.length - 1]?.createdAt ||
        null)
      : null;

    if (last) {
      const days = (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24);
      if (days > 90) out.push('🛑 Dormant');
    }

    return out;
  }

  isDormant(): boolean {
    const last = this.orders?.length
      ? (this.orders[this.orders.length - 1]?.createdAt?.toDate?.() ||
        this.orders[this.orders.length - 1]?.createdAt ||
        null)
      : null;

    if (!last) return false;
    const days = (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24);
    return days > 90;
  }

  private normalizeCustomerActivities(raw: any): any[] {
    if (!raw || !Array.isArray(raw)) return [];
    return raw.map((activity: any) => ({
      ...activity,
      timestamp:
        activity?.timestamp?.toDate?.() ||
        (activity?.timestamp instanceof Date ? activity.timestamp : activity?.timestamp ? new Date(activity.timestamp) : null)
    }));
  }

  async markDnpActivity(): Promise<void> {
    if (!this.customerId || !this.storeId) return;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/customers/${this.customerId}`);
      const snap = await getDoc(ref);
      const current = snap.data() as any;
      const activities: any[] = Array.isArray(current?.activities) ? [...current.activities] : [];
      activities.push({
        type: 'dnp-activity',
        timestamp: Timestamp.now(),
        by: this.currentUserId || 'system',
        stage: String(this.pipelineStage || 'new').toLowerCase()
      });
      await updateDoc(ref, { activities, updatedAt: Timestamp.now() });
      this.toast.show('DNP / Call Back activity marked', 'success');
      await this.loadCustomerData();
    } catch (e) {
      console.error('markDnpActivity', e);
      this.toast.show('Failed to mark DNP activity', 'error');
    }
  }

  hasDnpActivity(): boolean {
    const c = this.customer as any;
    if (!c?.activities || !Array.isArray(c.activities)) return false;
    return c.activities.some((a: any) => a?.type === 'dnp-activity');
  }

  getDnpCountForCurrentStage(): number {
    const c = this.customer as any;
    if (!c?.activities || !Array.isArray(c.activities)) return 0;
    const current = String(this.pipelineStage || '').toLowerCase();
    return c.activities.filter(
      (a: any) => a?.type === 'dnp-activity' && String(a.stage || '').toLowerCase() === current
    ).length;
  }

  getDnpCountByStage(): Record<string, number> {
    const c = this.customer as any;
    if (!c?.activities || !Array.isArray(c.activities)) return {};
    const breakdown: Record<string, number> = {};
    c.activities.forEach((activity: any) => {
      if (activity?.type === 'dnp-activity' && activity.stage) {
        const st = String(activity.stage).toLowerCase();
        breakdown[st] = (breakdown[st] || 0) + 1;
      }
    });
    return breakdown;
  }

  getTotalDnpCount(): number {
    const c = this.customer as any;
    if (!c?.activities || !Array.isArray(c.activities)) return 0;
    return c.activities.filter((a: any) => a?.type === 'dnp-activity').length;
  }

  getDnpCountByStageEntries(): Array<{ stage: string; count: number }> {
    const breakdown = this.getDnpCountByStage();
    const current = String(this.pipelineStage || '').toLowerCase();
    return Object.entries(breakdown)
      .map(([stage, count]) => ({ stage, count }))
      .sort((a, b) => {
        if (a.stage === current) return -1;
        if (b.stage === current) return 1;
        return b.count - a.count;
      });
  }

  getStoreStageLabel(stage: string): string {
    const s = String(stage || '').toLowerCase();
    const labels: Record<string, string> = {
      new: 'New',
      contacted: 'Contacted',
      qualified: 'Qualified',
      won: 'Won',
      lost: 'Lost'
    };
    return labels[s] || stage;
  }

  getStoreStageColor(stage: string): string {
    const s = String(stage || '').toLowerCase();
    const colors: Record<string, string> = {
      new: '#64748b',
      contacted: '#3b82f6',
      qualified: '#06b6d4',
      won: '#16a34a',
      lost: '#ef4444'
    };
    return colors[s] || '#6b7280';
  }
}