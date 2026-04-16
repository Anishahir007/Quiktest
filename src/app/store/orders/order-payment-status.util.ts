/** Labels shown in the orders table for settlement state. */
export type OrderPaymentStatusLabel = 'Pending' | 'Partially paid' | 'Paid';

const EPS = 0.005;

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumPaymentsArray(payments: unknown): number {
  if (!Array.isArray(payments)) return 0;
  return roundMoney(
    payments.reduce((s: number, p: any) => s + Number(p?.amount ?? 0), 0)
  );
}

/**
 * Derives display payment status from stored order fields (POS writes
 * `paymentStatus`: complete | partial | draft, plus `paidAmount` / `balance`).
 * If `paidAmount` is missing, sums `payments[].amount` (e.g. legacy rows).
 * Otherwise uses paid vs total (e.g. ₹1000 order, ₹500 paid → Partially paid).
 */
export function getOrderPaymentStatusLabel(order: {
  paymentStatus?: string;
  paidAmount?: number | string | null;
  total?: number | string | null;
  balance?: number | string | null;
  status?: string;
  payments?: unknown;
}): OrderPaymentStatusLabel {
  const total = roundMoney(Number(order?.total ?? 0));
  const paidRaw = order?.paidAmount;
  const paidNum = Number(paidRaw);
  const paid =
    paidRaw != null && paidRaw !== '' && Number.isFinite(paidNum)
      ? roundMoney(paidNum)
      : sumPaymentsArray(order?.payments);
  const balRaw = order?.balance;
  const balNum = Number(balRaw);
  const balance =
    balRaw != null && balRaw !== '' && Number.isFinite(balNum)
      ? roundMoney(balNum)
      : null;
  const ps = String(order?.paymentStatus ?? '').toLowerCase().trim();

  if (ps === 'complete' || ps === 'paid' || ps === 'full') {
    return 'Paid';
  }
  if (ps === 'partial') {
    return 'Partially paid';
  }

  if (balance != null && Number.isFinite(balance) && total > EPS) {
    if (balance <= EPS) return 'Paid';
    if (paid > EPS && balance > EPS) return 'Partially paid';
  }

  if (total <= EPS) {
    return paid > EPS ? 'Paid' : 'Pending';
  }

  if (paid >= total - EPS) {
    return 'Paid';
  }
  if (paid > EPS) {
    return 'Partially paid';
  }

  return 'Pending';
}
