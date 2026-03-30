import { Routes } from '@angular/router';
import { PosComponent } from './pos.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const posRoutes: Routes = [
  {
    path: '',
    component: PosComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'pos',
      title: 'Point of Sale',
      breadcrumb: [{ label: 'POS', link: '' }]
    }
  }
];

