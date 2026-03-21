import { Routes } from '@angular/router';
import { PaymentApprovalsQueueComponent } from './payment-approvals-queue.component';

export const paymentApprovalsRoutes: Routes = [
  {
    path: '',
    component: PaymentApprovalsQueueComponent,
    data: {
      title: 'Payment approvals',
      breadcrumb: [{ label: 'Payment approvals', link: '' }]
    }
  }
];
