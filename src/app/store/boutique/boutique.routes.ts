import { Routes } from '@angular/router';
import { BoutiquePosComponent } from './boutique-pos/boutique-pos.component';
import { BoutiqueOrdersComponent } from './boutique-orders/boutique-orders.component';
import { ViewBoutiqueOrderComponent } from './view-boutique-order/view-boutique-order.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const boutiqueRoutes: Routes = [
  {
    path: '',
    redirectTo: 'pos',
    pathMatch: 'full'
  },
  {
    path: 'pos',
    component: BoutiquePosComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'boutique',
      title: 'Boutique POS',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'POS', link: '' }]
    }
  },
  {
    path: 'orders',
    component: BoutiqueOrdersComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'boutique',
      title: 'Boutique Orders',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'Orders', link: '' }]
    }
  },
  {
    path: 'orders/view/:id',
    component: ViewBoutiqueOrderComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'boutique',
      title: 'Boutique Order',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'Orders', link: '/boutique/orders' }, { label: 'View', link: '' }]
    }
  }
];
