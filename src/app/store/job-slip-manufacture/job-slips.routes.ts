import { Routes } from '@angular/router';
import { JobSlipsComponent } from './job-slips.component';
import { CreateJobSlipComponent } from './create-job-slip/create-job-slip.component';
import { ViewJobSlipComponent } from './view-job-slip/view-job-slip.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const jobSlipsRoutes: Routes = [
  {
    path: '',
    component: JobSlipsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'job-slips.view',
      title: 'Job Slips',
      breadcrumb: [
        { label: 'Job Slips', link: '' }
      ]
    }
  },
  {
    path: 'create',
    component: CreateJobSlipComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'job-slips.create',
      title: 'Create Job Slip',
      breadcrumb: [
        { label: 'Job Slips', link: '/job-slips' },
        { label: 'Create', link: '' }
      ]
    }
  },
  {
    path: 'view/:id',
    component: ViewJobSlipComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'job-slips.view',
      title: 'View Job Slip',
      breadcrumb: [
        { label: 'Job Slips', link: '/job-slips' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'edit/:id',
    component: CreateJobSlipComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'job-slips.edit',
      title: 'Edit Job Slip',
      breadcrumb: [
        { label: 'Job Slips', link: '/job-slips' },
        { label: 'Edit', link: '' }
      ]
    }
  }
];

