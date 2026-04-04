/** Branch stock key: variant id + size (main stock lives on each variant's sizes[].inventory). */
export function variantStockKey(variantId: string, sizeLabel: string): string {
  return `cv:${variantId}:${sizeLabel}`;
}

export type ColorVariantSetConfig = {
  enabled: boolean;
  setLabels: string[];
  moqSets: number;
  pricePerSet?: number | null;
  showFreeSizes?: boolean;
};

export type ColorVariantDoc = {
  id: string;
  color: string;
  photos: string[];
  sizes: Array<{ label: string; inventory: number; price: number; moq?: number }>;
  /** Per-color sell-as-set (optional); when set, overrides product-level setConfig for POS. */
  setConfig?: ColorVariantSetConfig;
};

/** Signed qty (allows backorder / minus stock); NaN → 0. */
function parseSignedInventory(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function aggregateSizesFromColorVariants(
  variants: ColorVariantDoc[]
): Array<{ label: string; inventory: number; price: number; moq: number }> {
  const map = new Map<string, { inventory: number; price: number; moq: number }>();
  for (const v of variants || []) {
    for (const s of v.sizes || []) {
      const label = (s.label || '').trim();
      if (!label) continue;
      const inv = parseSignedInventory(s.inventory);
      const price = Math.max(0, Number(s.price) || 0);
      const moq = Math.max(1, Number(s.moq) || 1);
      const cur = map.get(label);
      if (!cur) map.set(label, { inventory: inv, price, moq });
      else {
        cur.inventory += inv;
        if (price > 0 && cur.price > 0) cur.price = Math.min(cur.price, price);
        else cur.price = cur.price || price;
        cur.moq = Math.min(cur.moq, moq);
      }
    }
  }
  return Array.from(map.entries()).map(([label, x]) => ({ label, ...x }));
}

export function totalInventoryFromColorVariants(variants: ColorVariantDoc[]): number {
  let sum = 0;
  for (const v of variants || []) {
    for (const s of v.sizes || []) sum += parseSignedInventory(s.inventory);
  }
  return sum;
}
