import { Routes } from '@angular/router';
import { LayoutComponent } from './layout/layout.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { WholesalerDashboardComponent } from './wholesaler-dashboard/wholesaler-dashboard.component';
import { ManufacturerDashboardComponent } from './menufacture-dashboard/manufacturer-dashboard.component';
import { ProductsComponent } from './products/products.component';
import { OrdersComponent } from './orders/orders.component';
import { CrmComponent } from './crm/crm.component';
import { SettingsComponent } from './settings/settings.component';
import { ReportComponent } from './report/report.component';
import { SalesPersonReportComponent } from './sales-person-report/sales-person-report.component';
import { SalesPersonCommissionTrackerComponent } from './sales-person-report/sales-person-commission-tracker.component';
import { AgentCommissionTrackerComponent } from './sales-person-report/agent-commission-tracker.component';
import { StoreWiseReportComponent } from './store-wise-report/store-wise-report.component';
import { ReportsIndexComponent } from './reports-index/reports-index.component';
import { ManufactureAgentReportComponent } from './manufacture-agent-report/manufacture-agent-report.component';
import { StockChainReportComponent } from './stock-chain-report/stock-chain-report.component';
import { ManufacturerGuard } from './guards/manufacturer.guard';
import { RetailerGuard } from './guards/retailer.guard';
import { WholesalerGuard } from './guards/wholesaler.guard';
import { DashboardRedirectGuard } from './guards/dashboard-redirect.guard';
import { RetailerWholesalerGuard, retailerWholesalerCanMatch } from './guards/retailer-wholesaler.guard';
import { CrmPlanGuard } from './guards/crm-plan.guard';
import { BoutiquePlanGuard, BoutiquePlanCanMatch } from './guards/boutique-plan.guard';
import { moduleAccessGuard } from './guards/module-access.guard';
import {
  RetailerPosCanMatch,
  WholesalerPosCanMatch,
  ManufacturerPosCanMatch,
  RetailerProductCanMatch,
  WholesalerProductCanMatch,
  ManufacturerProductCanMatch,
  RetailerOrdersCanMatch,
  WholesalerOrdersCanMatch,
  ManufacturerOrdersCanMatch,
  RetailerPurchaseCanMatch,
  WholesalerPurchaseCanMatch,
  ManufacturerPurchaseCanMatch,
  RetailerCrmCanMatch,
  WholesalerCrmCanMatch,
  ManufacturerCrmCanMatch,
  RetailerUsersCanMatch,
  WholesalerUsersCanMatch,
  ManufacturerUsersCanMatch,
  RetailerKarigarKhataCanMatch,
  WholesalerKarigarKhataCanMatch,
  ManufacturerKarigarKhataCanMatch,
  RetailerJobSlipsCanMatch,
  WholesalerJobSlipsCanMatch,
  ManufacturerJobSlipsCanMatch,
  RetailerExpensesCanMatch,
  WholesalerExpensesCanMatch,
  ManufacturerExpensesCanMatch,
  RetailerCreditManagementCanMatch,
  WholesalerCreditManagementCanMatch,
  ManufacturerCreditManagementCanMatch
} from './guards/pos-store-type-can-match.guard';
import { NoAccessComponent } from './no-access/no-access.component';
import { paymentApprovalsRoleGuard } from './payment-approvals/payment-approvals-role.guard';



