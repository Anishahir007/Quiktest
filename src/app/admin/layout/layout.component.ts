import { Component, OnInit } from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute, Data } from '@angular/router';
import { filter, map, mergeMap } from 'rxjs/operators';
import { NotificationService } from '../../services/notification.service';
import { AuthService } from '../../services/auth.service';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';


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
export class LayoutComponent implements OnInit {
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

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private notifSvc: NotificationService,
    private authSvc: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadUserRole();
    this.filterNavItems();
    this.setRouteData(this.route);
  
    this.router.events.pipe(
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
      this.notifSvc.count$.subscribe((count: number) => {
        this.notifCount = count;
      });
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