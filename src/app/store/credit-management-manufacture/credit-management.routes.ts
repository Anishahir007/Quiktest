import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const creditManagementRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./credit-management-list.component').then((m) => m.CreditManagementListComponent),
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'credit-management',
      title: 'Credit Limit Management',
      breadcrumb: [{ label: 'Credit Risk', link: '' }]
    },
  },
  {
    path: 'approvals',
    loadComponent: () =>
      import('./credit-approvals.component').then((m) => m.CreditApprovalsComponent),
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'credit-management',
      title: 'Credit Approvals',
      breadcrumb: [
        { label: 'Credit Risk', link: 'credit-management' },
        { label: 'Approvals', link: '' }
      ],
    },
  },
  {
    path: ':accountId',
    loadComponent: () =>
      import('./credit-customer-detail.component').then((m) => m.CreditCustomerDetailComponent),
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'credit-management',
      title: 'Credit Account',
      breadcrumb: [
        { label: 'Credit Risk', link: 'credit-management' },
        { label: 'View', link: '' }
      ]
    },
  },
];
