import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { DynamicTableComponent } from '../dynamic-table/dynamic-table.component';
import { fetchStoreSubcollectionOnce } from './ledger-firestore-once.util';
import {
  draftHasLedgerAmounts,
  isAbandonedOrder,
  isConvertedDraftForLedger,
  isDraftLikeOrder,
  isPoSalesDraftForLedger,
  isPurchaseCancelled,
  money,
  orderBalanceAmount,
  purchaseBalancePending
} from './ledger-helpers';
import { paymentAmountBucket } from './ledger-payment-modes.util';

interface BalanceSheetLine {
  label: string;
  amount: number;
}

@Component({
  standalone: true,
  selector: 'app-balance-sheet',
  imports: [CommonModule, DynamicTableComponent],
  templateUrl: './balance-sheet.component.html',
  styleUrls: ['./balance-sheet.component.scss']
})
export class BalanceSheetComponent implements OnInit {
  storeId = '';
  loading = true;
  asOfDateLabel = '';

  cashInHand = 0;
 bankBalance = 0;
  accountsReceivable = 0;
  totalCurrentAssets = 0;
  totalAssets = 0;

  accountsPayable = 0;
  customerAdvances = 0;
  totalCurrentLiabilities = 0;
  totalLiabilities = 0;

  ownersEquity = 0;
  liabilitiesAndEquity = 0;
  difference = 0;

  assetLines: BalanceSheetLine[] = [];
  liabilityLines: BalanceSheetLine[] = [];
  statementRows: Array<{
    id: string;
    particulars: string;
    assetsDisplay: string;
    liabilitiesDisplay: string;
    rowHighlightClass?: string;
  }> = [];

