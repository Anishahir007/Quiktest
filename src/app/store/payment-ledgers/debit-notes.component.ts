import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Firestore, collection, getDocs, orderBy, query } from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { ReturnInvoiceService, DebitNoteData } from '../orders-manufacture/services/return-invoice.service';

type DebitNoteRow = {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  amount: number;
  reason: string;
  status: string;
  notes: string;
  createdAt: any;
  createdAtDisplay: string;
  amountDisplay: string;
};

@Component({
  standalone: true,
  selector: 'app-debit-notes',
  imports: [CommonModule, DynamicTableComponent],
  templateUrl: './debit-notes.component.html',
  styleUrls: ['./debit-notes.component.scss'],
})
export class DebitNotesComponent implements OnInit {
  storeId = '';
  loading = true;
  rowRouteBase = '';
  tableRows: DebitNoteRow[] = [];

  tableColumns = [
    { label: 'Debit Note #', field: 'id' },
    { label: 'Date', field: 'createdAtDisplay' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Order #', field: 'orderNumber' },
    { label: 'Receivable Amount', field: 'amountDisplay' },
    { label: 'Reason', field: 'reason' },
    { label: 'Status', field: 'status' },
  ];

  tableFilters = [
    { field: 'status', label: 'Status', type: 'select' as const, options: ['issued', 'settled', 'void'] },
    { field: 'customerName', label: 'Customer', type: 'text' as const },
    { field: 'createdAt', label: 'Date', type: 'dateRange' as const },
  ];

  customActions = [
    {
      label: 'View Order',
      icon: 'bi bi-receipt me-1',
      route: (row: DebitNoteRow) => `/stores/${this.storeId}/orders/view/${row.orderId}`,
      visible: (row: DebitNoteRow) => !!row.orderId,
    },
    {
      label: 'Download',
      icon: 'bi bi-download me-1',
      click: (row: DebitNoteRow) => void this.downloadDebitNote(row),
    },
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private returnInvoiceService: ReturnInvoiceService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.resolveStoreSlug(this.route);
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.rowRouteBase = `stores/${this.storeId}/orders/view`;
    await this.loadRows();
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
    const parsed = new Date(v);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private formatMoney(n: number): string {
    return `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private async loadRows(): Promise<void> {
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/debitNotes`);
      const q = query(ref, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      this.tableRows = snap.docs.map((d) => {
        const x: any = d.data() || {};
        const created = this.toDate(x.createdAt);
        return {
          id: String(x.id || d.id),
          orderId: String(x.orderId || ''),
          orderNumber: String(x.orderNumber || x.orderId || '—'),
          customerName: String(x.customerName || '—'),
          customerPhone: String(x.customerPhone || ''),
          customerEmail: String(x.customerEmail || ''),
          amount: Number(x.amount || 0),
          reason: String(x.reason || 'Pending amount against invoice'),
          status: String(x.status || 'issued'),
          notes: String(x.notes || ''),
          createdAt: x.createdAt || null,
          createdAtDisplay: created ? created.toLocaleDateString('en-IN') : '—',
          amountDisplay: this.formatMoney(Number(x.amount || 0)),
        };
      });
    } catch (e) {
      console.error('load debit notes failed', e);
      this.tableRows = [];
    } finally {
      this.loading = false;
    }
  }

  async downloadDebitNote(row: DebitNoteRow): Promise<void> {
    const source: any = row || {};
    const data: DebitNoteData = {
      debitNoteId: String(source.id || ''),
      orderId: String(source.orderId || ''),
      orderNumber: String(source.orderNumber || source.orderId || ''),
      date: this.toDate(source.createdAt) || new Date(),
      customer: {
        name: String(source.customerName || 'Customer'),
        phone: String(source.customerPhone || ''),
        email: String(source.customerEmail || ''),
      },
      amount: Number(source.amount || 0),
      reason: String(source.reason || 'Pending amount against invoice'),
      notes: String(source.notes || ''),
      storeName: 'Store',
    };
    await this.returnInvoiceService.downloadDebitNote(data);
  }
}

