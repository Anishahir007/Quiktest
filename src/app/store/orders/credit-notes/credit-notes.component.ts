import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  collectionData,
  orderBy,
  query
} from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { DynamicTableComponent } from '../../dynamic-table/dynamic-table.component';

interface CreditNoteRow {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  amount: number;
  status: 'issued' | 'redeemed' | 'void';
  createdAt: Date | null;
  redeemedAt: Date | null;
  redeemedAmount: number;
  issuedBy: string;
  rowHighlightClass?: string;
}

interface CreditNoteStats {
  totalIssued: number;
  totalValueIssued: number;
  issuedThisWeek: number;
  issuedValueThisWeek: number;
  redeemedCount: number;
  utilizationRate: number;
  pendingCount: number;
  pendingAmount: number;
  pendingNewThisWeek: number;
}

@Component({
  selector: 'app-credit-notes',
  standalone: true,
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './credit-notes.component.html',
  styleUrls: ['./credit-notes.component.css']
})
export class CreditNotesComponent implements OnInit, OnDestroy {
  storeId = '';
  creditNotes: CreditNoteRow[] = [];
  addOrderRoute = '';
  itemsPerPage = 10;

  stats: CreditNoteStats = {
    totalIssued: 0,
    totalValueIssued: 0,
    issuedThisWeek: 0,
    issuedValueThisWeek: 0,
    redeemedCount: 0,
    utilizationRate: 0,
    pendingCount: 0,
    pendingAmount: 0,
    pendingNewThisWeek: 0
  };

  tableColumns = [
    { label: 'Credit Note ID', field: 'id' },
    { label: 'Issued Date', field: 'createdAt' },
    { label: 'Customer', field: 'customerName' },
    { label: 'Order #', field: 'orderNumber' },
    { label: 'Amount (₹)', field: 'amount' },
    { label: 'Status', field: 'status' },
    { label: 'Redeemed On', field: 'redeemedAt' }
  ];

  creditNoteFilters = [
    { field: 'status', label: 'Status', type: 'select' as const, options: ['issued', 'redeemed', 'void'] },
    { field: 'customerName', label: 'Customer', type: 'text' as const },
    { field: 'createdAt', label: 'Issued Date', type: 'dateRange' as const }
  ];

  creditNoteActions = [
    {
      label: 'View Order',
      icon: 'bi bi-receipt me-1',
      route: (row: CreditNoteRow) => `/stores/${this.storeId}/orders/view/${row.orderId}`,
      visible: (row: CreditNoteRow) => !!row.orderId
    },
    {
      label: 'Redeem via POS',
      icon: 'bi bi-upc-scan me-1',
      route: () => `/stores/${this.storeId}/pos`
    }
  ];

  rowRouteBase = '';
  rowIdField = 'orderId';

  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      alert('Invalid store ID');
      return;
    }
    this.storeId = slug;
    this.rowRouteBase = `stores/${this.storeId}/orders/view`;
    this.addOrderRoute = `/stores/${this.storeId}/orders/add`;
    this.loadCreditNotes();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private loadCreditNotes(): void {
    const notesRef = collection(this.firestore, `stores/${this.storeId}/creditNotes`);
    const notesQuery = query(notesRef, orderBy('createdAt', 'desc'));

    this.sub = collectionData(notesQuery, { idField: 'id' }).subscribe({
      next: (notes) => {
        this.creditNotes = notes.map((note: any) => this.normalizeNote(note));
        this.computeStats();
      },
      error: (err) => {
        console.error('Failed to load credit notes', err);
      }
    });
  }

  private normalizeNote(note: any): CreditNoteRow {
    const createdAt = this.toDate(note?.createdAt);
    const redeemedAt = this.toDate(note?.redeemedAt);
    const status = (note?.status || 'issued') as CreditNoteRow['status'];

    return {
      id: note?.id || note?.creditNoteId || '-',
      orderId: note?.orderId || '',
      orderNumber: note?.orderNumber || note?.orderId || '—',
      customerName: note?.customerName || '—',
      customerPhone: note?.customerPhone || '',
      customerEmail: note?.customerEmail || '',
      amount: Number(note?.amount || 0),
      status,
      createdAt,
      redeemedAt,
      redeemedAmount: Number(note?.redeemedAmount || 0),
      issuedBy: note?.issuedBy || '',
      rowHighlightClass: this.getRowHighlight(status)
    };
  }

  private computeStats(): void {
    const weekAgo = this.daysAgo(7);
    let totalValue = 0;
    let issuedThisWeek = 0;
    let issuedValueThisWeek = 0;
    let redeemedCount = 0;
    let pendingCount = 0;
    let pendingAmount = 0;
    let pendingNewThisWeek = 0;

    this.creditNotes.forEach((note) => {
      totalValue += note.amount;

      if (note.createdAt && note.createdAt >= weekAgo) {
        issuedThisWeek += 1;
        issuedValueThisWeek += note.amount;
        if (note.status === 'issued') {
          pendingNewThisWeek += 1;
        }
      }

      if (note.status === 'redeemed') {
        redeemedCount += 1;
      }

      if (note.status === 'issued') {
        pendingCount += 1;
        pendingAmount += note.amount;
      }
    });

    const totalIssued = this.creditNotes.length;
    const utilizationRate = totalIssued ? Math.round((redeemedCount / totalIssued) * 100) : 0;

    this.stats = {
      totalIssued,
      totalValueIssued: totalValue,
      issuedThisWeek,
      issuedValueThisWeek,
      redeemedCount,
      utilizationRate,
      pendingCount,
      pendingAmount,
      pendingNewThisWeek
    };
  }

  private daysAgo(days: number): Date {
    const d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private toDate(value: any): Date | null {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value.toDate === 'function') return value.toDate();
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private getRowHighlight(status: CreditNoteRow['status']): string | undefined {
    switch (status) {
      case 'redeemed':
        return 'row-redeemed';
      case 'void':
        return 'row-void';
      default:
        return undefined;
    }
  }
}

