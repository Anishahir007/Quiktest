/** Bucket for reporting: physical cash vs digital / online vs credit note vs other. */
export type PaymentModeBucket = 'cash' | 'online' | 'creditNote' | 'other';

export function paymentAmountBucket(mode: unknown): PaymentModeBucket {
  const raw = String(mode ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (!raw) return 'other';
  if (raw === 'cash') return 'cash';
  if (raw === 'credit-note' || raw === 'creditnote') return 'creditNote';
  if (
    raw === 'card' ||
    raw === 'upi' ||
    raw === 'wallet' ||
    raw === 'online' ||
    raw === 'netbanking' ||
    raw === 'net-banking' ||
    raw === 'razorpay' ||
    raw === 'bank' ||
    raw.includes('upi') ||
    raw.includes('card') ||
    raw.includes('gpay') ||
    raw.includes('phonepe') ||
    raw.includes('paytm')
  ) {
    return 'online';
  }
  return 'other';
}
