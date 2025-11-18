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



export const adminRoutes: Routes = [
    {
      path: '',
      component: LayoutComponent,
      children: [
         {
          path: '',
          component: StoreListComponent,
          data: {
            title: 'Store List',
            breadcrumb: [{ label: 'Store List' }]
          }
        },
  
        {
          path: 'dashboard',
          component: DashboardComponent,
          data: {
            title: 'Dashboard',
            breadcrumb: [{ label: 'Dashboard' }]
          }
        },
  
        {
          path: 'stores',
          component: StoreListComponent,
          data: {
            title: 'Stores',
            breadcrumb: [{ label: 'Stores' }]
          }
        },
        {
          path: 'stores/new',
          component: StoreFormComponent,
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
          data: {
            title: 'Domain Management',
            breadcrumb: [
              { label: 'Stores', link: '/admin/stores' },
              { label: 'Domain' }
            ]
          }
        },
  
        {
          path: 'plans',
          component: PlanListComponent,
          data: {
            title: 'Plans',
            breadcrumb: [{ label: 'Plans' }]
          }
        },
        {
          path: 'plans/new',
          component: PlanFormComponent,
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
          data: {
            title: 'Users',
            breadcrumb: [{ label: 'Users' }]
          }
        },
        {
          path: 'users/new',
          component: UserFormComponent,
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
          data: {
            title: 'Edit User',
            breadcrumb: [
              { label: 'Users', link: '/admin/users' },
              { label: 'Edit User' }
            ]
          }
        }
      ]
    }
  ];
  