import { Routes } from '@angular/router';
import { KarigarKhataComponent } from './karigar-khata.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const karigarKhataRoutes: Routes = [
  {
    path: '',
    component: KarigarKhataComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'karigar-khata',
      title: 'Karigar Khata',
      breadcrumb: [
        { label: 'Karigar Khata', link: '' }
      ]
    }
  }
];

