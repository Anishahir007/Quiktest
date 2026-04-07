import { Routes } from '@angular/router';
import { ProfileComponent } from './profile/profile.component';
import { CustomisationComponent } from './customisation/customisation.component';
import { DomainComponent } from './domain/domain.component';
import { TaxationComponent } from './taxation/taxation.component';
import { ShippingComponent } from './shipping/shipping.component';
import { PoliciesComponent } from './policies/policies.component';
import { InvoicesComponent } from './invoices/invoices.component';
import { LocationsComponent } from './locations/locations.component';
import { ThemeComponent } from './theme/theme.component';
import { InstagramPostsComponent } from './instagram-posts/instagram-posts.component';
import { BlogComponent } from './blog/blog.component';
import { EmailBroadcastComponent } from './email-broadcast/email-broadcast.component';
import { BoutiqueInvoiceComponent } from './boutique-invoice/boutique-invoice.component';
import { CatalogPdfComponent } from './catalog-pdf/catalog-pdf.component';
import { BarcodeLabelsComponent } from './barcode-labels/barcode-labels.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const settingsRoutes: Routes = [
  {
    path: 'profile',
    component: ProfileComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Store Profile',
      breadcrumb: [
        { label: 'Settings', link: 'settings/profile' },
        { label: 'Profile', link: '' }
      ]
    }
  },
  {
    path: 'locations',
    component: LocationsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Store Locations',
      breadcrumb: [
        { label: 'Settings', link: 'settings/locations' },
        { label: 'Locations', link: '' }
      ]
    }
  },
  {
    path: 'catalog-pdf',
    component: CatalogPdfComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Catalog PDF',
      breadcrumb: [
        { label: 'Settings', link: 'settings/catalog-pdf' },
        { label: 'Catalog PDF', link: '' }
      ]
    }
  },
  {
    path: 'barcode-labels',
    component: BarcodeLabelsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Barcode labels',
      breadcrumb: [
        { label: 'Settings', link: 'settings/barcode-labels' },
        { label: 'Barcode labels', link: '' }
      ]
    }
  },
  {
    path: 'customisation',
    component: CustomisationComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Store Customisation',
      breadcrumb: [
        { label: 'Settings', link: 'settings/customisation' },
        { label: 'Customisation', link: '' }
      ]
    }
  },
  {
    path: 'theme',
    component: ThemeComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Store Theme',
      breadcrumb: [
        { label: 'Settings', link: 'settings/theme' },
        { label: 'Theme', link: '' }
      ]
    }
  },
  {
    path: 'domain',
    component: DomainComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Domain Connection',
      breadcrumb: [
        { label: 'Settings', link: 'settings/domain' },
        { label: 'Domain', link: '' }
      ]
    }
  },
  {
    path: 'taxation',
    component: TaxationComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Taxation Settings',
      breadcrumb: [
        { label: 'Settings', link: 'settings/taxation' },
        { label: 'Taxation', link: '' }
      ]
    }
  },
  {
    path: 'shipping',
    component: ShippingComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Shipping Settings',
      breadcrumb: [
        { label: 'Settings', link: 'settings/shipping' },
        { label: 'Shipping', link: '' }
      ]
    }
  },
  {
    path: 'invoices',
    component: InvoicesComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Invoice Customization',
      breadcrumb: [
        { label: 'Settings', link: 'settings/invoices' },
        { label: 'Invoices', link: '' }
      ]
    }
  },
  {
    path: 'boutique-invoice',
    component: BoutiqueInvoiceComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Boutique Invoice',
      breadcrumb: [
        { label: 'Settings', link: 'settings/boutique-invoice' },
        { label: 'Boutique Invoice', link: '' }
      ]
    }
  },
  {
    path: 'email-broadcast',
    component: EmailBroadcastComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Email Marketing & Broadcast',
      breadcrumb: [
        { label: 'Settings', link: 'settings/email-broadcast' },
        { label: 'Email Broadcast', link: '' }
      ]
    }
  },
  {
    path: 'instagram-posts',
    component: InstagramPostsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Instagram Posts & Reels',
      breadcrumb: [
        { label: 'Settings', link: 'settings/instagram-posts' },
        { label: 'Instagram Posts', link: '' }
      ]
    }
  },
  {
    path: 'blog',
    component: BlogComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'settings',
      title: 'Blog Management',
      breadcrumb: [
        { label: 'Settings', link: 'settings/blog' },
        { label: 'Blog', link: '' }
      ]
    }
  },
  // {
  //   path: 'policies',
  //   component: PoliciesComponent,
  //   data: {
  //     title: 'Store Policies',
  //     breadcrumb: [
  //       { label: 'Settings', link: 'settings/policies' },
  //       { label: 'Policies', link: '' }
  //     ]
  //   }
  // }
];
