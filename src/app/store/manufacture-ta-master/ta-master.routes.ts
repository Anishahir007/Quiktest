import { Routes } from '@angular/router';
import { TaMasterListComponent } from './ta-master-list.component';
import { TaMasterFormComponent } from './ta-master-form.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const manufactureTaMasterRoutes: Routes = [
  { path: '', component: TaMasterListComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-ta-master', title: 'T&A Master', breadcrumb: [{ label: 'T&A Master', link: '' }] } },
  { path: 'create', component: TaMasterFormComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-ta-master', title: 'Create T&A', breadcrumb: [{ label: 'T&A Master', link: '/manufacture-ta-master' }, { label: 'Create', link: '' }] } },
  { path: 'edit/:id', component: TaMasterFormComponent, canActivate: [moduleAccessGuard], data: { moduleKey: 'manufacture-ta-master', title: 'Edit T&A', breadcrumb: [{ label: 'T&A Master', link: '/manufacture-ta-master' }, { label: 'Edit', link: '' }] } },
];
