import { Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { AuthGuard } from './core/auth.guard';
import { ActiveStoreGuard } from './core/active-store.guard';
import { RedirectIfAuthenticatedGuard } from './core/redirect-if-auth.guard';
import { RoleGuard } from './core/role.guard';
import { NotFoundComponent } from './admin/not-found/not-found.component';


export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: LoginComponent, canActivate: [RedirectIfAuthenticatedGuard] },
 {
    path: 'admin',
    canActivate: [AuthGuard, RoleGuard(['admin', 'sales-manager', 'sales-associate'])],
    loadChildren: () => import('./admin/admin.routes').then(m => m.adminRoutes)
  },
  {
    path: 'stores/:slug',
    canActivate: [
      AuthGuard,
      ActiveStoreGuard,
      RoleGuard(
        [
          'store-admin',
          'sales-person',
          'inventory-manager',
          'store-owner',
          'accounts-manager',
          'accounts-executive',
          'account-manager',
          'accounts'
        ],
        true
      )
    ],
    loadChildren: () => import('./store/store.routes').then(m => m.dashboardRoutes)
  },

  {
    path: 'not-found',
    component: NotFoundComponent
  },
  {
    path: 'theme-preview/torani',
    loadComponent: () =>
      import('./theme-preview/torani-preview.component').then((m) => m.ToraniPreviewComponent)
  },


  { path: '**', component: NotFoundComponent }
];