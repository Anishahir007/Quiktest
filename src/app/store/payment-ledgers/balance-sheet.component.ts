import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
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
  imports: [CommonModule],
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
}
