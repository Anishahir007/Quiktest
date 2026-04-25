import { Routes } from '@angular/router';
import { CrmComponent } from './crm.component';
import { AddComponent } from './add/add.component';
import { ViewComponent } from './view/view.component';
import { TransportMasterComponent } from './transport-master/transport-master.component';
import { DiscountApprovalsComponent } from './discount-approvals/discount-approvals.component';
import { CrmReportsManufactureComponent } from './crm-reports/crm-reports.component';
import { moduleAccessGuard } from '../guards/module-access.guard';
import { manufacturerOnlyGuard } from '../guards/manufacturer-only.guard';

export const crmRoutes: Routes = [
  {
    path: '',
    component: CrmComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm.view',
      title: 'CRM',
      breadcrumb: [
        { label: 'CRM', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm.create',
      title: 'Add Customer',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'view/:id',
    component: ViewComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm.view',
      title: 'View',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'reports',
    component: CrmReportsManufactureComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm.reports',
      title: 'CRM reports',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'Reports', link: '' }
      ]
    }
  },
  {
    path: 'discount-approvals',
    component: DiscountApprovalsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm.discountApprovals',
      title: 'CRM approvals',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'Approvals', link: '' }
      ]
    }
  },
  {
    path: 'transport-master',
    component: TransportMasterComponent,
    canActivate: [moduleAccessGuard, manufacturerOnlyGuard],
    data: {
      moduleKey: 'crm.transportMaster',
      title: 'Transport master',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'Transport master', link: '' }
      ]
    }
  }
];
