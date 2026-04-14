import { Routes } from '@angular/router';
import { OrdersComponent } from './orders.component';
import { UpsertOrderComponent } from './orders/upsert-order/upsert-order.component';
import { ViewOrderComponent } from './orders/view-order/view-order.component';
import { AbandonedOrdersComponent } from './orders/abandoned-orders/abandoned-orders.component';
import { DraftOrdersComponent } from './orders/draft-orders/draft-orders.component';
import { ReturnOrderComponent } from './orders/return-order/return-order.component';
import { CreditNotesComponent } from './credit-notes/credit-notes.component';
import { ViewDraftOrderComponent } from './orders/view-draft-order/view-draft-order.component';
import { CreateDraftChallanComponent } from './orders/create-draft-challan/create-draft-challan.component';
import { moduleAccessGuard } from '../guards/module-access.guard';


export const orderRoutes: Routes = [
  {
    path: '',
    component: OrdersComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.view',
      title: 'Orders',
      breadcrumb: [
        { label: 'Orders', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: UpsertOrderComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.create',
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
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.view',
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
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.return',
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
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.view',
      title: 'Abandoned Orders',
      breadcrumb: [
        { label: 'Abandoned Orders', link: '' }
      ]
    }
  },
  {
    path: 'credit-notes',
    component: CreditNotesComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.creditNotes',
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
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.draft',
      title: 'Draft Orders',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Draft Orders', link: '' }
      ]
    }
  },
  {
    path: 'view-draft/:id',
    component: ViewDraftOrderComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.draft',
      title: 'Draft Order Details',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Draft Orders', link: '/orders/draft-orders' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'view-draft/:id/create-challan',
    component: CreateDraftChallanComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'orders.draft',
      title: 'Create Sales Challan',
      breadcrumb: [
        { label: 'Orders', link: '/orders' },
        { label: 'Draft Orders', link: '/orders/draft-orders' },
        { label: 'Create Challan', link: '' }
      ]
    }
  }
];