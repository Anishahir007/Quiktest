import { Routes } from '@angular/router';
import { SizeMasterListComponent } from './size-master-list.component';

export const manufactureSizeMasterRoutes: Routes = [
  {
    path: '',
    component: SizeMasterListComponent,
    pathMatch: 'full',
  },
];

