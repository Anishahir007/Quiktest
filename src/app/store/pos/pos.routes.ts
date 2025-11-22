import { Routes } from '@angular/router';
import { PosComponent } from './pos.component';

export const posRoutes: Routes = [
  {
    path: '',
    component: PosComponent,
    data: {
      title: 'Point of Sale',
      breadcrumb: [{ label: 'POS', link: '' }]
    }
  }
];

