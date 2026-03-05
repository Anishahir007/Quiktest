import { Routes } from '@angular/router';
import { TaMasterListComponent } from './ta-master-list.component';
import { TaMasterFormComponent } from './ta-master-form.component';

export const manufactureTaMasterRoutes: Routes = [
  { path: '', component: TaMasterListComponent },
  { path: 'create', component: TaMasterFormComponent },
  { path: 'edit/:id', component: TaMasterFormComponent },
];
