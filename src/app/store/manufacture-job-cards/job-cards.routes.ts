import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../guards/module-access.guard';
import { ManufactureJobCardsComponent } from './manufacture-job-cards.component.js';
import { ManufactureJobCardRaiseComponent } from './manufacture-job-card-raise.component.js';

export const manufactureJobCardsRoutes: Routes = [
  {
    path: '',
    component: ManufactureJobCardsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-job-cards',
      title: 'Job Cards',
      breadcrumb: [{ label: 'Job Cards', link: '' }]
    }
  },
  {
    path: 'raise',
    component: ManufactureJobCardRaiseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-job-cards',
      title: 'Raise Job Card',
      breadcrumb: [
        { label: 'Job Cards', link: '..' },
        { label: 'Raise', link: '' }
      ]
    }
  }
];

