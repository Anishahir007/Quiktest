import { Routes } from '@angular/router';
import { ManufacturerGuard } from '../guards/manufacturer.guard';
import { ProcurementListComponent } from './procurement-list.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureProcurementRoutes: Routes = [
  {
    path: '',
    component: ProcurementListComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: { moduleKey: 'manufacture-procurement', title: 'Procurement & Sourcing Control', breadcrumb: [{ label: 'Procurement & Sourcing', link: '' }] },
  },
];
