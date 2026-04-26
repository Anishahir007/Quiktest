import { Routes } from '@angular/router';
import { CustomerPaymentLedgerComponent } from './customer-payment-ledger.component';
import { VendorPaymentLedgerComponent } from './vendor-payment-ledger.component';
import { OrderTaxInvoicesComponent } from './order-tax-invoices.component';
import { TotalPaymentsComponent } from './total-payments.component';
import { AccountsReceivableComponent } from './accounts-receivable.component';
import { AccountsPayableComponent } from './accounts-payable.component';
import { ProfitLossComponent } from './profit-loss.component';
import { CompletePaymentsComponent } from './complete-payments.component';
import { PaymentHistoryComponent } from './payment-history.component';
import { AgentPaymentLedgerComponent } from './agent-payment-ledger.component';
import { DebitNotesComponent } from './debit-notes.component';
import { DeliveryChallansComponent } from './delivery-challans.component';
import { PayoutReceiptComponent } from './payout-receipt.component';
import { JournalVoucherComponent } from './journal-voucher.component';
import { BalanceSheetComponent } from './balance-sheet.component';
import { TdsTcsReportComponent } from './tds-tcs-report.component';
import { moduleAccessGuard } from '../guards/module-access.guard';

export const paymentLedgersRoutes: Routes = [
  {
    path: 'tds-tcs-report',
    component: TdsTcsReportComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.payable',
      title: 'TDS & TCS report',
      breadcrumb: [{ label: 'TDS & TCS report', link: '' }]
    }
  },
  {
    path: 'balance-sheet',
    component: BalanceSheetComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.profitLoss',
      title: 'Balance sheet',
      breadcrumb: [{ label: 'Balance sheet', link: '' }]
    }
  },
  {
    path: 'journal-vouchers',
    component: JournalVoucherComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.payable',
      title: 'Journal vouchers',
      breadcrumb: [{ label: 'Journal vouchers', link: '' }]
    }
  },
  {
    path: 'payout-receipt',
    component: PayoutReceiptComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.vendorLedger',
      title: 'Payout receipt',
      breadcrumb: [{ label: 'Payout receipt', link: '' }]
    }
  },
  {
    path: 'tax-invoices',
    component: OrderTaxInvoicesComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.orderTaxInvoices',
      title: 'Order tax invoices',
      breadcrumb: [{ label: 'Order tax invoices', link: '' }]
    }
  },
  {
    path: 'total-payments',
    component: TotalPaymentsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.totalPayments',
      title: 'Total payments',
      breadcrumb: [{ label: 'Total payments', link: '' }]
    }
  },
  {
    path: 'receivables',
    component: AccountsReceivableComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.receivable',
      title: 'Accounts receivable',
      breadcrumb: [{ label: 'Accounts receivable', link: '' }]
    }
  },
  {
    path: 'payables',
    component: AccountsPayableComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.payable',
      title: 'Accounts payable',
      breadcrumb: [{ label: 'Accounts payable', link: '' }]
    }
  },
  {
    path: 'profit-loss',
    component: ProfitLossComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.profitLoss',
      title: 'Profit & loss',
      breadcrumb: [{ label: 'Profit & loss', link: '' }]
    }
  },
  {
    path: 'customer-payments',
    component: CustomerPaymentLedgerComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.customerLedger',
      title: 'Customer payment ledger',
      breadcrumb: [{ label: 'Customer payment ledger', link: '' }]
    }
  },
  {
    path: 'vendor-payments',
    component: VendorPaymentLedgerComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.vendorLedger',
      title: 'Vendor payment ledger',
      breadcrumb: [{ label: 'Vendor payment ledger', link: '' }]
    }
  },
  {
    path: 'agent-payments',
    component: AgentPaymentLedgerComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.vendorLedger',
      title: 'Agent payment ledger',
      breadcrumb: [{ label: 'Agent payment ledger', link: '' }]
    }
  },
  {
    path: 'debit-notes',
    component: DebitNotesComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.receivable',
      title: 'Debit notes (receivable)',
      breadcrumb: [{ label: 'Debit notes (receivable)', link: '' }]
    }
  },
  {
    path: 'delivery-challans',
    component: DeliveryChallansComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.orderTaxInvoices',
      title: 'Delivery challans',
      breadcrumb: [{ label: 'Delivery challans', link: '' }]
    }
  },
  {
    path: 'complete-payments',
    component: CompletePaymentsComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.completePayments',
      title: 'Complete payments',
      breadcrumb: [{ label: 'Complete payments', link: '' }]
    }
  },
  {
    path: 'payment-history',
    component: PaymentHistoryComponent,
    canActivate: [moduleAccessGuard],
    data: {
      moduleKey: 'accounts.completePayments',
      title: 'Payment history',
      breadcrumb: [{ label: 'Payment history', link: '' }]
    }
  },
  {
    // Backward-compatible typo alias used in manual URLs.
    path: 'payment-hislory',
    redirectTo: 'payment-history',
    pathMatch: 'full'
  }
];
