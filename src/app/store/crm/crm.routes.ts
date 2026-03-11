import { Routes } from '@angular/router';
import { CrmComponent } from './crm.component';
import { AddComponent } from './add/add.component';
import { ViewComponent } from './view/view.component';
import { moduleAccessGuard } from '../guards/module-access.guard';


export const crmRoutes: Routes = [
  {
    path: '',
    component: CrmComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'crm',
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
      moduleKey: 'crm',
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
      moduleKey: 'crm',
      title: 'View',
      breadcrumb: [
        { label: 'CRM', link: '/crm' },
        { label: 'View', link: '' }
      ]
    }
  },
];
