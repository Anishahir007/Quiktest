import { Routes } from '@angular/router';

export const creditManagementRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./credit-management-list.component').then((m) => m.CreditManagementListComponent),
    data: { title: 'Credit Limit Management', breadcrumb: [{ label: 'Wholesale' }, { label: 'Credit Risk' }] },
  },
  {
    path: ':accountId',
    loadComponent: () =>
      import('./credit-customer-detail.component').then((m) => m.CreditCustomerDetailComponent),
    data: { title: 'Credit Account', breadcrumb: [{ label: 'Wholesale' }, { label: 'Credit Risk' }, { label: 'View' }] },
  },
];
