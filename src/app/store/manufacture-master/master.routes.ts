import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../guards/module-access.guard';
import { ManufactureMasterComponent } from './manufacture-master.component';

export const manufactureMasterRoutes: Routes = [
  {
    path: '',
    component: ManufactureMasterComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-master',
      title: 'Manufacture Master',
      breadcrumb: [{ label: 'Manufacture Master', link: '' }]
    }
  }
];

