import { Routes } from '@angular/router';
import { TshirtCustomizerComponent } from './tshirt-customizer/tshirt-customizer.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const customiseRoutes: Routes = [
  {
    path: '',
    redirectTo: 'designer',
    pathMatch: 'full'
  },
  {
    path: 'designer',
    component: TshirtCustomizerComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'customise',
      title: 'T-Shirt Designer',
      breadcrumb: [{ label: 'Customise', link: '/customise' }, { label: 'Designer', link: '' }]
    }
  },
  {
    path: 'saved-designs',
    loadComponent: () =>
      import('./saved-designs').then((m) => m.SavedDesignsComponent),
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'customise',
      title: 'Saved T-Shirt Designs',
      breadcrumb: [{ label: 'Customise', link: '/customise' }, { label: 'Saved Designs', link: '' }]
    }
  },
  {
    path: 'saved-designs/:id',
    loadComponent: () =>
      import('./saved-designs').then((m) => m.SavedDesignDetailComponent),
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'customise',
      title: 'View T-Shirt Design',
      breadcrumb: [
        { label: 'Customise', link: '/customise' },
        { label: 'Saved Designs', link: '/customise/saved-designs' },
        { label: 'View', link: '' }
      ]
    }
  }
];
