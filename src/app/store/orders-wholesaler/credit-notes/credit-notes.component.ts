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
  remainingAmount: number;
  usedPercent: number;
  usedPercentLabel: string;
  usageCount: number;
  usageSummary: string;
  usageHistory: Array<{
    orderId: string;
    orderNumber?: string;
    amountUsed: number;
    usedAt: Date | null;
    redeemedByName?: string;
  }>;
  lastRedeemedByName: string;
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
  selectedHistoryNote: CreditNoteRow | null = null;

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
    { label: 'Used %', field: 'usedPercentLabel' },
    { label: 'Remaining (₹)', field: 'remainingAmount' },
    { label: 'Used In Orders', field: 'usageSummary' },
    { label: 'Redeemed By', field: 'lastRedeemedByName' },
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
    },
    {
      label: 'View History',
      icon: 'bi bi-clock-history me-1',
      click: (row: CreditNoteRow) => this.openHistory(row)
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
    const totalAmount = Number(note?.amount || 0);
    const redeemedAmount = Number(note?.redeemedAmount || 0);
    const remainingAmount = Math.max(0, Number(note?.remainingAmount ?? (totalAmount - redeemedAmount)));
    const usedPercent = totalAmount > 0
      ? Math.min(100, Math.round(((totalAmount - remainingAmount) / totalAmount) * 10000) / 100)
      : 0;
    const derivedStatus: CreditNoteRow['status'] = remainingAmount <= 0.01 ? 'redeemed' : 'issued';
    const status = (note?.status === 'void' ? 'void' : derivedStatus) as CreditNoteRow['status'];
    const usageHistoryRaw = Array.isArray(note?.usageHistory) ? note.usageHistory : [];
    const usageHistory = usageHistoryRaw.map((u: any) => ({
      orderId: String(u?.orderId || '').trim(),
      orderNumber: String(u?.orderNumber || '').trim(),
      amountUsed: Number(u?.amountUsed || 0),
      usedAt: this.toDate(u?.usedAt),
      redeemedByName: String(u?.redeemedByName || '').trim()
    }));
    const usageSummary = usageHistory.length
      ? usageHistory
          .map((u: any) => `${u?.orderNumber || u?.orderId || '—'}: ₹${Number(u?.amountUsed || 0).toFixed(2)}`)
          .join(' | ')
      : '—';
    const lastUsage = usageHistory.length ? usageHistory[usageHistory.length - 1] : null;
    const lastRedeemedByName = String(lastUsage?.redeemedByName || note?.redeemedByName || '').trim() || '—';

    return {
      id: note?.id || note?.creditNoteId || '-',
      orderId: note?.orderId || '',
      orderNumber: note?.orderNumber || note?.orderId || '—',
      customerName: note?.customerName || '—',
      customerPhone: note?.customerPhone || '',
      customerEmail: note?.customerEmail || '',
      amount: totalAmount,
      status,
      createdAt,
      redeemedAt,
      redeemedAmount,
      remainingAmount,
      usedPercent,
      usedPercentLabel: `${usedPercent.toFixed(2)}%`,
      usageCount: usageHistory.length,
      usageSummary,
      usageHistory,
      lastRedeemedByName,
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
        pendingAmount += note.remainingAmount;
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

  openHistory(row: CreditNoteRow): void {
    this.selectedHistoryNote = row;
  }

  closeHistory(): void {
    this.selectedHistoryNote = null;
  }
}

