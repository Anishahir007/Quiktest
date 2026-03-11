import { Routes } from '@angular/router';
import { RequirementListComponent } from './requirement-list.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureRequirementRoutes: Routes = [
  { path: '', component: RequirementListComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-requirement', title: 'Requirement Sheets & BOM', breadcrumb: [{ label: 'Requirement Sheets & BOM', link: '' }] } },
];

