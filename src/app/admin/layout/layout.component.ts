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
  navItems: NavItem[] = [
    { route: '/admin/dashboard', icon: 'bi-speedometer2',   label: 'Dashboard' },
    { route: '/admin/stores',    icon: 'bi-shop',           label: 'Stores'    },
     { route: '/admin/stores/new',    icon: 'bi-shop',           label: 'Add Store'    },
    // { route: '/admin/plans',     icon: 'bi-card-checklist', label: 'Plans'     },
    // { route: '/admin/users',     icon: 'bi-people',         label: 'Users'     },
    // { route: '/settings',  icon: 'bi-gear',           label: 'Settings'  }
  ];

  pageTitle = '';
  breadcrumbs: { label: string; link?: string }[] = [];
  notifCount = 0;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private notifSvc: NotificationService,
    private authSvc: AuthService
  ) {}

  ngOnInit(): void {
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

toggleSidebar() {
  this.isSidebarCollapsed = !this.isSidebarCollapsed;
}


}