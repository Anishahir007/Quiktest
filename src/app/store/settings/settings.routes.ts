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

export const settingsRoutes: Routes = [
  {
    path: 'profile',
    component: ProfileComponent,
    data: {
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
    data: {
      title: 'Store Locations',
      breadcrumb: [
        { label: 'Settings', link: 'settings/locations' },
        { label: 'Locations', link: '' }
      ]
    }
  },
  {
    path: 'customisation',
    component: CustomisationComponent,
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
    data: {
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
