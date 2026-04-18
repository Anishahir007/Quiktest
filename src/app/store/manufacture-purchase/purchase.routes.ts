import { Routes } from '@angular/router';
import { ManufactureVendorComponent } from './vendor/vendor.component';
import { AddManufactureVendorComponent } from './add-vendor/add-vendor.component';
import { ManufactureAgentComponent } from './agent/agent.component';
import { AddManufactureAgentComponent } from './add-agent/add-agent.component';
import { ManufactureAgentViewComponent } from './agent-view/agent-view.component';
import { ManufactureVendorViewComponent } from './vendor-view/vendor-view.component';
import { ManufactureBankMasterComponent } from './bank-master/bank-master.component';
import { AddManufactureBankMasterComponent } from './add-bank-master/add-bank-master.component';
import { ManufacturerGuard } from '../guards/manufacturer.guard';
import { moduleAccessGuard } from '../guards/module-access.guard';

/** Manufacturer-only Vendors & Agents. PO/GRN/returns use `/purchase`. */
export const manufacturePurchaseRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'vendor' },
  {
    path: 'vendor',
    component: ManufactureVendorComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendors',
      title: 'Vendor',
      breadcrumb: [{ label: 'Vendor', link: '' }]
    }
  },
  {
    path: 'vendor/add',
    component: AddManufactureVendorComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendors',
      title: 'Add Vendor',
      breadcrumb: [
        { label: 'Vendor', link: 'manufacture-purchase/vendor' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'vendor/:id',
    component: AddManufactureVendorComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendors',
      title: 'Edit Vendor',
      breadcrumb: [
        { label: 'Vendor', link: 'manufacture-purchase/vendor' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'vendor/:id/view',
    component: ManufactureVendorViewComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendors',
      title: 'View Vendor',
      breadcrumb: [
        { label: 'Vendor', link: 'manufacture-purchase/vendor' },
        { label: 'View', link: '' }
      ]
    }
  },
  {
    path: 'bank-master',
    component: ManufactureBankMasterComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.banks',
      title: 'Bank Master',
      breadcrumb: [{ label: 'Bank Master', link: '' }]
    }
  },
  {
    path: 'bank-master/add',
    component: AddManufactureBankMasterComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.banks',
      title: 'Add Bank Account',
      breadcrumb: [
        { label: 'Bank Master', link: 'manufacture-purchase/bank-master' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'bank-master/:id',
    component: AddManufactureBankMasterComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.banks',
      title: 'Edit Bank Account',
      breadcrumb: [
        { label: 'Bank Master', link: 'manufacture-purchase/bank-master' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'agent',
    component: ManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents.view',
      moduleKeysAnyOf: ['manufacture-purchase.agents.view', 'manufacture-purchase.agents.edit'],
      title: 'Agent',
      breadcrumb: [{ label: 'Agent', link: '' }]
    }
  },
  {
    path: 'agent/add',
    component: AddManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents.create',
      moduleKeysAnyOf: ['manufacture-purchase.agents.create', 'manufacture-purchase.agents.edit'],
      title: 'Add Agent',
      breadcrumb: [
        { label: 'Agent', link: 'manufacture-purchase/agent' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'agent/:id',
    component: AddManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents.edit',
      title: 'Edit Agent',
      breadcrumb: [
        { label: 'Agent', link: 'manufacture-purchase/agent' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'agent/:id/view',
    component: ManufactureAgentViewComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents.view',
      moduleKeysAnyOf: ['manufacture-purchase.agents.view', 'manufacture-purchase.agents.edit'],
      title: 'View Agent',
      breadcrumb: [
        { label: 'Agent', link: 'manufacture-purchase/agent' },
        { label: 'View', link: '' }
      ]
    }
  }
];
