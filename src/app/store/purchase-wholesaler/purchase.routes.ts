import { Routes } from '@angular/router';
import { PurchaseComponent } from './purchase.component';
import { AddPurchaseComponent } from './add-purchase/add-purchase.component';
import { VendorComponent } from './vendor/vendor.component';
import { AddVendorComponent } from './add-vendor/add-vendor.component';
import { AgentComponent } from './agent/agent.component';
import { AddAgentComponent } from './add-agent/add-agent.component';
import { PurchaseReturnsComponent } from './purchase-returns/purchase-returns.component';
import { AddPurchaseReturnComponent } from './add-purchase-return/add-purchase-return.component';
import { ViewPurchaseReturnComponent } from './purchase-returns/view-purchase-return/view-purchase-return.component';
import { GrnComponent } from './grn/grn.component';
import { ViewPurchaseComponent } from './view-purchase/view-purchase.component';
import { moduleAccessGuard } from '../guards/module-access.guard';


export const purchaseRoutes: Routes = [
  {
    path: '',
    component: PurchaseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.view',
      title: 'Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddPurchaseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.create',
      title: 'Add Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'add/:id',
    component: AddPurchaseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.create',
      title: 'Edit Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'view/:id',
    component: ViewPurchaseComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.view',
      title: 'View Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'grn/:id',
    component: GrnComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.create',
      title: 'Goods Receipt',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'GRN', link: '' }
      ]
    }
  },
  {
    path: 'returns/:id',
    component: ViewPurchaseReturnComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.returns',
      title: 'View Purchase Return',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Returns', link: '/purchase/returns' },
        { label: 'View Return', link: '' }
      ]
    }
  },
  {
    path: 'returns',
    component: PurchaseReturnsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.returns',
      title: 'Purchase Returns',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Returns', link: '' }
      ]
    }
  },
  {
    path: 'return/:id',
    component: AddPurchaseReturnComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.returns',
      title: 'Create Purchase Return',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Return', link: '' }
      ]
    }
  },
  {
    path: 'vendor',
    component: VendorComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.vendors',
      title: 'Vendor',
      breadcrumb: [
        { label: 'Vendor', link: '' }
      ]
    }
  },
  {
    path: 'vendor/add',
    component: AddVendorComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.vendors',
      title: 'Add Vendor',
      breadcrumb: [
        { label: 'Vendor', link: 'purchase/vendor' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'vendor/:id',
    component: AddVendorComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.vendors',
      title: 'Edit Cendor',
      breadcrumb: [
        { label: 'Vendor', link: 'purchase/vendor' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'agent',
    component: AgentComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.agents',
      title: 'Agent',
      breadcrumb: [
        { label: 'Agent', link: '' }
      ]
    }
  },
  {
    path: 'agent/add',
    component: AddAgentComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.agents',
      title: 'Add Agent',
      breadcrumb: [
        { label: 'Agent', link: 'purchase/agent' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'agent/:id',
    component: AddAgentComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'purchase.agents',
      title: 'Edit Agent',
      breadcrumb: [
        { label: 'Agent', link: 'purchase/agent' },
        { label: 'Edit', link: '' }
      ]
    }
  },
 
];
