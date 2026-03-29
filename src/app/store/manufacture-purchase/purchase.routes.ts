import { Routes } from '@angular/router';
import { ManufactureVendorComponent } from './vendor/vendor.component';
import { AddManufactureVendorComponent } from './add-vendor/add-vendor.component';
import { ManufactureAgentComponent } from './agent/agent.component';
import { AddManufactureAgentComponent } from './add-agent/add-agent.component';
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
    path: 'agent',
    component: ManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents',
      title: 'Agent',
      breadcrumb: [{ label: 'Agent', link: '' }]
    }
  },
  {
    path: 'agent/add',
    component: AddManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.agents',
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
      moduleKey: 'manufacture-purchase.agents',
      title: 'Edit Agent',
      breadcrumb: [
        { label: 'Agent', link: 'manufacture-purchase/agent' },
        { label: 'Edit', link: '' }
      ]
    }
  }
];
