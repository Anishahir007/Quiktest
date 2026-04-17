import { Routes } from '@angular/router';
import { SamplingListComponent } from './sampling-list.component';
import { SamplingCreateWizardComponent } from './sampling-create-wizard.component';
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
];
