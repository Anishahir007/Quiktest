import { Routes } from '@angular/router';
import { OrdersComponent } from './orders.component';
import { UpsertOrderComponent } from './orders/upsert-order/upsert-order.component';
import { ViewOrderComponent } from './orders/view-order/view-order.component';
import { AbandonedOrdersComponent } from './orders/abandoned-orders/abandoned-orders.component';
import { DraftOrdersComponent } from './orders/draft-orders/draft-orders.component';
import { ReturnOrderComponent } from './orders/return-order/return-order.component';
import { CreditNotesComponent } from './credit-notes/credit-notes.component';


export const orderRoutes: Routes = [
  {
    path: '',
    component: OrdersComponent,
    data: {
      title: 'Orders',
      breadcrumb: [
        { label: 'Orders', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: UpsertOrderComponent,
    data: {
      title: 'Add Order',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'view/:id',
    component: ViewOrderComponent,
    data: {
      title: 'Order Details',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'return/:id',
    component: ReturnOrderComponent,
    data: {
      title: 'Return Order',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Return', link: '' }
      ]
    }
  },
  {
    path: 'abandoned',
    component: AbandonedOrdersComponent,
    data: {
      title: 'Abandoned Orders',
      breadcrumb: [
        { label: 'Abandoned Orders', link: '' }
      ]
    }
  },
  {
    path: 'credit-notes',
    component: CreditNotesComponent,
    data: {
      title: 'Credit notes',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Credit notes', link: '' }
      ]
    }
  },
  {
    path: 'draft-orders',
    component: DraftOrdersComponent,
    data: {
      title: 'Draft Orders',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Draft Orders', link: '' }
      ]
    }
  }
];