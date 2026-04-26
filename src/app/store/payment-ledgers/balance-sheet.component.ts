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

interface BalanceSheetSection {
  id: string;
  title: string;
  lines: BalanceSheetLine[];
  total: number;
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

  // Asset heads
  fixedAssets = 0;
  investments = 0;
  inventoryClosingStock = 0;
  sundryDebtors = 0;
  cashInHand = 0;
  bankBalance = 0;
  loansAndAdvances = 0;
  inputGstItc = 0;
  tdsReceivable = 0;
  tcsReceivable = 0;
  totalCurrentAssets = 0;
  totalAssets = 0;

  // Liability heads
  ownerCapital = 0;
  drawings = 0;
  currentYearProfitLoss = 0;
  reservesAndSurplus = 0;
  securedLoans = 0;
  unsecuredLoans = 0;
  accountsPayable = 0;
  outputGstPayable = 0;
  tdsPayable = 0;
  tcsPayable = 0;
  salaryPayable = 0;
  rentPayable = 0;
  otherLiabilities = 0;
  totalCurrentLiabilities = 0;
  totalLiabilities = 0;

  liabilitiesAndEquity = 0;
  difference = 0;

  assetSections: BalanceSheetSection[] = [];
  liabilitySections: BalanceSheetSection[] = [];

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
      const [
        orders,
        drafts,
        purchases,
        bankMasters,
        vouchers,
        products,
        productsWholesaler,
        productsManufacture,
        agents,
        salesPayouts,
        commissionApprovals
      ] = await Promise.all([
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'orders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'draftOrders'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'purchases'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'bankMasters'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'journalVouchers'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'products'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'products-wholesaler'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'products-manufacture'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'agents'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'salesPersonCommissionPayments'),
        fetchStoreSubcollectionOnce(this.firestore, this.storeId, 'commissionPaymentApprovals'),
      ]);

      const receivable = this.computeReceivable(orders || [], drafts || []);
      const payable = this.computePayableAndAdvances(purchases || []);
      const bankOpening = this.computeBankOpening(bankMasters || []);
      const flow = this.computeCashBankFlow(orders || [], drafts || [], purchases || [], vouchers || []);
      const inventory = this.computeInventoryClosingStock([
        ...(products || []),
        ...(productsWholesaler || []),
        ...(productsManufacture || [])
      ]);
      const gst = this.computeGstBuckets(orders || [], purchases || []);
      const tds = this.computeTdsBuckets(purchases || [], agents || [], salesPayouts || [], commissionApprovals || []);
      const tcs = this.computeTcsBuckets(orders || []);
      const jv = this.computeJournalLedgerBuckets(vouchers || []);

      // Assets
      this.fixedAssets = money(jv.fixedAssets);
      this.investments = money(jv.investments);
      this.inventoryClosingStock = money(inventory);
      this.sundryDebtors = money(receivable.due);
      this.cashInHand = money(flow.cash);
      this.bankBalance = money(bankOpening + flow.bank);
      this.loansAndAdvances = money(payable.advancesToVendors + jv.securityDeposits);
      this.inputGstItc = money(gst.inputGstItc);
      this.tdsReceivable = money(tds.tdsReceivable + jv.tdsReceivable);
      this.tcsReceivable = money(tcs.tcsReceivable + jv.tcsReceivable);
      this.totalCurrentAssets = money(
        this.inventoryClosingStock +
          this.sundryDebtors +
          this.cashInHand +
          this.bankBalance +
          this.loansAndAdvances +
          this.inputGstItc +
          this.tdsReceivable +
          this.tcsReceivable
      );
      this.totalAssets = money(this.fixedAssets + this.investments + this.totalCurrentAssets);

