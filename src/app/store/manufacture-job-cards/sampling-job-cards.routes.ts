import { Routes } from '@angular/router';
import { moduleAccessGuard } from '../guards/module-access.guard';
import { ManufactureJobCardsComponent } from './manufacture-job-cards.component.js';
import { ManufactureJobCardRaiseComponent } from './manufacture-job-card-raise.component.js';

export const samplingJobCardsRoutes: Routes = [
  {
    path: '',
    component: ManufactureJobCardsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-job-cards',
      title: 'Sampling Job Card',
      breadcrumb: [{ label: 'Sampling Job Card', link: '' }],
      samplingJobCardView: true
    }
  },
  {
    path: 'raise',
    component: ManufactureJobCardRaiseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-job-cards',
      title: 'Raise Sampling Job Card',
      breadcrumb: [
        { label: 'Sampling Job Card', link: '..' },
        { label: 'Raise', link: '' }
      ],
      samplingJobCardView: true
    }
  }
];
