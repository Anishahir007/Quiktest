import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, query, orderBy } from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { fetchStoreSubcollectionOnce } from './ledger-firestore-once.util';

type DeliveryChallanRow = {
  rowTrackId: string;
  sourceType: 'order-draft-challan' | 'stock-transfer';
  challanNo: string;
  date: Date | null;
  dateDisplay: string;
  reference: string;
  customerOrTo: string;
  qty: number;
  parcelCount: number;
  sourceLabel: string;
  routeId: string;
};

@Component({
  standalone: true,
  selector: 'app-delivery-challans',
  imports: [CommonModule, DynamicTableComponent],
  templateUrl: './delivery-challans.component.html',
  styleUrls: ['./delivery-challans.component.scss'],
})
export class DeliveryChallansComponent implements OnInit {
  storeId = '';
  loading = true;
  rows: DeliveryChallanRow[] = [];

  tableColumns = [
    { label: 'Delivery Challan #', field: 'challanNo' },
    { label: 'Date', field: 'dateDisplay' },
    { label: 'Source', field: 'sourceLabel' },
    { label: 'Reference', field: 'reference' },
    { label: 'Party / Location', field: 'customerOrTo' },
    { label: 'Qty', field: 'qty' },
    { label: 'Parcels', field: 'parcelCount' },
  ];

  tableFilters = [
    { field: 'sourceLabel', label: 'Source', type: 'select' as const, options: ['Sales Challan', 'Stock Transfer'] },
    { field: 'date', label: 'Date', type: 'dateRange' as const },
    { field: 'challanNo', label: 'Challan #', type: 'text' as const },
  ];

  customActions = [
    {
      label: 'Open Draft Order',
      icon: 'bi bi-box-arrow-up-right me-1',
      route: (row: DeliveryChallanRow) => `/stores/${this.storeId}/orders/view-draft/${row.routeId}`,
      visible: (row: DeliveryChallanRow) => row.sourceType === 'order-draft-challan' && !!row.routeId,
    },
  ];

  constructor(private route: ActivatedRoute, private firestore: Firestore) {}

  async ngOnInit(): Promise<void> {
    const slug = this.resolveStoreSlug(this.route);
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    await this.load();
  }

  private resolveStoreSlug(route: ActivatedRoute): string | null {
    let r: ActivatedRoute | null = route;
    while (r) {
      const s = r.snapshot.paramMap.get('slug');
      if (s) return s;
      r = r.parent;
    }
    return null;
  }

  private toDate(v: any): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v?.toDate === 'function') return v.toDate();
    if (typeof v?.seconds === 'number') return new Date(v.seconds * 1000);
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private formatDate(d: Date | null): string {
    return d ? d.toLocaleDateString('en-IN') : '—';
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const [draftRows, transferRows] = await Promise.all([
        this.loadDraftOrderChallans(),
        this.loadStockTransferDeliveryRows(),
      ]);
      this.rows = [...draftRows, ...transferRows].sort((a, b) => {
        const ta = a.date ? a.date.getTime() : 0;
        const tb = b.date ? b.date.getTime() : 0;
        return tb - ta;
      });
    } catch (e) {
      console.error('delivery-challans load', e);
      this.rows = [];
    } finally {
      this.loading = false;
    }
  }

  private async loadDraftOrderChallans(): Promise<DeliveryChallanRow[]> {
    const out: DeliveryChallanRow[] = [];
    const drafts = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders');
    await Promise.all(
      (drafts || []).map(async (d: any) => {
        const draftId = String(d?.id || '').trim();
        if (!draftId) return;
        try {
          const cref = collection(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}/challans`);
          const csnap = await getDocs(query(cref, orderBy('createdAt', 'desc')));
          csnap.docs.forEach((docSnap: any) => {
            const c: any = docSnap.data() || {};
            const dt = this.toDate(c.createdAt);
            out.push({
              rowTrackId: `draft:${draftId}:${docSnap.id}`,
              sourceType: 'order-draft-challan',
              challanNo: String(c.challanNumber || docSnap.id),
              date: dt,
              dateDisplay: this.formatDate(dt),
              reference: String(c.orderNumber || draftId),
              customerOrTo: String(c.customerName || d?.customerName || `${d?.firstName || ''} ${d?.lastName || ''}`.trim() || '—'),
              qty: Math.max(0, Number(c.totalScannedQty || 0)),
              parcelCount: Math.max(0, Number(c.parcelCount || 0)),
              sourceLabel: 'Sales Challan',
              routeId: draftId,
            });
          });
        } catch {
          // skip broken draft challan subcollection
        }
      })
    );
    return out;
  }

  private async loadStockTransferDeliveryRows(): Promise<DeliveryChallanRow[]> {
    const out: DeliveryChallanRow[] = [];
    const transfers = await fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'stockTransfers');
    for (const t of transfers || []) {
      if (String(t?.source || '') !== 'product-stock-transfer') continue;
      const dt = this.toDate(t.createdAt);
      const qty = Array.isArray(t.items)
        ? t.items.reduce((s: number, it: any) => s + Math.max(0, Number(it?.quantity || 0)), 0)
        : 0;
      out.push({
        rowTrackId: `transfer:${String(t.id || Math.random())}`,
        sourceType: 'stock-transfer',
        challanNo: String(t.deliveryNoteNo || t.id || '—'),
        date: dt,
        dateDisplay: this.formatDate(dt),
        reference: String(t.id || '—'),
        customerOrTo: String(t.toLocationName || t.toLocationId || '—'),
        qty,
        parcelCount: 0,
        sourceLabel: 'Stock Transfer',
        routeId: '',
      });
    }
    return out;
  }
}