export const dashboardRoutes: Routes = [
  {
    path: '',
    component: LayoutComponent,
    children: [
      {
        path: '',
        component: DashboardComponent,
        canActivate: [DashboardRedirectGuard]
      },
      {
        path: 'dashboard',
        component: DashboardComponent,
        canActivate: [ManufacturerGuard, RetailerGuard]
      },
      {
        path: 'wholesaler-dashboard',
        component: WholesalerDashboardComponent,
        canActivate: [WholesalerGuard]
      },
      {
        path: 'manufacturer-dashboard',
        component: ManufacturerDashboardComponent,
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'products',
        loadChildren: () =>
          import('./products/products.routes').then((m) => m.productRoutes),
        canMatch: [RetailerProductCanMatch]
      },
      {
        path: 'products',
        loadChildren: () =>
          import('./products-wholesaler/products.routes').then((m) => m.productRoutes),
        canMatch: [WholesalerProductCanMatch]
      },
      {
        path: 'products',
        loadChildren: () =>
          import('./products-manufacture/products.routes').then((m) => m.productRoutes),
        canMatch: [ManufacturerProductCanMatch]
      },
      {
        path: 'no-access',
        component: NoAccessComponent,
        data: {
          title: 'No access',
          breadcrumb: [
            { label: 'No access', link: '' }
          ]
        }
      },
      {
        path: 'orders',
        loadChildren: () =>
          import('./orders/orders.routes').then((m) => m.orderRoutes),
        canMatch: [RetailerOrdersCanMatch]
      },
      {
        path: 'orders',
        loadChildren: () =>
          import('./orders-wholesaler/orders.routes').then((m) => m.orderRoutes),
        canMatch: [WholesalerOrdersCanMatch]
      },
      {
        path: 'orders',
        loadChildren: () =>
          import('./orders-manufacture/orders.routes').then((m) => m.orderRoutes),
        canMatch: [ManufacturerOrdersCanMatch]
      },
      {
        path: 'payment-approvals',
        loadChildren: () =>
          import('./payment-approvals/payment-approvals.routes').then((m) => m.paymentApprovalsRoutes),
        canActivate: [ManufacturerGuard, paymentApprovalsRoleGuard],
        data: {
          title: 'Payment approvals',
          breadcrumb: [{ label: 'Payment approvals', link: '' }]
        }
      },
      {
        path: 'accounts',
        loadChildren: () =>
          import('./payment-ledgers/payment-ledgers.routes').then((m) => m.paymentLedgersRoutes),
        data: {
          title: 'Accounts',
          breadcrumb: [{ label: 'Accounts', link: '' }]
        }
      },
       {
        path: 'purchase',
        loadChildren: () =>
          import('./purchase/purchase.routes').then((m) => m.purchaseRoutes),
        canMatch: [RetailerPurchaseCanMatch]
      },
      {
        path: 'purchase',
        loadChildren: () =>
          import('./purchase-wholesaler/purchase.routes').then((m) => m.purchaseRoutes),
        canMatch: [WholesalerPurchaseCanMatch]
      },
      {
        path: 'purchase',
        loadChildren: () =>
          import('./purchase-manufacture/purchase.routes').then((m) => m.purchaseRoutes),
        canMatch: [ManufacturerPurchaseCanMatch]
      },
      {
        path: 'expenses',
        loadChildren: () =>
          import('./expenses/expenses.routes').then((m) => m.expensesRoutes),
        canMatch: [RetailerExpensesCanMatch]
      },
      {
        path: 'expenses',
        loadChildren: () =>
          import('./expenses-wholesaler/expenses.routes').then((m) => m.expensesRoutes),
        canMatch: [WholesalerExpensesCanMatch]
      },
      {
        path: 'expenses',
        loadChildren: () =>
          import('./expenses-manufacture/expenses.routes').then((m) => m.expensesRoutes),
        canMatch: [ManufacturerExpensesCanMatch]
      },
      {
        path: 'manufacture-purchase',
        loadChildren: () =>
          import('./manufacture-purchase/purchase.routes').then((m) => m.manufacturePurchaseRoutes)
      },
      {
        path: 'manufacture-inventory',
        loadChildren: () =>
          import('./manufacture-inventory/inventory.routes').then((m) => m.manufactureInventoryRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-master',
        loadChildren: () =>
          import('./manufacture-master').then((m) => m.manufactureMasterRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-size-master',
        loadChildren: () =>
          import('./manufacture-size-master').then((m) => m.manufactureSizeMasterRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-sampling',
        loadChildren: () =>
          import('./manufacture-sampling').then((m) => m.manufactureSamplingRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-sales-order',
        loadChildren: () =>
          import('./manufacture-sales-order').then((m) => m.manufactureSalesOrderRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-ta-master',
        loadChildren: () =>
          import('./manufacture-ta-master').then((m) => m.manufactureTaMasterRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-requirement',
        loadChildren: () =>
          import('./manufacture-requirement/requirement.routes').then((m) => m.manufactureRequirementRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-job-requirement',
        loadChildren: () =>
          import('./manufacture-requirement/requirement.routes').then((m) => m.manufactureRequirementRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-procurement',
        loadChildren: () =>
          import('./manufacture-procurement').then((m) => m.manufactureProcurementRoutes),
        canActivate: [ManufacturerGuard]
      },
      {
        path: 'manufacture-job-cards',
        loadChildren: () =>
          import('./manufacture-job-cards/job-cards.routes').then((m) => m.manufactureJobCardsRoutes),
        canActivate: [ManufacturerGuard]
      },

      {
        path: 'karigar-khata',
        loadChildren: () =>
          import('./karigar-khata/karigar-khata.routes').then((m) => m.karigarKhataRoutes),
        canMatch: [RetailerKarigarKhataCanMatch]
      },
      {
        path: 'karigar-khata',
        loadChildren: () =>
          import('./karigar-khata-wholesaler/karigar-khata.routes').then((m) => m.karigarKhataRoutes),
        canMatch: [WholesalerKarigarKhataCanMatch]
      },
      {
        path: 'karigar-khata',
        loadChildren: () =>
          import('./karigar-khata-manufacture/karigar-khata.routes').then((m) => m.karigarKhataRoutes),
        canMatch: [ManufacturerKarigarKhataCanMatch]
      },
      {
        path: 'job-slips',
        loadChildren: () =>
          import('./job-slip/job-slips.routes').then((m) => m.jobSlipsRoutes),
        canMatch: [RetailerJobSlipsCanMatch]
      },
      {
        path: 'job-slips',
        loadChildren: () =>
          import('./job-slip-wholesaler/job-slips.routes').then((m) => m.jobSlipsRoutes),
        canMatch: [WholesalerJobSlipsCanMatch]
      },
      {
        path: 'job-slips',
        loadChildren: () =>
          import('./job-slip-manufacture/job-slips.routes').then((m) => m.jobSlipsRoutes),
        canMatch: [ManufacturerJobSlipsCanMatch]
      },
      {
        path: 'crm',
        loadChildren: () =>
          import('./crm/crm.routes').then((m) => m.crmRoutes),
        canMatch: [RetailerCrmCanMatch],
        canActivate: [CrmPlanGuard]
      },
      {
        path: 'crm',
        loadChildren: () =>
          import('./crm-wholesaler/crm.routes').then((m) => m.crmRoutes),
        canMatch: [WholesalerCrmCanMatch],
        canActivate: [CrmPlanGuard]
      },
      {
        path: 'crm',
        loadChildren: () =>
          import('./crm-manufacture/crm.routes').then((m) => m.crmRoutes),
        canMatch: [ManufacturerCrmCanMatch],
        canActivate: [CrmPlanGuard]
      },
       {
        path: 'users',
        loadChildren: () =>
          import('./users/user.routes').then((m) => m.userRoute),
        canMatch: [RetailerUsersCanMatch]
      },
      {
        path: 'users',
        loadChildren: () =>
          import('./users-wholesaler/user.routes').then((m) => m.userRoute),
        canMatch: [WholesalerUsersCanMatch]
      },
      {
        path: 'users',
        loadChildren: () =>
          import('./users-manufacture/user.routes').then((m) => m.userRoute),
        canMatch: [ManufacturerUsersCanMatch]
      },
      
      {
        path: 'settings',
        loadChildren: () =>
          import('./settings/settings.routes').then((m) => m.settingsRoutes)
      },
      {
        path: 'reports',
        component: ReportsIndexComponent,
        canActivate: [moduleAccessGuard],
        data: { moduleKey: 'reports', title: 'Reports', breadcrumb: [{ label: 'Reports', link: '' }] }
      },
       {
        path: 'report',
        component: ReportComponent,
        canActivate: [moduleAccessGuard],
        data: { moduleKey: 'report', title: 'Analytics Report', breadcrumb: [{ label: 'Analytics Report', link: '' }] }
      },
      {
        path: 'store-wise-report',
        component: StoreWiseReportComponent,
        canActivate: [moduleAccessGuard],
        data: { moduleKey: 'store-wise-report', title: 'Store Wise Report', breadcrumb: [{ label: 'Store Wise Report', link: '' }] }
      },
      {
        path: 'sales-person-report',
        component: SalesPersonReportComponent,
        canActivate: [moduleAccessGuard],
        data: { moduleKey: 'sales-person-report', title: 'Sales Person Report', breadcrumb: [{ label: 'Sales Person Report', link: '' }] }
      },
      {
        path: 'sales-person-commission-tracker',
        component: SalesPersonCommissionTrackerComponent,
        canActivate: [moduleAccessGuard],
        data: {
          moduleKey: 'sales-person-commission-tracker',
          title: 'Sales Person Commission Tracker',
          breadcrumb: [{ label: 'Sales Person Commission Tracker', link: '' }]
        }
      },
      {
        path: 'agent-commission-tracker',
        component: AgentCommissionTrackerComponent,
        canActivate: [moduleAccessGuard],
        data: {
          moduleKey: 'sales-person-commission-tracker',
          title: 'Agent Commission Tracker',
          breadcrumb: [{ label: 'Agent Commission Tracker', link: '' }]
        }
      },
      {
        path: 'stock-chain-report',
        component: StockChainReportComponent,
        canActivate: [moduleAccessGuard],
        data: {
          moduleKey: 'stock-chain-report',
          title: 'Stock Chain Report',
          breadcrumb: [{ label: 'Stock Chain Report', link: '' }]
        }
      },
      {
        path: 'manufacture-agent-report',
        component: ManufactureAgentReportComponent,
        canActivate: [ManufacturerGuard, moduleAccessGuard],
        data: { moduleKey: 'manufacture-agent-report', title: 'Manufacture Agent Report', breadcrumb: [{ label: 'Manufacture Agent Report', link: '' }] }
      },
      {
        path: 'gst-report',
        loadChildren: () =>
          import('./gst-report/gst-report.routes').then((m) => m.gstReportRoutes)
      },
      {
        path: 'pos',
        loadChildren: () =>
          import('./pos/pos.routes').then((m) => m.posRoutes),
        canMatch: [RetailerPosCanMatch]
      },
      {
        path: 'pos',
        loadChildren: () =>
          import('./pos-wholesaler/pos.routes').then((m) => m.posRoutes),
        canMatch: [WholesalerPosCanMatch]
      },
      {
        path: 'pos',
        loadChildren: () =>
          import('./pos-manufacture/pos.routes').then((m) => m.posRoutes),
        canMatch: [ManufacturerPosCanMatch]
      },
      {
        path: 'boutique',
        loadChildren: () =>
          import('./boutique').then((m) => m.boutiqueRoutes),
        canMatch: [BoutiquePlanCanMatch],
        canActivate: [BoutiquePlanGuard]
      },
      {
        path: 'customise',
        loadChildren: () =>
          import('./customise/index').then((m) => m.customiseRoutes)
      },
      {
        path: 'credit-management',
        loadChildren: () =>
          import('./credit-management').then((m) => m.creditManagementRoutes),
        canMatch: [RetailerCreditManagementCanMatch]
      },
      {
        path: 'credit-management',
        loadChildren: () =>
          import('./credit-management-wholesaler').then((m) => m.creditManagementRoutes),
        canMatch: [WholesalerCreditManagementCanMatch]
      },
      {
        path: 'credit-management',
        loadChildren: () =>
          import('./credit-management-manufacture').then((m) => m.creditManagementRoutes),
        canMatch: [ManufacturerCreditManagementCanMatch]
      },
    ]
  }
];