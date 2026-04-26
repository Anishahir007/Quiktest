import { Injectable } from '@angular/core';

export type OrderTcsSource = 'payment' | 'payment-request' | 'payment-approval' | 'manual';

@Injectable({ providedIn: 'root' })
export class OrderTcsRecordService {
  normalizeTcsFlag(value: unknown): boolean {
    return value === true;
  }

  normalizeAmount(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * 100) / 100;
  }

  getTcsLabel(buyerTcsDeducted: unknown): string {
    return this.normalizeTcsFlag(buyerTcsDeducted) ? 'TCS cut by buyer' : 'No TCS cut by buyer';
  }

  buildOrderTcsPatch(
    buyerTcsDeducted: unknown,
    source: OrderTcsSource,
    createdAt: unknown,
    paymentRefId?: string,
    tcsAmount?: unknown,
    note?: unknown,
    ratePercent?: unknown,
    baseAmountExcludingGst?: unknown
  ): Record<string, unknown> {
    const isCut = this.normalizeTcsFlag(buyerTcsDeducted);
    return {
      tcsRecord: {
        buyerTcsDeducted: isCut,
        label: this.getTcsLabel(isCut),
        amount: isCut ? this.normalizeAmount(tcsAmount) : 0,
        ratePercent: isCut ? this.normalizeAmount(ratePercent) : 0,
        baseAmountExcludingGst: isCut ? this.normalizeAmount(baseAmountExcludingGst) : 0,
        note: String(note || '').trim(),
        source,
        paymentRefId: paymentRefId || '',
        createdAt
      }
    };
  }
}
