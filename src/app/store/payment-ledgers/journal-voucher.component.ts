import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  Timestamp,
  addDoc,
  collection,
  getDocs,
  orderBy,
  query
} from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { LEDGER_PAGE_SIZE } from './ledger-firestore-once.util';
import { isDateInYmdRange } from './ledger-filters.util';

type VoucherLine = {
  accountName: string;
  debit: number;
  credit: number;
};

type VoucherRow = {
  id: string;
  voucherNo: string;
  voucherType: string;
  voucherDateYmd: string;
  referenceNo: string;
  narration: string;
  debitTotal: number;
  creditTotal: number;
  dateDisplay: string;
  debitTotalDisplay: string;
  creditTotalDisplay: string;
};

@Component({
  standalone: true,
  selector: 'app-journal-voucher',
  imports: [CommonModule, FormsModule, DynamicTableComponent],
  templateUrl: './journal-voucher.component.html',
  styleUrls: ['./journal-voucher.component.scss']
})
export class JournalVoucherComponent implements OnInit {
  storeId = '';
  loading = true;
  saving = false;

  readonly voucherTypes: string[] = [
    'Journal',
    'Bank Payment',
    'Bank Receipt',
    'Cash Payment',
    'Cash Receipt',
    'Contra',
    'Credit Note',
    'Debit Note'
  ];

  form = {
    voucherType: 'Journal',
    voucherDateYmd: this.todayYmd(),
    referenceNo: '',
    narration: '',
    lines: [
      this.newLine(),
      this.newLine()
    ] as VoucherLine[]
  };

  rows: VoucherRow[] = [];
  filteredRows: VoucherRow[] = [];
  readonly ledgerPageSize = LEDGER_PAGE_SIZE;

  tableColumns = [
    { label: 'Voucher No.', field: 'voucherNo' },
    { label: 'Date', field: 'dateDisplay' },
    { label: 'Type', field: 'voucherType' },
    { label: 'Reference', field: 'referenceNo' },
    { label: 'Debit', field: 'debitTotalDisplay' },
    { label: 'Credit', field: 'creditTotalDisplay' },
    { label: 'Narration', field: 'narration' }
  ];