      // Liabilities (without balancing P/L first)
      this.ownerCapital = money(jv.ownerCapital);
      this.drawings = money(jv.drawings);
      this.reservesAndSurplus = money(jv.reservesAndSurplus);
      this.securedLoans = money(jv.securedLoans);
      this.unsecuredLoans = money(jv.unsecuredLoans);
      this.accountsPayable = money(payable.accountsPayable);
      this.outputGstPayable = money(gst.outputGstPayable + jv.outputGstPayable);
      this.tdsPayable = money(tds.tdsPayable + jv.tdsPayable);
      this.tcsPayable = money(tcs.tcsPayable + jv.tcsPayable);
      this.salaryPayable = money(jv.salaryPayable);
      this.rentPayable = money(jv.rentPayable);
      this.otherLiabilities = money(jv.otherCurrentLiabilities);
      this.totalCurrentLiabilities = money(
        this.accountsPayable +
          this.outputGstPayable +
          this.tdsPayable +
          this.tcsPayable +
          this.salaryPayable +
          this.rentPayable +
          this.otherLiabilities
      );
      const liabilitiesBeforeProfit = money(
        this.ownerCapital -
          this.drawings +
          this.reservesAndSurplus +
          this.securedLoans +
          this.unsecuredLoans +
          this.totalCurrentLiabilities
      );

