import { Routes } from '@angular/router';
import { LayoutComponent } from './layout/layout.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { ManufacturerDashboardComponent } from './menufacture-dashboard/manufacturer-dashboard.component';
import { ProductsComponent } from './products/products.component';
import { OrdersComponent } from './orders/orders.component';
import { CrmComponent } from './crm/crm.component';
import { SettingsComponent } from './settings/settings.component';
import { ReportComponent } from './report/report.component';
import { ManufacturerGuard } from './guards/manufacturer.guard';



export const dashboardRoutes: Routes = [
  {
    path: '',
    component: LayoutComponent,
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
      },
      {
        path: 'dashboard',
        component: DashboardComponent,
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacturer-dashboard',
        component: ManufacturerDashboardComponent,
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'products',
        loadChildren: () =>
          import('./products/products.routes').then((m) => m.productRoutes)
      },
      {
        path: 'orders',
        loadChildren: () =>
          import('./orders/orders.routes').then((m) => m.orderRoutes)
      },
       {
        path: 'purchase',
        loadChildren: () =>
          import('./purchase/purchase.routes').then((m) => m.purchaseRoutes)
      },
      {
        path: 'manufacture-purchase',
        loadChildren: () =>
          import('./manufacture-purchase/purchase.routes').then((m) => m.manufacturePurchaseRoutes)
      },
      {
        path: 'karigar-khata',
        loadChildren: () =>
          import('./manufacture-karigar-khata/karigar-khata.routes').then((m) => m.karigarKhataRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'job-slips',
        loadChildren: () =>
          import('./manufacture-job-slip/job-slips.routes').then((m) => m.jobSlipsRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'crm',
        loadChildren: () =>
          import('./crm/crm.routes').then((m) => m.crmRoutes)
      },
       {
        path: 'users',
        loadChildren: () =>
          import('./users/user.routes').then((m) => m.userRoute)
      },
      
      {
        path: 'settings',
        loadChildren: () =>
          import('./settings/settings.routes').then((m) => m.settingsRoutes)
      },
       {
        path: 'report',
        component: ReportComponent
      },
      {
        path: 'gst-report',
        loadChildren: () =>
          import('./gst-report/gst-report.routes').then((m) => m.gstReportRoutes)
      },
      {
        path: 'pos',
        loadChildren: () =>
          import('./pos/pos.routes').then((m) => m.posRoutes)
      },
    ]
  }
];