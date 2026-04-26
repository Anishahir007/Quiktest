import { Routes } from '@angular/router';
import { RequirementListComponent } from './requirement-list.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureJobRequirementRoutes: Routes = [
  {
    path: '',
    component: RequirementListComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-requirement',
      title: 'Sampling Job Card',
      breadcrumb: [{ label: 'Sampling Job Card', link: '' }],
    },
  },
];
