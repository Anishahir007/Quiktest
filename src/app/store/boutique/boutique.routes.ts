import { Routes } from '@angular/router';
import { BoutiquePosComponent } from './boutique-pos/boutique-pos.component';
import { BoutiqueOrdersComponent } from './boutique-orders/boutique-orders.component';
import { ViewBoutiqueOrderComponent } from './view-boutique-order/view-boutique-order.component';

export const boutiqueRoutes: Routes = [
  {
    path: '',
    redirectTo: 'pos',
    pathMatch: 'full'
  },
  {
    path: 'pos',
    component: BoutiquePosComponent,
    data: {
      title: 'Boutique POS',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'POS', link: '' }]
    }
  },
  {
    path: 'orders',
    component: BoutiqueOrdersComponent,
    data: {
      title: 'Boutique Orders',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'Orders', link: '' }]
    }
  },
  {
    path: 'orders/view/:id',
    component: ViewBoutiqueOrderComponent,
    data: {
      title: 'Boutique Order',
      breadcrumb: [{ label: 'Boutique', link: '/boutique' }, { label: 'Orders', link: '/boutique/orders' }, { label: 'View', link: '' }]
    }
  }
];
