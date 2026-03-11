import { Routes } from '@angular/router';
import { ManufacturePurchaseComponent } from './purchase.component';
import { AddManufacturePurchaseComponent } from './add-purchase/add-purchase.component';
import { ManufactureVendorComponent } from './vendor/vendor.component';
import { AddManufactureVendorComponent } from './add-vendor/add-vendor.component';
import { ManufactureAgentComponent } from './agent/agent.component';
import { AddManufactureAgentComponent } from './add-agent/add-agent.component';
import { ManufacturerGuard } from '../guards/manufacturer.guard';
import { moduleAccessGuard } from '../guards/module-access.guard';


export const manufacturePurchaseRoutes: Routes = [
  {
    path: '',
    component: ManufacturePurchaseComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase',
      title: 'Manufacture Purchase',
      breadcrumb: [
        { label: 'Manufacture Purchase', link: '' }
      ]
    }
  },
  {
    path: 'add',
    component: AddManufacturePurchaseComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase',
      title: 'Add Purchase',
      breadcrumb: [
        { label: 'Manufacture Purchase', link: '/manufacture-purchase' },
        { label: 'Add', link: '' }
      ]
    }
  },
  {
    path: 'add/:id',
    component: AddManufacturePurchaseComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase',
      title: 'Edit Purchase',
      breadcrumb: [
        { label: 'Manufacture Purchase', link: '/manufacture-purchase' },
        { label: 'Edit', link: '' }
      ]
    }
  },
  {
    path: 'vendor',
    component: ManufactureVendorComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendor',
      title: 'Vendor',
      breadcrumb: [
        { label: 'Vendor', link: '' }
      ]
    }
  },
  {
    path: 'vendor/add',
    component: AddManufactureVendorComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendor',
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
      moduleKey: 'manufacture-purchase.vendor',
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
      moduleKey: 'manufacture-purchase.vendor',
      title: 'Agent',
      breadcrumb: [
        { label: 'Agent', link: '' }
      ]
    }
  },
  {
    path: 'agent/add',
    component: AddManufactureAgentComponent,
    canActivate: [ManufacturerGuard, moduleAccessGuard],
    data: {
      moduleKey: 'manufacture-purchase.vendor',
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
      moduleKey: 'manufacture-purchase.vendor',
      title: 'Edit Agent',
      breadcrumb: [
        { label: 'Agent', link: 'manufacture-purchase/agent' },
        { label: 'Edit', link: '' }
      ]
    }
  },
 
];
