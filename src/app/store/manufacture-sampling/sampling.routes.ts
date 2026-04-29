import { Routes } from '@angular/router';
import { SamplingListComponent } from './sampling-list.component';
import { SamplingCreateWizardComponent } from './sampling-create-wizard.component';
import { SamplingApprovalsComponent } from './sampling-approvals.component';
import { SamplingTimelineComponent } from './sampling-timeline.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureSamplingRoutes: Routes = [
  {
    path: '',
    component: SamplingListComponent,
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'manufacture-sampling', title: 'Sampling', breadcrumb: [{ label: 'Sampling', link: '' }] }
  },
  {
    path: 'create',
    component: SamplingCreateWizardComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-sampling',
      title: 'Create sample',
      breadcrumb: [
        { label: 'Sampling', link: '../' },
        { label: 'New sample', link: '' }
      ]
    }
  },
  {
    path: 'approvals',
    component: SamplingApprovalsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-sampling-approvals',
      title: 'Sampling approvals',
      breadcrumb: [
        { label: 'Sampling', link: '../' },
        { label: 'Approvals', link: '' }
      ]
    }
  },
  {
    path: 'update/:id',
    component: SamplingCreateWizardComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-sampling',
      title: 'Update sample',
      breadcrumb: [
        { label: 'Sampling', link: '../' },
        { label: 'Update sample', link: '' }
      ]
    }
  },
  {
    path: 'timeline',
    component: SamplingTimelineComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-sampling',
      title: 'Style-wise timeline status',
      breadcrumb: [
        { label: 'Sampling', link: '../' },
        { label: 'Timeline', link: '' }
      ]
    }
  },
  {
    path: 'timeline/:id',
    component: SamplingTimelineComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-sampling',
      title: 'Sample timeline',
      breadcrumb: [
        { label: 'Sampling', link: '../' },
        { label: 'Timeline', link: '' }
      ]
    }
  },
];
