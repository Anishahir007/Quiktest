import { Injectable } from '@angular/core';

export type WithholdingPartyType = 'vendor' | 'agent' | 'salesPerson' | 'other';

export type TdsInput = {
  partyType: WithholdingPartyType;
  grossAmount: number | string | null | undefined;
  enabled?: boolean;
  ratePercent?: number | string | null | undefined;
  amount?: number | string | null | undefined;
  note?: string | null | undefined;
  referenceId?: string | null | undefined;
  referenceType?: string | null | undefined;
};

export type TdsComputation = {
  kind: 'tds';
  partyType: WithholdingPartyType;
  enabled: boolean;
  grossAmount: number;
  taxAmount: number;
  netPayable: number;
  effectiveRatePercent: number;
  note: string;
  referenceId: string;
  referenceType: string;
  label: string;
};

@Injectable({ providedIn: 'root' })
export class WithholdingTaxService {
  money(value: unknown): number {
    return Math.round(Number(value || 0) * 100) / 100;
  }

  percent(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return this.money(n);
  }

  /**
   * Computes withholding for payouts.
   * Priority: explicit amount > ratePercent.
   */
  compute(input: TdsInput): TdsComputation {
    const grossAmount = Math.max(0, this.money(input.grossAmount));
    const enabled = input.enabled === true;

    const amountCandidate = Math.max(0, this.money(input.amount));
    const ratePercent = this.percent(input.ratePercent);
    const byRate = this.money((grossAmount * ratePercent) / 100);
    const taxAmountRaw = amountCandidate > 0 ? amountCandidate : byRate;
    const taxAmount = enabled ? Math.min(grossAmount, taxAmountRaw) : 0;
    const netPayable = this.money(Math.max(0, grossAmount - taxAmount));
    const effectiveRatePercent =
      grossAmount > 0 ? this.money((taxAmount / grossAmount) * 100) : 0;

    return {
      kind: 'tds',
      partyType: input.partyType,
      enabled,
      grossAmount,
      taxAmount,
      netPayable,
      effectiveRatePercent,
      note: String(input.note || '').trim(),
      referenceId: String(input.referenceId || '').trim(),
      referenceType: String(input.referenceType || '').trim(),
      label: this.buildLabel(enabled, taxAmount),
    };
  }

  /**
   * Canonical payload to store on payout/payment records.
   */
  buildRecordPatch(input: TdsInput): { withholdingTax: TdsComputation } {
    return { withholdingTax: this.compute(input) };
  }

  /**
   * Flat payout fields (common in ledgers/components that avoid nested objects).
   */
  buildFlatPayoutPatch(input: TdsInput): Record<string, unknown> {
    const c = this.compute(input);
    return {
      grossAmount: c.grossAmount,
      withholdingTaxKind: 'tds',
      withholdingTaxEnabled: c.enabled,
      withholdingTaxAmount: c.taxAmount,
      withholdingTaxRatePercent: c.effectiveRatePercent,
      netPayable: c.netPayable,
      withholdingTaxLabel: c.label,
      withholdingTaxNote: c.note,
      withholdingTaxReferenceId: c.referenceId,
      withholdingTaxReferenceType: c.referenceType,
    };
  }

  private buildLabel(enabled: boolean, amount: number): string {
    if (!enabled || amount <= 0.009) return 'TDS: not deducted';
    return `TDS: deducted ₹${this.money(amount).toFixed(2)}`;
  }
}
