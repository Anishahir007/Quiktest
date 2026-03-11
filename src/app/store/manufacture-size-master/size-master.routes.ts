import { Routes } from '@angular/router';
import { SizeMasterListComponent } from './size-master-list.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureSizeMasterRoutes: Routes = [
  {
    path: '',
    component: SizeMasterListComponent,
    pathMatch: 'full',
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'manufacture-size-master', title: 'Manufacture Size Master', breadcrumb: [{ label: 'Manufacture Size Master', link: '' }] }
  },
];

