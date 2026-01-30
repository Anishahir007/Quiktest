import { Routes } from '@angular/router';
import { KarigarKhataComponent } from './karigar-khata.component';

export const karigarKhataRoutes: Routes = [
  {
    path: '',
    component: KarigarKhataComponent,
    data: {
      title: 'Karigar Khata',
      breadcrumb: [
        { label: 'Karigar Khata', link: '' }
      ]
    }
  }
];

