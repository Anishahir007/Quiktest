import { Routes } from '@angular/router';
import { SalesOrderListComponent } from './sales-order-list.component';
import { SalesOrderCreateComponent } from './sales-order-create.component';

export const manufactureSalesOrderRoutes: Routes = [
  { path: '', component: SalesOrderListComponent },
  { path: 'create', component: SalesOrderCreateComponent },
  { path: 'edit/:id', component: SalesOrderCreateComponent },
];
