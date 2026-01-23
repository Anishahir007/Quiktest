import { Routes } from '@angular/router';
import { LayoutComponent } from './layout/layout.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { StoreListComponent } from './store-list/store-list.component';
import { StoreFormComponent } from './store-form/store-form.component';
import { ViewStoreComponent } from './view-store/view-store.component';
import { SubscriptionHistoryComponent } from './subscription-history/subscription-history.component';
import { DomainManagementComponent } from './domain-management/domain-management.component';
import { PlanListComponent } from './plan-list/plan-list.component';
import { PlanFormComponent } from './plan-form/plan-form.component';
import { UserListComponent } from './user-list/user-list.component';
import { UserFormComponent } from './user-form/user-form.component';
import { CrmOverviewComponent } from './crm/crm-overview/crm-overview.component';
import { CrmLeadsComponent } from './crm/crm-leads/crm-leads.component';
import { CrmLeadViewComponent } from './crm/crm-lead-view/crm-lead-view.component';
import { CrmReportsComponent } from './crm/crm-reports/crm-reports.component';
import { NotificationsComponent } from './notifications/notifications.component';
import { PlanAssignmentComponent } from './plan-assignment/plan-assignment.component';
import { RoleGuard } from '../core/role.guard';



export const adminRoutes: Routes = [
    {
      path: '',
      component: LayoutComponent,
      children: [
         {
          path: '',
          redirectTo: 'crm',
          pathMatch: 'full'
        },
  
        {
          path: 'dashboard',
          component: DashboardComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Dashboard',
            breadcrumb: [{ label: 'Dashboard' }]
          }
        },
  
        {
          path: 'stores',
          component: StoreListComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Stores',
            breadcrumb: [{ label: 'Stores' }]
          }
        },
        {
          path: 'stores/new',
          component: StoreFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Create Store',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Create Store' }
            ]
          }
        },
        {
          path: 'stores/:storeId',
          component: ViewStoreComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'View Store',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'View Store' }
            ]
          }
        },
        {
          path: 'stores/:storeId/edit',
          component: StoreFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Edit Store',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Edit Store' }
            ]
          }
        },
        {
          path: 'stores/:storeId/subscriptions',
          component: SubscriptionHistoryComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Subscription History',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Subscriptions' }
            ]
          }
        },
        {
          path: 'stores/:storeId/domain',
          component: DomainManagementComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Domain Management',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Domain' }
            ]
          }
        },
        {
          path: 'stores/:storeId/plan-assignment',
          component: PlanAssignmentComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Plan Assignment',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Plan Assignment' }
            ]
          }
        },
  
        {
          path: 'plans',
          component: PlanListComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Plans',
            breadcrumb: [{ label: 'Plans' }]
          }
        },
        {
          path: 'plans/new',
          component: PlanFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Create Plan',
            breadcrumb: [
              { label: 'Plans', link: '/admin/plans' },
              { label: 'Create Plan' }
            ]
          }
        },
        {
          path: 'plans/:planId/edit',
          component: PlanFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Edit Plan',
            breadcrumb: [
              { label: 'Plans', link: '/admin/plans' },
              { label: 'Edit Plan' }
            ]
          }
        },
  
        {
          path: 'users',
          component: UserListComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Users',
            breadcrumb: [{ label: 'Users' }]
          }
        },
        {
          path: 'users/new',
          component: UserFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Create User',
            breadcrumb: [
              { label: 'Users', link: '/admin/users' },
              { label: 'Create User' }
            ]
          }
        },
        {
          path: 'users/:userId/edit',
          component: UserFormComponent,
          canActivate: [RoleGuard(['admin'])],
          data: {
            title: 'Edit User',
            breadcrumb: [
              { label: 'Users', link: '/admin/users' },
              { label: 'Edit User' }
            ]
          }
        },

        {
          path: 'crm',
          component: CrmOverviewComponent,
          data: {
            title: 'CRM Overview',
            breadcrumb: [
              { label: 'CRM', link: '/admin/crm' },
              { label: 'Overview' }
            ]
          }
        },
        {
          path: 'crm/leads',
          component: CrmLeadsComponent,
          data: {
            title: 'All Leads',
            breadcrumb: [
              { label: 'CRM', link: '/admin/crm' },
              { label: 'All Leads' }
            ]
          }
        },
        {
          path: 'crm/leads/:id/view',
          component: CrmLeadViewComponent,
          data: {
            title: 'Lead Details',
            breadcrumb: [
              { label: 'CRM', link: '/admin/crm' },
              { label: 'All Leads', link: '/admin/crm/leads' },
              { label: 'View Lead' }
            ]
          }
        },
        {
          path: 'crm/reports',
          component: CrmReportsComponent,
          data: {
            title: 'Reports',
            breadcrumb: [
              { label: 'CRM', link: '/admin/crm' },
              { label: 'Reports' }
            ]
          }
        },
        {
          path: 'notifications',
          component: NotificationsComponent,
          data: {
            title: 'Notifications',
            breadcrumb: [
              { label: 'Notifications' }
            ]
          }
        }
      ]
    }
  ];
  