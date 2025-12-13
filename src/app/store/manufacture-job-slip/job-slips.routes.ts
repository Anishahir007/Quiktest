import { Routes } from '@angular/router';
import { JobSlipsComponent } from './job-slips.component';
import { CreateJobSlipComponent } from './create-job-slip/create-job-slip.component';
import { ViewJobSlipComponent } from './view-job-slip/view-job-slip.component';

export const jobSlipsRoutes: Routes = [
  {
    path: '',
    component: JobSlipsComponent,
    data: {
      title: 'Job Slips',
      breadcrumb: [
        { label: 'Job Slips', link: '' }
      ]
    }
  },
  {
    path: 'create',
    component: CreateJobSlipComponent,
    data: {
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
    data: {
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
    data: {
      title: 'Edit Job Slip',
      breadcrumb: [
        { label: 'Job Slips', link: '/job-slips' },
        { label: 'Edit', link: '' }
      ]
    }
  }
];