  tableFilters = [
    { field: 'voucherDate', label: 'Voucher date', type: 'dateRange' as const },
    { field: 'voucherType', label: 'Voucher type', type: 'select' as const, options: this.voucherTypes }
  ];

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore
  ) {}

  ngOnInit(): void {
    const slug = this.resolveStoreSlug(this.route);
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    void this.loadVouchers();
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

  get totalDebit(): number {
    return this.money(this.form.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0));
  }

  get totalCredit(): number {
    return this.money(this.form.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0));
  }

  get isBalanced(): boolean {
    return Math.abs(this.totalDebit - this.totalCredit) <= 0.009;
  }

  get differenceAmount(): number {
    return this.money(Math.abs(this.totalDebit - this.totalCredit));
  }

  addLine(): void {
    this.form.lines.push(this.newLine());
  }

  removeLine(index: number): void {
    if (this.form.lines.length <= 2) return;
    this.form.lines.splice(index, 1);
  }

  onDebitChange(index: number): void {
    const line = this.form.lines[index];
    line.debit = this.money(Number(line.debit || 0));
    if (line.debit > 0) {
      line.credit = 0;
    }
  }

  onCreditChange(index: number): void {
    const line = this.form.lines[index];
    line.credit = this.money(Number(line.credit || 0));
    if (line.credit > 0) {
      line.debit = 0;
    }
  }

  async saveVoucher(): Promise<void> {
    if (this.saving || !this.storeId) return;
    if (!this.form.voucherDateYmd) {
      alert('Please select voucher date.');
      return;
    }

    const validLines = this.form.lines
      .map((line) => ({
        accountName: String(line.accountName || '').trim(),
        debit: this.money(line.debit),
        credit: this.money(line.credit)
      }))
      .filter((line) => !!line.accountName && (line.debit > 0 || line.credit > 0));

    if (validLines.length < 2) {
      alert('Please add at least 2 valid account lines.');
      return;
    }
    if (!this.isBalanced) {
      alert('Debit and credit must be equal before saving.');
      return;
    }

    this.saving = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/journalVouchers`);
      const now = Timestamp.now();
      const serial = Date.now();
      const voucherNo = `JV-${String(serial).slice(-8)}`;
      await addDoc(ref, {
        voucherNo,
        voucherType: this.form.voucherType,
        voucherDateYmd: this.form.voucherDateYmd,
        referenceNo: String(this.form.referenceNo || '').trim(),
        narration: String(this.form.narration || '').trim(),
        lines: validLines,
        debitTotal: this.totalDebit,
        creditTotal: this.totalCredit,
        createdAt: now,
        updatedAt: now
      });

      this.resetForm();
      await this.loadVouchers();
      alert('Journal voucher saved successfully.');
    } catch (e) {
      console.error('save journal voucher failed', e);
      alert('Failed to save journal voucher.');
    } finally {
      this.saving = false;
    }
  }

  async loadVouchers(): Promise<void> {
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/journalVouchers`);
      const snap = await getDocs(query(ref, orderBy('createdAt', 'desc')));
      this.rows = snap.docs.map((d) => {
        const x: any = d.data() || {};
        const voucherDateYmd = String(x.voucherDateYmd || '').trim();
        return {
          id: d.id,
          voucherNo: String(x.voucherNo || d.id),
          voucherType: String(x.voucherType || 'Journal'),
          voucherDateYmd,
          referenceNo: String(x.referenceNo || ''),
          narration: String(x.narration || ''),
          debitTotal: this.money(x.debitTotal),
          creditTotal: this.money(x.creditTotal),
          dateDisplay: this.formatYmd(voucherDateYmd),
          debitTotalDisplay: this.formatMoney(x.debitTotal),
          creditTotalDisplay: this.formatMoney(x.creditTotal)
        };
      });
      this.applyFilterFromTable();
    } catch (e) {
      console.error('load journal vouchers failed', e);
      this.rows = [];
      this.filteredRows = [];
    } finally {
      this.loading = false;
    }
  }

  onTableFilterChange(queryObj: { searchText?: string; columnFilters?: Record<string, any>; fromDate?: string; toDate?: string } | null): void {
    this.applyFilterFromTable(queryObj || undefined);
  }

  private applyFilterFromTable(queryObj?: {
    searchText?: string;
    columnFilters?: Record<string, any>;
    fromDate?: string;
    toDate?: string;
  }): void {
    const searchText = String(queryObj?.searchText || '').trim().toLowerCase();
    const typeFilter = String(queryObj?.columnFilters?.['voucherType'] || '').trim().toLowerCase();
    const fromDate = String(queryObj?.fromDate || '').trim();
    const toDate = String(queryObj?.toDate || '').trim();

    this.filteredRows = this.rows.filter((row) => {
      if (typeFilter && String(row.voucherType || '').toLowerCase() !== typeFilter) return false;
      if (!isDateInYmdRange(this.ymdToDate(row.voucherDateYmd), fromDate, toDate)) return false;
      if (!searchText) return true;
      const blob = `${row.voucherNo} ${row.voucherType} ${row.referenceNo} ${row.narration}`.toLowerCase();
      return blob.includes(searchText);
    });
  }

  formatMoney(value: any): string {
    const n = this.money(value);
    return `Rs ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private newLine(): VoucherLine {
    return { accountName: '', debit: 0, credit: 0 };
  }

  private todayYmd(): string {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private formatYmd(ymd: string): string {
    if (!ymd) return '—';
    const d = this.ymdToDate(ymd);
    if (!d) return ymd;
    return d.toLocaleDateString('en-IN');
  }

  private ymdToDate(ymd: string): Date | null {
    const s = String(ymd || '').trim();
    if (!s) return null;
    const d = new Date(`${s}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }

  private resetForm(): void {
    this.form = {
      voucherType: 'Journal',
      voucherDateYmd: this.todayYmd(),
      referenceNo: '',
      narration: '',
      lines: [this.newLine(), this.newLine()]
    };
  }

  private money(value: any): number {
    return Math.round(Number(value || 0) * 100) / 100;
  }
}
