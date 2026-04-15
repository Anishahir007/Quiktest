import { Component, OnInit, OnDestroy, signal, ViewChild, ElementRef, HostListener } from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute, Data } from '@angular/router';
import { filter, map, mergeMap } from 'rxjs/operators';
import { NotificationService } from '../../services/notification.service';
import { AuthService } from '../../services/auth.service';
import { CrmNotificationService, CrmNotification } from '../../services/crm-notification.service';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';


interface NavItem {
  route: string;
  icon: string;
  label: string;
}

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './layout.component.html',
  styleUrls: ['./layout.component.css']
})
export class LayoutComponent implements OnInit, OnDestroy {
  allNavItems: NavItem[] = [
    { route: '/admin/dashboard', icon: 'bi-speedometer2',   label: 'Dashboard' },
    { route: '/admin/stores',    icon: 'bi-shop',           label: 'Stores'    },
    { route: '/admin/stores/new', icon: 'bi-shop',          label: 'Add Store' },
    { route: '/admin/crm',       icon: 'bi-people',         label: 'CRM'       },
    { route: '/admin/crm/reports', icon: 'bi-graph-up',      label: 'Reports' },
    { route: '/admin/users',     icon: 'bi-person-plus',    label: 'Users'     },
    // { route: '/admin/plans',     icon: 'bi-card-checklist', label: 'Plans'     },
    // { route: '/settings',  icon: 'bi-gear',           label: 'Settings'  }
  ];

  navItems: NavItem[] = [];
  userRole: string | null = null;
  pageTitle = '';
  breadcrumbs: { label: string; link?: string }[] = [];
  notifCount = 0;
  
  // CRM Notifications
  crmNotifications = signal<CrmNotification[]>([]);
  crmUnreadCount = signal(0);
  showNotifications = signal(false);
  notifPage = signal(0);
  readonly NOTIF_PAGE_SIZE = 5;
  private crmNotifSub?: Subscription;
  private unreadCountSub?: Subscription;
  private notifCountSub?: Subscription;
  private routerEventsSub?: Subscription;
  private notifCheckInterval: ReturnType<typeof setInterval> | null = null;

  @ViewChild('notificationWrapper') notificationWrapper?: ElementRef<HTMLElement>;
  @ViewChild('notificationBellBtn') notificationBellBtn?: ElementRef<HTMLElement>;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private notifSvc: NotificationService,
    private authSvc: AuthService,
    private crmNotifSvc: CrmNotificationService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserRole();
    this.filterNavItems();
    this.setRouteData(this.route);
  
