import { Routes } from '@angular/router';
import { ManufacturerGuard } from '../guards/manufacturer.guard';
import { ProcurementListComponent } from './procurement-list.component';

export const manufactureProcurementRoutes: Routes = [
  {
    path: '',
    component: ProcurementListComponent,
    canActivate: [ManufacturerGuard],
    data: { title: 'Procurement & Sourcing Control', breadcrumb: [{ label: 'Procurement & Sourcing', link: '' }] },
  },
];