  readonly tableColumns = [
    { label: 'Particulars', field: 'particulars' },
    { label: 'Assets', field: 'assetsDisplay' },
    { label: 'Liabilities & Equity', field: 'liabilitiesDisplay' }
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
    this.asOfDateLabel = new Date().toLocaleDateString('en-IN');
    void this.load();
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

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const [orders, drafts, purchases, bankMasters, vouchers] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'bankMasters'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'journalVouchers'),
      ]);

      const receivable = this.computeReceivable(orders || [], drafts || []);
      const payable = this.computePayable(purchases || []);
      const bankOpening = this.computeBankOpening(bankMasters || []);
      const flow = this.computeCashBankFlow(orders || [], drafts || [], purchases || [], vouchers || []);

      this.accountsReceivable = receivable.due;
      this.customerAdvances = receivable.advance;
      this.accountsPayable = payable;

      this.cashInHand = money(flow.cash);
      this.bankBalance = money(bankOpening + flow.bank);

      this.assetLines = [
        { label: 'Cash in hand', amount: this.cashInHand },
        { label: 'Bank balances', amount: this.bankBalance },
        { label: 'Accounts receivable', amount: this.accountsReceivable }
      ];
      this.totalCurrentAssets = money(this.assetLines.reduce((s, x) => s + x.amount, 0));
      this.totalAssets = this.totalCurrentAssets;

      this.liabilityLines = [
        { label: 'Accounts payable', amount: this.accountsPayable },
        { label: 'Customer advances', amount: this.customerAdvances }
      ];
      this.totalCurrentLiabilities = money(this.liabilityLines.reduce((s, x) => s + x.amount, 0));
      this.totalLiabilities = this.totalCurrentLiabilities;

      this.ownersEquity = money(this.totalAssets - this.totalLiabilities);
      this.liabilitiesAndEquity = money(this.totalLiabilities + this.ownersEquity);
      this.difference = money(this.totalAssets - this.liabilitiesAndEquity);
      this.statementRows = this.buildStatementRows();
    } catch (e) {
      console.error('balance-sheet load', e);
      this.resetComputedValues();
    } finally {
      this.loading = false;
    }
  }

  private resetComputedValues(): void {
    this.cashInHand = 0;
    this.bankBalance = 0;
    this.accountsReceivable = 0;
    this.totalCurrentAssets = 0;
    this.totalAssets = 0;
    this.accountsPayable = 0;
    this.customerAdvances = 0;
    this.totalCurrentLiabilities = 0;
    this.totalLiabilities = 0;
    this.ownersEquity = 0;
    this.liabilitiesAndEquity = 0;
    this.difference = 0;
    this.assetLines = [];
    this.liabilityLines = [];
    this.statementRows = [];
  }

  private buildStatementRows(): Array<{
    id: string;
    particulars: string;
    assetsDisplay: string;
    liabilitiesDisplay: string;
    rowHighlightClass?: string;
  }> {
    const rows: Array<{
      id: string;
      particulars: string;
      assetsDisplay: string;
      liabilitiesDisplay: string;
      rowHighlightClass?: string;
    }> = [];

    rows.push({
      id: 'hdr-current-assets',
      particulars: 'Current assets',
      assetsDisplay: '',
      liabilitiesDisplay: '',
      rowHighlightClass: 'bs-row-header'
    });
    for (const line of this.assetLines) {
      rows.push({
        id: `asset-${line.label}`,
        particulars: line.label,
        assetsDisplay: this.formatMoney(line.amount),
        liabilitiesDisplay: ''
      });
    }
    rows.push({
      id: 'asset-total',
      particulars: 'Total current assets',
      assetsDisplay: this.formatMoney(this.totalCurrentAssets),
      liabilitiesDisplay: '',
      rowHighlightClass: 'bs-row-total'
    });

    rows.push({
      id: 'hdr-current-liabilities',
      particulars: 'Current liabilities',
      assetsDisplay: '',
      liabilitiesDisplay: '',
      rowHighlightClass: 'bs-row-header'
    });
    for (const line of this.liabilityLines) {
      rows.push({
        id: `liability-${line.label}`,
        particulars: line.label,
        assetsDisplay: '',
        liabilitiesDisplay: this.formatMoney(line.amount)
      });
    }
    rows.push({
      id: 'liability-total',
      particulars: 'Total current liabilities',
      assetsDisplay: '',
      liabilitiesDisplay: this.formatMoney(this.totalCurrentLiabilities),
      rowHighlightClass: 'bs-row-total'
    });
    rows.push({
      id: 'equity',
      particulars: "Owner's equity (derived)",
      assetsDisplay: '',
      liabilitiesDisplay: this.formatMoney(this.ownersEquity)
    });

    rows.push({
      id: 'grand-total',
      particulars: 'Total',
      assetsDisplay: this.formatMoney(this.totalAssets),
      liabilitiesDisplay: this.formatMoney(this.liabilitiesAndEquity),
      rowHighlightClass: 'bs-row-grand-total'
    });

    return rows;
  }

  private computeReceivable(orders: any[], drafts: any[]): { due: number; advance: number } {
    let due = 0;
    let advance = 0;
    const consider = (raw: any) => {
      const bal = orderBalanceAmount(raw);
      if (bal > 0.01) due += bal;
      else if (bal < -0.01) advance += Math.abs(bal);
    };
    for (const order of orders || []) {
      if (isAbandonedOrder(order) || isDraftLikeOrder(order)) continue;
      consider(order);
    }
    for (const draft of drafts || []) {
      if (isAbandonedOrder(draft)) continue;
      if (!isPoSalesDraftForLedger(draft) || !draftHasLedgerAmounts(draft)) continue;
      if (isConvertedDraftForLedger(draft)) continue;
      consider(draft);
    }
    return { due: money(due), advance: money(advance) };
  }

  private computePayable(purchases: any[]): number {
    let payable = 0;
    for (const p of purchases || []) {
      if (isPurchaseCancelled(p)) continue;
      payable += purchaseBalancePending(p);
    }
    return money(payable);
  }

  private computeBankOpening(bankMasters: any[]): number {
    return money((bankMasters || []).reduce((s, b) => s + Number(b?.openingBalance || 0), 0));
  }

  private computeCashBankFlow(orders: any[], drafts: any[], purchases: any[], vouchers: any[]): { cash: number; bank: number } {
    let cash = 0;
    let bank = 0;

    const applyInboundPayments = (list: any[]) => {
      for (const doc of list || []) {
        const payments = Array.isArray(doc?.payments) ? doc.payments : [];
        for (const p of payments) {
          const amount = Number(p?.amount || 0);
          if (!amount) continue;
          const bucket = paymentAmountBucket(p?.mode);
          if (bucket === 'cash') cash += amount;
          else if (bucket === 'online') bank += amount;
        }
      }
    };

    const applyOutboundPayments = (list: any[]) => {
      for (const doc of list || []) {
        const payments = Array.isArray(doc?.payments) ? doc.payments : [];
        for (const p of payments) {
          const amount = Number(p?.amount || 0);
          if (!amount) continue;
          const bucket = paymentAmountBucket(p?.mode);
          if (bucket === 'cash') cash -= amount;
          else if (bucket === 'online') bank -= amount;
        }
      }
    };

    applyInboundPayments(orders || []);
    applyInboundPayments((drafts || []).filter((d) => !isConvertedDraftForLedger(d)));
    applyOutboundPayments(purchases || []);

    for (const v of vouchers || []) {
      const lines = Array.isArray(v?.lines) ? v.lines : [];
      for (const line of lines) {
        const accountName = String(line?.accountName || '').toLowerCase();
        const debit = Number(line?.debit || 0);
        const credit = Number(line?.credit || 0);
        const delta = debit - credit;
        if (accountName.includes('cash')) cash += delta;
        if (accountName.includes('bank')) bank += delta;
      }
    }

    return { cash: money(cash), bank: money(bank) };
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  downloadBalanceSheet(): void {
    const popup = window.open('', '_blank', 'width=980,height=820');
    if (!popup) return;
    const rowsHtml = this.statementRows
      .map((row) => {
        const cls = row.rowHighlightClass || '';
        return `<tr class="${cls}">
          <td>${this.escapeHtml(row.particulars)}</td>
          <td class="num">${this.escapeHtml(row.assetsDisplay)}</td>
          <td class="num">${this.escapeHtml(row.liabilitiesDisplay)}</td>
        </tr>`;
      })
      .join('');

    popup.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Balance Sheet</title>
    <style>
      @page { size: A4 portrait; margin: 14mm; }
      body { font-family: Arial, sans-serif; margin: 0; color: #111827; font-size: 12px; }
      .head { margin-bottom: 10px; }
      .title { text-align: center; font-size: 18px; font-weight: 700; margin: 0; }
      .sub { text-align: center; margin: 3px 0 0 0; font-size: 12px; color: #4b5563; }
      .meta { display:flex; justify-content:space-between; margin-top: 8px; font-size: 12px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th, td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
      th { background: #f8fafc; text-transform: uppercase; letter-spacing: 0.03em; font-size: 11px; }
      td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      tr.bs-row-header td { background: #f8fafc; font-weight: 700; }
      tr.bs-row-total td { font-weight: 700; }
      tr.bs-row-grand-total td { font-weight: 700; border-top: 2px solid #334155; }
      .foot { margin-top: 10px; font-size: 11px; color: #6b7280; }
    </style>
  </head>
  <body>
    <div class="head">
      <p class="title">Balance Sheet</p>
      <p class="sub">As on ${this.escapeHtml(this.asOfDateLabel)}</p>
      <div class="meta">
        <span>Store: ${this.escapeHtml(this.storeId)}</span>
        <span>Generated: ${this.escapeHtml(new Date().toLocaleString('en-IN'))}</span>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width: 56%;">Particulars</th>
          <th style="width: 22%;">Assets</th>
          <th style="width: 22%;">Liabilities & Equity</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="foot">Difference: ${this.escapeHtml(this.formatMoney(this.difference))}</div>
    <script>
      window.onload = function () {
        window.print();
      };
    </script>
  </body>
</html>`);
    popup.document.close();
  }

  private escapeHtml(value: string): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