    this.routerEventsSub = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.route),
      map(r => {
        while (r.firstChild) r = r.firstChild;
        return r;
      }),
      mergeMap(r => r.data)
    ).subscribe((data: Data) => {
      this.pageTitle = data['title'] || '';
      this.breadcrumbs = data['breadcrumb'] || [];
    });

    // Check before subscribing
    if (this.notifSvc?.count$?.subscribe) {
      this.notifCountSub = this.notifSvc.count$.subscribe((count: number) => {
        this.notifCount = count;
      });
    }

    // Initialize and load CRM notifications
    this.crmNotifSvc.initialize();

    this.crmNotifSub = this.crmNotifSvc.notifications$.subscribe(notifications => {
      this.crmNotifications.set(notifications);
    });

    this.unreadCountSub = this.crmNotifSvc.unreadCount$.subscribe(count => {
      this.crmUnreadCount.set(count);
    });

    // Check for today's notifications once per day (use localStorage to avoid re-running on re-mount)
    const todayKey = `crmNotifChecked_${new Date().toDateString()}`;
    if (!localStorage.getItem(todayKey)) {
      await this.crmNotifSvc.checkAndCreateNotificationsForToday();
      localStorage.setItem(todayKey, '1');
    }

    // Re-check once per 24 hours (interval stored so it can be cleared on destroy)
    if (!this.notifCheckInterval) {
      this.notifCheckInterval = setInterval(() => {
        const key = `crmNotifChecked_${new Date().toDateString()}`;
        if (!localStorage.getItem(key)) {
          this.crmNotifSvc.checkAndCreateNotificationsForToday();
          localStorage.setItem(key, '1');
        }
      }, 24 * 60 * 60 * 1000);
    }
  }

  ngOnDestroy(): void {
    this.crmNotifSub?.unsubscribe();
    this.unreadCountSub?.unsubscribe();
    this.notifCountSub?.unsubscribe();
    this.routerEventsSub?.unsubscribe();
    if (this.notifCheckInterval) {
      clearInterval(this.notifCheckInterval);
      this.notifCheckInterval = null;
    }
    this.crmNotifSvc.destroy();
  }

  toggleNotifications(): void {
    this.showNotifications.set(!this.showNotifications());
    if (this.showNotifications()) {
      this.notifPage.set(0); // reset to first page on open
      this.crmNotifSvc.loadNotifications();
    }
  }

  pagedNotifications(): CrmNotification[] {
    const start = this.notifPage() * this.NOTIF_PAGE_SIZE;
    return this.crmNotifications().slice(start, start + this.NOTIF_PAGE_SIZE);
  }

  notifTotalPages(): number {
    return Math.ceil(this.crmNotifications().length / this.NOTIF_PAGE_SIZE);
  }

  prevNotifPage(): void {
    if (this.notifPage() > 0) this.notifPage.set(this.notifPage() - 1);
  }

  nextNotifPage(): void {
    if (this.notifPage() < this.notifTotalPages() - 1) this.notifPage.set(this.notifPage() + 1);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.showNotifications()) return;
    const target = event.target as Node;
    const wrapper = this.notificationWrapper?.nativeElement;
    const bell = this.notificationBellBtn?.nativeElement;
    if (wrapper?.contains(target) || bell?.contains(target)) return;
    this.showNotifications.set(false);
  }

  async onNotificationClick(notification: CrmNotification): Promise<void> {
    await this.crmNotifSvc.markAsRead(notification.id);
    this.router.navigate(['/admin/crm/leads', notification.leadId, 'view']);
    this.showNotifications.set(false);
  }

  async markAllNotificationsAsRead(): Promise<void> {
    await this.crmNotifSvc.markAllAsRead();
  }

  getNotificationIcon(type: string): string {
    switch (type) {
      case 'meeting':
        return '📅';
      case 'follow-up':
        return '📞';
      case 'reminder':
        return '⏰';
      default:
        return '🔔';
    }
  }

  getNotificationColor(type: string): string {
    switch (type) {
      case 'meeting':
        return '#3b82f6';
      case 'follow-up':
        return '#10b981';
      case 'reminder':
        return '#f59e0b';
      default:
        return '#6b7280';
    }
  }
  
  // Get initial route data
  private setRouteData(route: ActivatedRoute) {
    let child = route;
    while (child.firstChild) child = child.firstChild;
    const snapshotData = child.snapshot.data;
    this.pageTitle = snapshotData['title'] || '';
    this.breadcrumbs = snapshotData['breadcrumb'] || [];
  }
  logout(): void {
    this.authSvc.logout().subscribe(() => {
      this.router.navigate(['/login']);
    });
  }

  isLast(index: number): boolean {
    return index === this.breadcrumbs.length - 1;
  }

  isSidebarCollapsed = false;

  async loadUserRole(): Promise<void> {
    this.userRole = await this.authSvc.getCurrentUserRole();
  }

  filterNavItems(): void {
    if (this.userRole === 'admin') {
      // Admin sees all items
      this.navItems = [...this.allNavItems];
    } else if (this.userRole === 'sales-manager' || this.userRole === 'sales-associate') {
      // Sales roles only see CRM
      this.navItems = [
        { route: '/admin/crm', icon: 'bi-people', label: 'CRM' },
        { route: '/admin/crm/reports', icon: 'bi-graph-up', label: 'Reports' }
      ];
    } else {
      // Default: show all (fallback)
      this.navItems = [...this.allNavItems];
    }
  }

  toggleSidebar() {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
  }
}