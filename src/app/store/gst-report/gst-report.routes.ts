import { Routes } from '@angular/router';
import { GstReportComponent } from './gst-report.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const gstReportRoutes: Routes = [
  {
    path: '',
    component: GstReportComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'gst-report',
      title: 'GST Report',
      breadcrumb: [{ label: 'GST Report', link: '' }]
    }
  }
];

