import { Routes } from '@angular/router';
import { SamplingListComponent } from './sampling-list.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureSamplingRoutes: Routes = [
  {
    path: '',
    component: SamplingListComponent,
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'manufacture-sampling', title: 'Sampling', breadcrumb: [{ label: 'Sampling', link: '' }] }
  },
];
