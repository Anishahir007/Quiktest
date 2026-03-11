import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const creditManagementRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./credit-management-list.component').then((m) => m.CreditManagementListComponent),
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'credit-management', title: 'Credit Limit Management', breadcrumb: [{ label: 'Wholesale' }, { label: 'Credit Risk' }] },
  },
  {
    path: ':accountId',
    loadComponent: () =>
      import('./credit-customer-detail.component').then((m) => m.CreditCustomerDetailComponent),
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'credit-management', title: 'Credit Account', breadcrumb: [{ label: 'Wholesale' }, { label: 'Credit Risk' }, { label: 'View' }] },
  },
];
