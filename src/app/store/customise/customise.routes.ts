import { Routes } from '@angular/router';
import { TshirtCustomizerComponent } from './tshirt-customizer/tshirt-customizer.component';

export const customiseRoutes: Routes = [
  {
    path: '',
    redirectTo: 'designer',
    pathMatch: 'full'
  },
  {
    path: 'designer',
    component: TshirtCustomizerComponent,
    data: {
      title: 'T-Shirt Designer',
      breadcrumb: [{ label: 'Customise', link: '/customise' }, { label: 'Designer', link: '' }]
    }
  },
  {
    path: 'saved-designs',
    loadComponent: () =>
      import('./saved-designs').then((m) => m.SavedDesignsComponent),
    data: {
      title: 'Saved T-Shirt Designs',
      breadcrumb: [{ label: 'Customise', link: '/customise' }, { label: 'Saved Designs', link: '' }]
    }
  },
  {
    path: 'saved-designs/:id',
    loadComponent: () =>
      import('./saved-designs').then((m) => m.SavedDesignDetailComponent),
    data: {
      title: 'View T-Shirt Design',
      breadcrumb: [
        { label: 'Customise', link: '/customise' },
        { label: 'Saved Designs', link: '/customise/saved-designs' },
        { label: 'View', link: '' }
      ]
    }
  }
];