      // Balancing link from P&L bucket (derived until dedicated P&L ledger posting exists).
      this.currentYearProfitLoss = money(this.totalAssets - liabilitiesBeforeProfit);
      this.totalLiabilities = money(liabilitiesBeforeProfit + this.currentYearProfitLoss);
      this.liabilitiesAndEquity = this.totalLiabilities;
      this.difference = money(this.totalAssets - this.liabilitiesAndEquity);
      this.rebuildSections();
    } catch (e) {
      console.error('balance-sheet load', e);
      this.resetComputedValues();
    } finally {
      this.loading = false;
    }
  }

  private resetComputedValues(): void {
    this.fixedAssets = 0;
    this.investments = 0;
    this.inventoryClosingStock = 0;
    this.sundryDebtors = 0;
    this.cashInHand = 0;
    this.bankBalance = 0;
    this.loansAndAdvances = 0;
    this.inputGstItc = 0;
    this.tdsReceivable = 0;
    this.tcsReceivable = 0;
    this.totalCurrentAssets = 0;
    this.totalAssets = 0;
    this.ownerCapital = 0;
    this.drawings = 0;
    this.currentYearProfitLoss = 0;
    this.reservesAndSurplus = 0;
    this.securedLoans = 0;
    this.unsecuredLoans = 0;
    this.accountsPayable = 0;
    this.outputGstPayable = 0;
    this.tdsPayable = 0;
    this.tcsPayable = 0;
    this.salaryPayable = 0;
    this.rentPayable = 0;
    this.otherLiabilities = 0;
    this.totalCurrentLiabilities = 0;
    this.totalLiabilities = 0;
    this.liabilitiesAndEquity = 0;
    this.difference = 0;
    this.assetSections = [];
    this.liabilitySections = [];
  }

  private rebuildSections(): void {
    this.assetSections = [
      this.makeSection('fixed-assets', 'Fixed assets', [
        { label: 'Tangible & intangible assets', amount: this.fixedAssets }
      ]),
      this.makeSection('investments', 'Investments', [
        { label: 'Investments', amount: this.investments }
      ]),
      this.makeSection('current-assets', 'Current assets', [
        { label: 'Inventory (closing stock)', amount: this.inventoryClosingStock },
        { label: 'Sundry debtors', amount: this.sundryDebtors },
        { label: 'Cash in hand', amount: this.cashInHand },
        { label: 'Bank balances', amount: this.bankBalance },
        { label: 'Loans & advances', amount: this.loansAndAdvances },
        { label: 'Input GST (ITC)', amount: this.inputGstItc },
        { label: 'TDS receivable', amount: this.tdsReceivable },
        { label: 'TCS receivable', amount: this.tcsReceivable }
      ])
    ];

    this.liabilitySections = [
      this.makeSection('capital', 'Capital account', [
        { label: 'Owner capital', amount: this.ownerCapital },
        { label: 'Drawings', amount: -this.drawings },
        { label: 'Current year profit/loss', amount: this.currentYearProfitLoss }
      ]),
      this.makeSection('reserves', 'Reserves & surplus', [
        { label: 'Reserves & surplus', amount: this.reservesAndSurplus }
      ]),
      this.makeSection('secured-loans', 'Secured loans', [
        { label: 'Secured loans', amount: this.securedLoans }
      ]),
      this.makeSection('unsecured-loans', 'Unsecured loans', [
        { label: 'Unsecured loans', amount: this.unsecuredLoans }
      ]),
      this.makeSection('current-liabilities', 'Current liabilities', [
        { label: 'Sundry creditors', amount: this.accountsPayable },
        { label: 'Output GST payable', amount: this.outputGstPayable },
        { label: 'TDS payable', amount: this.tdsPayable },
        { label: 'TCS payable', amount: this.tcsPayable },
        { label: 'Salary payable', amount: this.salaryPayable },
        { label: 'Rent payable', amount: this.rentPayable },
        { label: 'Other liabilities', amount: this.otherLiabilities }
      ])
    ];
  }

  private makeSection(id: string, title: string, lines: BalanceSheetLine[]): BalanceSheetSection {
    return {
      id,
      title,
      lines,
      total: money(lines.reduce((s, x) => s + x.amount, 0))
    };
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

  private computePayableAndAdvances(purchases: any[]): { accountsPayable: number; advancesToVendors: number } {
    let payable = 0;
    let advance = 0;
    for (const p of purchases || []) {
      if (isPurchaseCancelled(p)) continue;
      const pending = purchaseBalancePending(p);
      payable += pending;
      const total = Number(p?.total || p?.subtotal || 0);
      const paid = Number(p?.paidAmount || 0);
      const over = money(Math.max(0, paid - total));
      if (over > 0) advance += over;
    }
    return { accountsPayable: money(payable), advancesToVendors: money(advance) };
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

  private computeGstBuckets(orders: any[], purchases: any[]): { inputGstItc: number; outputGstPayable: number } {
    let input = 0;
    let output = 0;
    for (const p of purchases || []) {
      if (isPurchaseCancelled(p)) continue;
      input += Number(p?.tax?.total || 0);
    }
    for (const o of orders || []) {
      if (isAbandonedOrder(o) || isDraftLikeOrder(o)) continue;
      output += Number(o?.tax?.total || 0);
    }
    return { inputGstItc: money(input), outputGstPayable: money(output) };
  }

  private computeTdsBuckets(
    purchases: any[],
    agents: any[],
    salesPayouts: any[],
    commissionApprovals: any[]
  ): { tdsPayable: number; tdsReceivable: number } {
    let payable = 0;
    for (const p of purchases || []) {
      const payments = Array.isArray(p?.payments) ? p.payments : [];
      for (const pay of payments) {
        payable += Number(pay?.tdsAmount ?? pay?.withholdingTax?.taxAmount ?? 0);
      }
    }
    for (const a of agents || []) {
      const payments = Array.isArray(a?.commissionPayments) ? a.commissionPayments : [];
      for (const pay of payments) {
        payable += Number(pay?.tdsAmount ?? pay?.withholdingTax?.taxAmount ?? 0);
      }
    }
    for (const s of salesPayouts || []) {
      payable += Number(s?.tdsAmount ?? s?.withholdingTax?.taxAmount ?? 0);
    }
    for (const ap of commissionApprovals || []) {
      if (String(ap?.type || '') !== 'sales-person-commission') continue;
      if (String(ap?.status || '').toLowerCase() !== 'pending') continue;
      payable += Number(ap?.tdsAmount ?? ap?.withholdingTax?.taxAmount ?? 0);
    }
    return { tdsPayable: money(payable), tdsReceivable: 0 };
  }

  private computeTcsBuckets(orders: any[]): { tcsPayable: number; tcsReceivable: number } {
    let receivable = 0;
    let payable = 0;
    for (const o of orders || []) {
      const rec = o?.tcsRecord;
      if (!rec || typeof rec !== 'object') continue;
      const amt = Number(rec?.amount || 0);
      if (amt <= 0) continue;
      if (rec?.buyerTcsDeducted === true) receivable += amt;
      else payable += amt;
    }
    return { tcsPayable: money(payable), tcsReceivable: money(receivable) };
  }

  private computeInventoryClosingStock(products: any[]): number {
    let total = 0;
    const seen = new Set<string>();
    for (const p of products || []) {
      const id = String(p?.id || p?.sku || '');
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      const qtyCandidates = [
        Number(p?.stock ?? NaN),
        Number(p?.quantity ?? NaN),
        Number(p?.inStock ?? NaN),
        Number(p?.totalStock ?? NaN),
        Number(p?.openingStock ?? NaN)
      ].filter((x) => Number.isFinite(x) && x > 0);
      const qty = qtyCandidates.length ? qtyCandidates[0] : 0;
      const unitCostCandidates = [
        Number(p?.purchasePrice ?? NaN),
        Number(p?.costPrice ?? NaN),
        Number(p?.avgCost ?? NaN),
        Number(p?.unitCost ?? NaN)
      ].filter((x) => Number.isFinite(x) && x > 0);
      const unitCost = unitCostCandidates.length ? unitCostCandidates[0] : 0;
      total += qty * unitCost;
    }
    return money(total);
  }

  private computeJournalLedgerBuckets(vouchers: any[]): {
    fixedAssets: number;
    investments: number;
    ownerCapital: number;
    drawings: number;
    reservesAndSurplus: number;
    securedLoans: number;
    unsecuredLoans: number;
    outputGstPayable: number;
    tdsPayable: number;
    tcsPayable: number;
    salaryPayable: number;
    rentPayable: number;
    securityDeposits: number;
    tdsReceivable: number;
    tcsReceivable: number;
    otherCurrentLiabilities: number;
  } {
    const acc = new Map<string, number>();
    for (const v of vouchers || []) {
      const lines = Array.isArray(v?.lines) ? v.lines : [];
      for (const line of lines) {
        const name = String(line?.accountName || '').trim();
        if (!name) continue;
        const debit = Number(line?.debit || 0);
        const credit = Number(line?.credit || 0);
        const curr = acc.get(name) || 0;
        acc.set(name, curr + (credit - debit));
      }
    }
    const out = {
      fixedAssets: 0,
      investments: 0,
      ownerCapital: 0,
      drawings: 0,
      reservesAndSurplus: 0,
      securedLoans: 0,
      unsecuredLoans: 0,
      outputGstPayable: 0,
      tdsPayable: 0,
      tcsPayable: 0,
      salaryPayable: 0,
      rentPayable: 0,
      securityDeposits: 0,
      tdsReceivable: 0,
      tcsReceivable: 0,
      otherCurrentLiabilities: 0
    };
    for (const [name, balance] of acc) {
      const n = name.toLowerCase();
      if (n.includes('machinery') || n.includes('equipment') || n.includes('furniture') || n.includes('software') || n.includes('fixed asset')) {
        out.fixedAssets += Math.max(0, -balance);
        continue;
      }
      if (n.includes('investment')) {
        out.investments += Math.max(0, -balance);
        continue;
      }
      if (n.includes('capital')) {
        out.ownerCapital += Math.max(0, balance);
        continue;
      }
      if (n.includes('drawing')) {
        out.drawings += Math.max(0, -balance);
        continue;
      }
      if (n.includes('reserve') || n.includes('retained') || n.includes('surplus')) {
        out.reservesAndSurplus += Math.max(0, balance);
        continue;
      }
      if (n.includes('secured loan') || n.includes('term loan') || n.includes('vehicle loan') || n.includes('machinery loan')) {
        out.securedLoans += Math.max(0, balance);
        continue;
      }
      if (n.includes('unsecured') || n.includes('director loan') || n.includes('related party loan')) {
        out.unsecuredLoans += Math.max(0, balance);
        continue;
      }
      if (n.includes('output gst') || n.includes('gst payable')) {
        out.outputGstPayable += Math.max(0, balance);
        continue;
      }
      if (n.includes('tds payable')) {
        out.tdsPayable += Math.max(0, balance);
        continue;
      }
      if (n.includes('tcs payable')) {
        out.tcsPayable += Math.max(0, balance);
        continue;
      }
      if (n.includes('tds receivable')) {
        out.tdsReceivable += Math.max(0, -balance);
        continue;
      }
      if (n.includes('tcs receivable')) {
        out.tcsReceivable += Math.max(0, -balance);
        continue;
      }
      if (n.includes('salary payable')) {
        out.salaryPayable += Math.max(0, balance);
        continue;
      }
      if (n.includes('rent payable')) {
        out.rentPayable += Math.max(0, balance);
        continue;
      }
      if (n.includes('security deposit')) {
        out.securityDeposits += Math.max(0, -balance);
        continue;
      }
      if (n.includes('payable')) {
        out.otherCurrentLiabilities += Math.max(0, balance);
      }
    }
    return {
      fixedAssets: money(out.fixedAssets),
      investments: money(out.investments),
      ownerCapital: money(out.ownerCapital),
      drawings: money(out.drawings),
      reservesAndSurplus: money(out.reservesAndSurplus),
      securedLoans: money(out.securedLoans),
      unsecuredLoans: money(out.unsecuredLoans),
      outputGstPayable: money(out.outputGstPayable),
      tdsPayable: money(out.tdsPayable),
      tcsPayable: money(out.tcsPayable),
      salaryPayable: money(out.salaryPayable),
      rentPayable: money(out.rentPayable),
      securityDeposits: money(out.securityDeposits),
      tdsReceivable: money(out.tdsReceivable),
      tcsReceivable: money(out.tcsReceivable),
      otherCurrentLiabilities: money(out.otherCurrentLiabilities)
    };
  }

  formatMoney(n: number): string {
    return `₹${money(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  downloadBalanceSheet(): void {
    const popup = window.open('', '_blank', 'width=980,height=820');
    if (!popup) return;
    const sectionHtml = (sections: BalanceSheetSection[]) =>
      sections
        .map((s) => {
          const lines = s.lines
            .map(
              (l) => `<tr>
              <td>${this.escapeHtml(l.label)}</td>
              <td class="num">${this.escapeHtml(this.formatMoney(l.amount))}</td>
            </tr>`
            )
            .join('');
          return `<table class="bs-table">
            <thead><tr><th>${this.escapeHtml(s.title)}</th><th class="num">Amount</th></tr></thead>
            <tbody>${lines}<tr class="sec-total"><td>Total ${this.escapeHtml(s.title)}</td><td class="num">${this.escapeHtml(this.formatMoney(s.total))}</td></tr></tbody>
          </table>`;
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
      .grid { display:grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      .bs-table { margin-top: 0; }
      th, td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
      th { background: #f8fafc; text-transform: uppercase; letter-spacing: 0.03em; font-size: 11px; }
      td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      tr.sec-total td { font-weight: 700; }
      .totals { margin-top: 10px; border-top: 2px solid #334155; padding-top: 8px; }
      .totals-row { display:flex; justify-content:space-between; font-weight:700; margin: 2px 0; }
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
    <div class="grid">
      <div>
        <p class="sub" style="text-align:left;font-weight:700;color:#111827;margin-bottom:6px;">LIABILITIES</p>
        ${sectionHtml(this.liabilitySections)}
      </div>
      <div>
        <p class="sub" style="text-align:left;font-weight:700;color:#111827;margin-bottom:6px;">ASSETS</p>
        ${sectionHtml(this.assetSections)}
      </div>
    </div>
    <div class="totals">
      <div class="totals-row"><span>Total Assets</span><span>${this.escapeHtml(this.formatMoney(this.totalAssets))}</span></div>
      <div class="totals-row"><span>Total Liabilities & Equity</span><span>${this.escapeHtml(this.formatMoney(this.liabilitiesAndEquity))}</span></div>
    </div>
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
