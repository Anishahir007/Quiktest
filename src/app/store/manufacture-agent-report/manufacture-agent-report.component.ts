import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';

type LeaderboardRow = {
  agentName: string;
  ordersCount: number;
  totalQty: number;
  totalRevenue: number;
  uniqueBuyers: number;
};

@Component({
  selector: 'app-manufacture-agent-report',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './manufacture-agent-report.component.html',
  styleUrls: ['./manufacture-agent-report.component.css']
})
export class ManufactureAgentReportComponent implements OnInit {
  storeId = '';
  loading = true;

  dateFrom = '';
  dateTo = '';
  agentQuery = '';
  sortBy: 'ordersCount' | 'totalQty' | 'totalRevenue' | 'uniqueBuyers' = 'totalRevenue';

  private purchases: any[] = [];
  private salesOrders: any[] = [];
  private orders: any[] = [];
  rows: LeaderboardRow[] = [];

  kpis = {
    topByOrders: { name: '—', value: 0 },
    topByQty: { name: '—', value: 0 },
    topByRevenue: { name: '—', value: 0 },
    topByBuyers: { name: '—', value: 0 }
  };

  constructor(private route: ActivatedRoute, private firestore: Firestore) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      this.route.snapshot.paramMap.get('slug') ??
      '';
    if (!slug) return;
    this.storeId = slug;
    this.loadData();
  }

  private loadData(): void {
    this.loading = true;
    const pRef = collection(this.firestore, `stores/${this.storeId}/purchases`);
    const sRef = collection(this.firestore, `stores/${this.storeId}/salesOrders`);
    const oRef = collection(this.firestore, `stores/${this.storeId}/orders`);

    collectionData(pRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.purchases = rows || [];
        this.recompute();
      },
      error: () => {
        this.purchases = [];
        this.recompute();
      }
    });

    collectionData(sRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.salesOrders = rows || [];
        this.recompute();
      },
      error: () => {
        this.salesOrders = [];
        this.recompute();
      }
    });

    collectionData(oRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        this.orders = rows || [];
        this.recompute();
      },
      error: () => {
        this.orders = [];
        this.recompute();
      }
    });
  }

  onFiltersChange(): void {
    this.recompute();
  }

  resetFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.agentQuery = '';
    this.sortBy = 'totalRevenue';
    this.recompute();
  }

  private recompute(): void {
    const from = this.dateFrom ? new Date(`${this.dateFrom}T00:00:00`) : null;
    const to = this.dateTo ? new Date(`${this.dateTo}T23:59:59`) : null;
    const q = this.agentQuery.trim().toLowerCase();

    const byAgent = new Map<string, { ordersCount: number; totalQty: number; totalRevenue: number; buyers: Set<string> }>();

    const ensure = (name: string) => {
      if (!byAgent.has(name)) byAgent.set(name, { ordersCount: 0, totalQty: 0, totalRevenue: 0, buyers: new Set<string>() });
      return byAgent.get(name)!;
    };

    const withinRange = (value: any): boolean => {
      if (!from && !to) return true;
      const d = this.toDate(value);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    };

    this.purchases.forEach((p: any) => {
      if (!withinRange(p?.createdAt || p?.invoiceDate)) return;
      const agentName = String(p?.agentName || '').trim();
      if (!agentName) return;
      if (q && !agentName.toLowerCase().includes(q)) return;

      const qty = Array.isArray(p?.items)
        ? p.items.reduce((sum: number, it: any) => {
            const sq = Array.isArray(it?.sizeQuantities)
              ? it.sizeQuantities.reduce((s: number, x: any) => s + Number(x?.qty || 0), 0)
              : 0;
            return sum + sq;
          }, 0)
        : 0;
      const revenue = Number(p?.total || 0);
      const buyer = String(p?.buyerName || p?.buyerEntity || p?.vendorName || '').trim().toLowerCase();

      const row = ensure(agentName);
      row.ordersCount += 1;
      row.totalQty += qty;
      row.totalRevenue += revenue;
      if (buyer) row.buyers.add(buyer);
    });

    this.salesOrders.forEach((o: any) => {
      if (!withinRange(o?.createdAt || o?.orderDate)) return;
      const agentName = String(o?.agentName || o?.responsibleMerchant || o?.merchant || '').trim();
      if (!agentName) return;
      if (q && !agentName.toLowerCase().includes(q)) return;

      const qty = Number(o?.orderQty || 0);
      const revenue = Number(o?.totalRevenue || (Number(o?.negotiatedPricePerPiece || 0) * qty) || 0);
      const buyer = String(o?.buyerName || o?.buyerEntity || '').trim().toLowerCase();

      const row = ensure(agentName);
      row.ordersCount += 1;
      row.totalQty += qty;
      row.totalRevenue += revenue;
      if (buyer) row.buyers.add(buyer);
    });

    this.orders.forEach((o: any) => {
      if (!withinRange(o?.createdAt || o?.orderDate)) return;
      const agentName = String(o?.agentName || o?.assignedToName || o?.assignedTo || o?.salesPersonName || '').trim();
      if (!agentName) return;
      if (q && !agentName.toLowerCase().includes(q)) return;

      const qty = Array.isArray(o?.items)
        ? o.items.reduce((sum: number, it: any) => sum + Number(it?.quantity || it?.qty || 0), 0)
        : 0;
      const revenue = Number(o?.total || 0);
      const buyer = String(
        o?.buyerName ||
        o?.buyerEntity ||
        `${o?.firstName || ''} ${o?.lastName || ''}`.trim() ||
        o?.customerName ||
        ''
      ).trim().toLowerCase();

      const row = ensure(agentName);
      row.ordersCount += 1;
      row.totalQty += qty;
      row.totalRevenue += revenue;
      if (buyer) row.buyers.add(buyer);
    });

    this.rows = Array.from(byAgent.entries())
      .map(([agentName, v]) => ({
        agentName,
        ordersCount: v.ordersCount,
        totalQty: v.totalQty,
        totalRevenue: Math.round(v.totalRevenue * 100) / 100,
        uniqueBuyers: v.buyers.size
      }))
      .sort((a, b) => Number(b[this.sortBy]) - Number(a[this.sortBy]));

    const top = (key: keyof LeaderboardRow) => this.rows[0] ? { name: this.rows[0].agentName, value: Number(this.rows[0][key] || 0) } : { name: '—', value: 0 };
    const byOrders = [...this.rows].sort((a, b) => b.ordersCount - a.ordersCount)[0];
    const byQty = [...this.rows].sort((a, b) => b.totalQty - a.totalQty)[0];
    const byRevenue = [...this.rows].sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
    const byBuyers = [...this.rows].sort((a, b) => b.uniqueBuyers - a.uniqueBuyers)[0];
    this.kpis = {
      topByOrders: byOrders ? { name: byOrders.agentName, value: byOrders.ordersCount } : top('ordersCount'),
      topByQty: byQty ? { name: byQty.agentName, value: byQty.totalQty } : top('totalQty'),
      topByRevenue: byRevenue ? { name: byRevenue.agentName, value: byRevenue.totalRevenue } : top('totalRevenue'),
      topByBuyers: byBuyers ? { name: byBuyers.agentName, value: byBuyers.uniqueBuyers } : top('uniqueBuyers')
    };
    this.loading = false;
  }

  exportCsv(): void {
    const lines = [
      ['Agent', 'Orders', 'Order Quantity', 'Revenue', 'Unique Buyers'],
      ...this.rows.map((r) => [r.agentName, String(r.ordersCount), String(r.totalQty), String(r.totalRevenue), String(r.uniqueBuyers)])
    ];
    const csv = lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `manufacture-agent-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') {
      try { return v.toDate(); } catch { return null; }
    }
    const parsed = new Date(v);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
}

