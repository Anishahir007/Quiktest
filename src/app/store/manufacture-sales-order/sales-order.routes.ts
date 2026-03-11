import { Routes } from '@angular/router';
import { SalesOrderListComponent } from './sales-order-list.component';
import { SalesOrderCreateComponent } from './sales-order-create.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureSalesOrderRoutes: Routes = [
  { path: '', component: SalesOrderListComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-sales-order', title: 'Sales Order', breadcrumb: [{ label: 'Sales Order', link: '' }] } },
  { path: 'create', component: SalesOrderCreateComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-sales-order', title: 'Create Sales Order', breadcrumb: [{ label: 'Sales Order', link: '/manufacture-sales-order' }, { label: 'Create', link: '' }] } },
  { path: 'edit/:id', component: SalesOrderCreateComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-sales-order', title: 'Edit Sales Order', breadcrumb: [{ label: 'Sales Order', link: '/manufacture-sales-order' }, { label: 'Edit', link: '' }] } },
];
