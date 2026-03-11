import { Routes } from '@angular/router';
import { ManufactureInventoryComponent } from './manufacture-inventory.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureInventoryRoutes: Routes = [
  {
    path: '',
    component: ManufactureInventoryComponent,
    canActivate: [moduleAccessGuard],
    data: { moduleKey: 'manufacture-inventory', title: 'Manufacture Inventory', breadcrumb: [{ label: 'Manufacture Inventory', link: '' }] }
  },
];

