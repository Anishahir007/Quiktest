import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

interface ReportCard {
  title: string;
  description: string;
  route: string;
  icon: string;
  color: string;
}

@Component({
  selector: 'app-reports-index',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './reports-index.component.html',
  styleUrls: ['./reports-index.component.css']
})
export class ReportsIndexComponent implements OnInit {
  slug = '';
  isManufacturer = false;
  loadingType = true;

  private baseReports: ReportCard[] = [
    {
      title: 'Analytics Report',
      description: 'Sales summary, product & category performance, customer LTV, GST overview',
      route: '/report',
      icon: 'bi-graph-up-arrow',
      color: 'green'
    },
    {
      title: 'Store Wise Report',
      description: 'Revenue & orders by store location (same as POS location select)',
      route: '/store-wise-report',
      icon: 'bi-geo-alt-fill',
      color: 'green'
    },
    {
      title: 'Sales Person Report',
      description: 'Orders and revenue per sales person — expand to see order-wise list',
      route: '/sales-person-report',
      icon: 'bi-person-badge',
      color: 'green'
    },
    {
      title: 'Stock Chain Report',
      description:
        'Activity summary by division & department: opening, sales, returns, net sales, purchases, transfers & stock adjustment (qty & value), Excel export',
      route: '/stock-chain-report',
      icon: 'bi-diagram-3',
      color: 'green'
    },
    {
      title: 'GST Report',
      description: 'Sales register, HSN summary, GSTR-1, GSTR-3B and compliance reports',
      route: '/gst-report',
      icon: 'bi-file-earmark-text',
      color: 'green'
    }
  ];
  reports: ReportCard[] = [...this.baseReports];

  constructor(private route: ActivatedRoute, private firestore: Firestore) {
    this.slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug')
      || this.route.parent?.snapshot?.paramMap?.get('slug')
      || this.route.snapshot?.paramMap?.get('slug')
      || '';
  }

  async ngOnInit(): Promise<void> {
    if (!this.slug) {
      this.loadingType = false;
      return;
    }
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.slug}`));
      const typeRaw = snap.exists() ? String((snap.data() as any)?.type || '').toLowerCase() : '';
      this.isManufacturer = typeRaw.includes('manufactur');
    } catch {
      this.isManufacturer = false;
    } finally {
      const extra: ReportCard[] = this.isManufacturer
        ? [{
            title: 'Manufacture Agent Report',
            description: 'Top agents by orders, quantity, revenue and buyer base with CSV export',
            route: '/manufacture-agent-report',
            icon: 'bi-people-fill',
            color: 'green'
          }]
        : [];
      this.reports = [...this.baseReports, ...extra];
      this.loadingType = false;
    }
  }

  reportLink(r: ReportCard): string {
    return this.slug ? `/stores/${this.slug}${r.route}` : r.route;
  }
}
