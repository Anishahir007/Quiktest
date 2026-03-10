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


export const purchaseRoutes: Routes = [
  {
    path: '',
    component: PurchaseComponent,
    data: {
      title: 'Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddPurchaseComponent,
    data: {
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
    data: {
      title: 'Edit Purchase',
      breadcrumb: [
        { label: 'Purchase', link: '/purchase' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'grn/:id',
    component: GrnComponent,
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
      title: 'Vendor',
      breadcrumb: [
        { label: 'Vendor', link: '' }
      ]
    }
  },
  {
    path: 'vendor/add',
    component: AddVendorComponent,
    data: {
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
    data: {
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
    data: {
      title: 'Agent',
      breadcrumb: [
        { label: 'Agent', link: '' }
      ]
    }
  },
  {
    path: 'agent/add',
    component: AddAgentComponent,
    data: {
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
    data: {
      title: 'Edit Agent',
      breadcrumb: [
        { label: 'Agent', link: 'purchase/agent' },
        { label: 'Edit', link: '' }
      ]
    }
  },
 
];
