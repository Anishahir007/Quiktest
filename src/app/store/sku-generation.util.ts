/**
 * Store-level SKU auto-generation (Settings → Customisation).
 * Default matches legacy: first 3 chars of store slug + first 3 of category + "-" + 4-digit sequence.
 */

export type SkuGenerationSettings = {
  storeSlugPrefixLength: number;
  categoryPrefixLength: number;
  productNamePrefixLength: number;
  /** Inserted between store / category / name chunks (legacy: none → e.g. MOHFUS) */
  betweenPrefixSegments: string;
  /** Between the combined prefix and the numeric sequence */
  beforeSequence: string;
  sequencePadding: number;
};

export const DEFAULT_SKU_GENERATION: SkuGenerationSettings = {
  storeSlugPrefixLength: 3,
  categoryPrefixLength: 3,
  productNamePrefixLength: 0,
  betweenPrefixSegments: '',
  beforeSequence: '-',
  sequencePadding: 4,
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

/** Build settings from Firestore customisation doc (flat fields). */
export function skuSettingsFromCustomisation(data: Record<string, unknown> | null | undefined): SkuGenerationSettings {
  if (!data) return { ...DEFAULT_SKU_GENERATION };
  const g = data as Record<string, unknown>;
  return {
    storeSlugPrefixLength: clampInt(g['skuGenStoreSlugLen'], 0, 24, DEFAULT_SKU_GENERATION.storeSlugPrefixLength),
    categoryPrefixLength: clampInt(g['skuGenCategoryLen'], 0, 48, DEFAULT_SKU_GENERATION.categoryPrefixLength),
    productNamePrefixLength: clampInt(g['skuGenProductNameLen'], 0, 24, DEFAULT_SKU_GENERATION.productNamePrefixLength),
    betweenPrefixSegments:
      typeof g['skuGenBetweenSegments'] === 'string'
        ? (g['skuGenBetweenSegments'] as string)
        : DEFAULT_SKU_GENERATION.betweenPrefixSegments,
    beforeSequence:
      typeof g['skuGenBeforeNumber'] === 'string'
        ? (g['skuGenBeforeNumber'] as string)
        : DEFAULT_SKU_GENERATION.beforeSequence,
    sequencePadding: clampInt(g['skuGenSequencePad'], 1, 12, DEFAULT_SKU_GENERATION.sequencePadding),
  };
}

export type SkuGenerationContext = {
  storeId: string;
  category: string;
  productName: string;
};

function skuAlphanumericPrefix(name: string, len: number): string {
  const cleaned = (name || '').replace(/[^a-zA-Z0-9]/g, '');
  return cleaned.slice(0, len).toUpperCase();
}

/**
 * counterKey: Firestore counters doc id suffix — A–Z0–9 only, no separators (stable across glue style).
 * prefixLabel: displayed chunks joined with betweenPrefixSegments (used in final SKU before beforeSequence + number).
 */
export function computeSkuPrefix(
  settings: SkuGenerationSettings,
  ctx: SkuGenerationContext
): { counterKey: string; prefixLabel: string } {
  const chunks: string[] = [];
  const s = settings;
  if (s.storeSlugPrefixLength > 0) {
    chunks.push((ctx.storeId || '').substring(0, s.storeSlugPrefixLength).toUpperCase());
  }
  if (s.categoryPrefixLength > 0) {
    chunks.push((ctx.category || '').substring(0, s.categoryPrefixLength).toUpperCase());
  }
  if (s.productNamePrefixLength > 0) {
    chunks.push(skuAlphanumericPrefix(ctx.productName, s.productNamePrefixLength));
  }
  const glue = s.betweenPrefixSegments ?? '';
  const prefixLabel = chunks.join(glue);
  const counterKey = (chunks.join('').replace(/[^A-Z0-9]/g, '') || 'SKU').slice(0, 400);
  return { counterKey, prefixLabel };
}

export function formatSkuWithSequence(settings: SkuGenerationSettings, prefixLabel: string, seq: number): string {
  const pad = Math.max(1, Math.min(12, settings.sequencePadding));
  const num = String(seq).padStart(pad, '0');
  const before = settings.beforeSequence ?? '-';
  return `${prefixLabel}${before}${num}`;
}

/** True when auto-SKU needs a non-empty product name (alphanumeric prefix). */
export function skuGenerationRequiresProductName(settings: SkuGenerationSettings): boolean {
  return (settings.productNamePrefixLength || 0) > 0;
}
