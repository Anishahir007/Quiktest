import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { fetchStoreSubcollectionOnce } from './ledger-firestore-once.util';
import {
  isPurchaseCancelled,
  money,
  purchaseBalancePending,
  purchaseGrandTotal,
  purchasePaidAmount,
} from './ledger-helpers';

type PayoutRow = {
  id: string;
  partyType: 'Vendor' | 'Agent' | 'Sales Person';
  partyName: string;
  partyRef: string;
  totalPayable: number;
  totalPaid: number;
  pending: number;
  openCount: number;
  totalPayableDisplay: string;
  totalPaidDisplay: string;
  pendingDisplay: string;
  rowRoute: string;
};

@Component({
  standalone: true,
  selector: 'app-payout-receipt',
  imports: [CommonModule, RouterModule, DynamicTableComponent],
  templateUrl: './payout-receipt.component.html',
  styleUrls: ['./payout-receipt.component.scss'],
})
export class PayoutReceiptComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: PayoutRow[] = [];

  totalPendingAll = 0;
  vendorPending = 0;
  agentPending = 0;
  salesCommissionPending = 0;

  tableColumns = [
    { label: 'Party Type', field: 'partyType' },
    { label: 'Party', field: 'partyName' },
    { label: 'Reference', field: 'partyRef' },
    { label: 'Payable', field: 'totalPayableDisplay' },
    { label: 'Paid', field: 'totalPaidDisplay' },
    { label: 'Pending to Pay', field: 'pendingDisplay' },
    { label: 'Open Items', field: 'openCount' },
  ];

  tableFilters = [
    { field: 'partyType', label: 'Type', type: 'select' as const, options: ['Vendor', 'Agent', 'Sales Person'] },
    { field: 'partyName', label: 'Party', type: 'text' as const },
  ];

  customActions = [
    {
      label: 'Open Ledger',
      icon: 'bi bi-box-arrow-up-right me-1',
      route: (row: PayoutRow) => row.rowRoute,
    },
  ];

  constructor(private route: ActivatedRoute, private firestore: Firestore) {}

  async ngOnInit(): Promise<void> {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ||
      this.route.parent?.snapshot.paramMap.get('slug') ||
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    await this.load();
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const [vendorRows, agentRows, salesRows] = await Promise.all([
        this.buildVendorRows(),
        this.buildAgentRows(),
        this.buildSalesCommissionRows(),
      ]);
      this.rows = [...vendorRows, ...agentRows, ...salesRows]
        .filter((r) => r.pending > 0.01 || r.totalPaid > 0.01)
        .sort((a, b) => b.pending - a.pending);

      this.vendorPending = money(vendorRows.reduce((s, r) => s + r.pending, 0));
      this.agentPending = money(agentRows.reduce((s, r) => s + r.pending, 0));
      this.salesCommissionPending = money(salesRows.reduce((s, r) => s + r.pending, 0));
      this.totalPendingAll = money(this.vendorPending + this.agentPending + this.salesCommissionPending);
    } catch (e) {
      console.error('payout-receipt load failed', e);
      this.rows = [];
      this.totalPendingAll = 0;
      this.vendorPending = 0;
      this.agentPending = 0;
      this.salesCommissionPending = 0;
    } finally {
      this.loading = false;
    }
  }

  private async buildVendorRows(): Promise<PayoutRow[]> {
    const purchases = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases');
    const map = new Map<string, { id: string; name: string; payable: number; paid: number; pending: number; open: number }>();

    for (const raw of purchases || []) {
      if (isPurchaseCancelled(raw)) continue;
      const total = purchaseGrandTotal(raw);
      const paid = purchasePaidAmount(raw);
      const pending = purchaseBalancePending(raw);
      if (total <= 0 && paid <= 0) continue;
      const id = String(raw.vendorId || '').trim();
      const name = String(raw.vendorName || '').trim() || '—';
      const key = id || `vn:${name.toLowerCase()}`;
      const row = map.get(key) || { id, name, payable: 0, paid: 0, pending: 0, open: 0 };
      row.payable = money(row.payable + total);
      row.paid = money(row.paid + paid);
      row.pending = money(row.pending + pending);
      if (pending > 0.01) row.open += 1;
      map.set(key, row);
    }

    return [...map.values()].map((x) => ({
      id: `vendor:${x.id || x.name}`,
      partyType: 'Vendor',
      partyName: x.name,
      partyRef: x.id || '—',
      totalPayable: x.payable,
      totalPaid: x.paid,
      pending: x.pending,
      openCount: x.open,
      totalPayableDisplay: this.formatMoney(x.payable),
      totalPaidDisplay: this.formatMoney(x.paid),
      pendingDisplay: this.formatMoney(x.pending),
      rowRoute: `/stores/${this.storeId}/accounts/vendor-payments`,
    }));
  }

  private async buildAgentRows(): Promise<PayoutRow[]> {
    const agents = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'agents');
    return (agents || []).map((a: any) => {
      const earned = money(Number(a?.totalCommissionEarned || 0));
      const paid = money(Number(a?.totalCommissionPaid || 0));
      const pending = money(Math.max(0, earned - paid));
      const id = String(a?.id || '');
      const name = String(a?.name || '—');
      return {
        id: `agent:${id || name}`,
        partyType: 'Agent' as const,
        partyName: name,
        partyRef: id || '—',
        totalPayable: earned,
        totalPaid: paid,
        pending,
        openCount: pending > 0.01 ? 1 : 0,
        totalPayableDisplay: this.formatMoney(earned),
        totalPaidDisplay: this.formatMoney(paid),
        pendingDisplay: this.formatMoney(pending),
        rowRoute: `/stores/${this.storeId}/agent-commission-tracker`,
      };
    });
  }

  private async buildSalesCommissionRows(): Promise<PayoutRow[]> {
    const [orders, payouts] = await Promise.all([
      fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
      fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'salesPersonCommissionPayments'),
    ]);

    const map = new Map<string, { id: string; name: string; payable: number; paid: number; open: number }>();

    for (const o of orders || []) {
      const spId = String(o?.salesPersonId || '').trim();
      const spName = String(o?.salesPersonName || '').trim() || (spId ? 'Unknown' : 'Unassigned');
      const key = spId || `sp:${spName.toLowerCase()}`;
      const amt = money(Number(o?.salesPersonCommissionAmount || 0));
      if (amt <= 0.009) continue;
      const row = map.get(key) || { id: spId, name: spName, payable: 0, paid: 0, open: 0 };
      row.payable = money(row.payable + amt);
      row.open += 1;
      map.set(key, row);
    }

    for (const p of payouts || []) {
      const spId = String(p?.salesPersonId || '').trim();
      const spName = String(p?.salesPersonName || '').trim() || (spId ? 'Unknown' : 'Unassigned');
      const key = spId || `sp:${spName.toLowerCase()}`;
      const row = map.get(key) || { id: spId, name: spName, payable: 0, paid: 0, open: 0 };
      row.paid = money(row.paid + Number(p?.amount || 0));
      map.set(key, row);
    }

    return [...map.values()].map((x) => {
      const pending = money(Math.max(0, x.payable - x.paid));
      return {
        id: `sales:${x.id || x.name}`,
        partyType: 'Sales Person' as const,
        partyName: x.name,
        partyRef: x.id || '—',
        totalPayable: x.payable,
        totalPaid: x.paid,
        pending,
        openCount: x.open,
        totalPayableDisplay: this.formatMoney(x.payable),
        totalPaidDisplay: this.formatMoney(x.paid),
        pendingDisplay: this.formatMoney(pending),
        rowRoute: `/stores/${this.storeId}/sales-person-commission-tracker`,
      };
    });
  }
}

