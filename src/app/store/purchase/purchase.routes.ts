import { Routes } from '@angular/router';
import { PurchaseComponent } from './purchase.component';
import { AddPurchaseComponent } from './add-purchase/add-purchase.component';
import { VendorComponent } from './vendor/vendor.component';
import { AddVendorComponent } from './add-vendor/add-vendor.component';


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
 
];
