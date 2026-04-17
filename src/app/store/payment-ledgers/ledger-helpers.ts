import { Timestamp } from 'firebase/firestore';

export function money(n: unknown): number {
  return Math.round(Number(n || 0) * 100) / 100;
}

/** Match view-order: include synthetic credit-note line when only creditNoteAdjustment exists. */
export function mergeCreditNotePayments(order: any): any[] {
  const list = Array.isArray(order?.payments) ? [...order.payments] : [];
  const hasCreditPayment = list.some((p) => p?.mode === 'credit-note' || !!p?.creditNoteId);
  const adj = order?.creditNoteAdjustment;
  if (!hasCreditPayment && Number(adj?.creditNoteAmount) > 0) {
    list.push({
      amount: Number(adj.creditNoteAmount),
      mode: 'credit-note',
      creditNoteId: adj.creditNoteId,
      createdAt: adj.appliedAt || order.createdAt || Timestamp.now()
    });
  }
  return list;
}

export function orderPayableAmount(order: any): number {
  const total = money(order?.total);
  const creditNote = money(order?.creditNoteAdjustment?.creditNoteAmount);
  return money(Math.max(0, total - creditNote));
}

export function orderPaidAmount(order: any): number {
  const payments = mergeCreditNotePayments(order);
  return money(payments.reduce((s, p) => s + Number(p?.amount || 0), 0));
}

export function orderBalanceAmount(order: any): number {
  return money(orderPayableAmount(order) - orderPaidAmount(order));
}

export function isAbandonedOrder(order: any): boolean {
  const status = String(order?.status || '').toLowerCase();
  const channel = String(order?.channel || '').toLowerCase();
  return status.includes('abandon') || channel.includes('abandon');
}

export function isDraftLikeOrder(order: any): boolean {
  const status = String(order?.status || '').toLowerCase();
  if (status.includes('draft')) return true;
  if (order?.isDraft === true) return true;
  return false;
}

/**
 * Documents in `draftOrders` (manufacturer PO sales) — include in payment ledgers.
 * Do not pass these through `isDraftLikeOrder` (that would skip all of them).
 */
export function isPoSalesDraftForLedger(d: any): boolean {
  return String(d?.posKind || '') === 'po_sales_order';
}

/** Draft already converted to final order — use order as single ledger source to avoid mirrored duplicates. */
export function isConvertedDraftForLedger(d: any): boolean {
  return String(d?.convertedOrderId || '').trim().length > 0;
}

/** Include draft row when it has receivable/payment activity (same idea as non-empty orders). */
export function draftHasLedgerAmounts(d: any): boolean {
  const payable = orderPayableAmount(d);
  const paid = orderPaidAmount(d);
  return payable > 0.009 || paid > 0.009;
}

export function purchaseGrandTotal(p: any): number {
  const subtotal = Number(p?.subtotal || 0);
  const shipping = Number(p?.charges?.shipping || 0);
  const other = Number(p?.charges?.other || 0);
  const discount = Number(p?.charges?.discount || 0);
  const total = Number(p?.total || subtotal + shipping + other - discount);
  return money(total);
}

export function purchasePaidAmount(p: any): number {
  if (typeof p?.paidAmount === 'number') return money(p.paidAmount);
  const arr = Array.isArray(p?.payments) ? p.payments : [];
  return money(arr.reduce((s: number, x: any) => s + Number(x?.amount || 0), 0));
}

export function purchaseBalancePending(p: any): number {
  return money(Math.max(0, purchaseGrandTotal(p) - purchasePaidAmount(p)));
}

export function isPurchaseCancelled(p: any): boolean {
  return (
    !!p?.cancelled ||
    !!p?.isCancelled ||
    String(p?.status || '')
      .toLowerCase()
      .includes('cancel')
  );
}
