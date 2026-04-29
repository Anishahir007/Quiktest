// barcode-label.types.ts

export type BarcodeLabelSize        = 'small' | 'medium' | 'large' | 'custom';
export type BarcodeLabelFormat      = 'CODE128' | 'CODE39' | 'EAN13';
export type BarcodeLabelBorderStyle = 'solid' | 'dashed' | 'dotted' | 'none';
export type BarcodeLabelFontWeight  = 'normal' | 'bold';
export type BarcodeLabelPageSize    = 'a4' | 'a5' | 'letter' | 'custom';
export type BarcodeLabelOrientation = 'portrait' | 'landscape';

export interface BarcodeLabelSettings {
  labelSize: BarcodeLabelSize;
  labelsPerUnit: boolean;
  enableSizeWise: boolean;
  enableSetWise: boolean;

  showBarcode: boolean;
  barcodeFormat: BarcodeLabelFormat;
  barcodeHeightMm: number;

  showSku: boolean;
  showPrice: boolean;
  showProductName: boolean;
  showSize: boolean;
  showColor: boolean;
  showStoreName: boolean;
  customStoreName: string;
  showCustomText: boolean;
  customText: string;

  fontSizeName: number;
  fontSizeMeta: number;
  fontSizeBot: number;
  fontWeightName: BarcodeLabelFontWeight;

  borderStyle: BarcodeLabelBorderStyle;
  cornerRadius: number;
  paddingMm: number;

  pageSize: BarcodeLabelPageSize;
  labelGapMm: number;
  pageMarginMm: number;
  showCuttingGuides: boolean;

  // Custom label size (mm) — active when labelSize === 'custom'
  customLabelWidthMm:  number;
  customLabelHeightMm: number;

  // Custom page/printer size (mm) — active when pageSize === 'custom'
  // customPageHeightMm = 0 means roll / continuous paper
  customPageWidthMm:   number;
  customPageHeightMm:  number;

  // Grid layout overrides (null = auto-calculate)
  columnsOverride:    number | null;
  rowsOverride:       number | null;
  labelOrientation:   BarcodeLabelOrientation;
  autoFitGap:         boolean;
  centerLabelsOnPage: boolean;
}

export const DEFAULT_BARCODE_LABEL_SETTINGS: BarcodeLabelSettings = {
  labelSize: 'small',
  labelsPerUnit: true,
  enableSizeWise: true,
  enableSetWise: false,

  showBarcode: true,
  barcodeFormat: 'CODE128',
  barcodeHeightMm: 12,

  showSku: true,
  showPrice: true,
  showProductName: false,
  showSize: false,
  showColor: false,
  showStoreName: false,
  customStoreName: '',
  showCustomText: false,
  customText: '',

  fontSizeName: 6,
  fontSizeMeta: 5.5,
  fontSizeBot: 7,
  fontWeightName: 'bold',

  borderStyle: 'solid',
  cornerRadius: 2,
  paddingMm: 1.2,

  pageSize: 'a4',
  labelGapMm: 3,
  pageMarginMm: 6,
  showCuttingGuides: false,

  customLabelWidthMm:  50,
  customLabelHeightMm: 30,
  customPageWidthMm:   210,
  customPageHeightMm:  297,

  columnsOverride:    null,
  rowsOverride:       null,
  labelOrientation:   'portrait',
  autoFitGap:         false,
  centerLabelsOnPage: false,
};

export interface BarcodeLabelPdfItem {
  sku: string;
  barcodeValue?: string;
  price?: number;
  productName?: string;
  sizeLabel?: string;
  color?: string;
}

export interface BarcodeLabelDims {
  w: number; h: number;
  fBot: number; barH: number; fName: number; fMeta: number;
}

// Base preset helpers (kept for backward compat)
export function labelDimsForSize(size: BarcodeLabelSize): BarcodeLabelDims {
  switch (size) {
    case 'large':  return { w: 62, h: 38, fBot: 7.8, barH: 26, fName: 7,   fMeta: 6.5 };
    case 'medium': return { w: 50, h: 30, fBot: 7.6, barH: 20, fName: 6.8, fMeta: 6   };
    default:       return { w: 38, h: 21, fBot: 7,   barH: 12, fName: 6,   fMeta: 5.5 };
  }
}

export function pageDimsForSize(pageSize: BarcodeLabelPageSize): { w: number; h: number } {
  switch (pageSize) {
    case 'a5':     return { w: 148, h: 210 };
    case 'letter': return { w: 216, h: 279 };
    default:       return { w: 210, h: 297 };
  }
}

// ── Primary resolvers ─────────────────────────────────────────────────────────

export function resolveLabelDims(s: BarcodeLabelSettings): BarcodeLabelDims {
  if (s.labelSize === 'custom') {
    const w = Math.max(10, +(s.customLabelWidthMm  ?? 50));
    const h = Math.max(5,  +(s.customLabelHeightMm ?? 30));
    return {
      w, h,
      fName: Math.max(5,   +(h * 0.21).toFixed(1)),
      fMeta: Math.max(4.5, +(h * 0.18).toFixed(1)),
      fBot:  Math.max(5,   +(h * 0.22).toFixed(1)),
      barH:  Math.max(4,   +(h * 0.52).toFixed(1)),
    };
  }
  return labelDimsForSize(s.labelSize);
}

/** Base dims with orientation applied. Landscape swaps W and H. */
export function resolveEffectiveLabelDims(s: BarcodeLabelSettings): BarcodeLabelDims {
  const base = resolveLabelDims(s);
  if (s.labelOrientation === 'landscape') {
    return { ...base, w: base.h, h: base.w };
  }
  return base;
}

export function resolvePageDims(s: BarcodeLabelSettings): {
  w: number; h: number; isRoll: boolean;
} {
  if (s.pageSize === 'custom') {
    const w    = Math.max(30, +(s.customPageWidthMm  ?? 210));
    const hRaw = +(s.customPageHeightMm ?? 297);
    const h    = hRaw < 0 ? 0 : hRaw;
    return { w, h, isRoll: h === 0 };
  }
  const preset = pageDimsForSize(s.pageSize);
  return { ...preset, isRoll: false };
}

/** Columns per row — respects columnsOverride, else auto-fits. */
export function resolveEffectiveCols(
  s: BarcodeLabelSettings,
  dims: { w: number },
  page: { w: number }
): number {
  const ov = s.columnsOverride;
  if (ov != null && Number.isFinite(Number(ov)) && Number(ov) >= 1) {
    return Math.max(1, Math.min(50, Math.round(Number(ov))));
  }
  const margin = s.pageMarginMm ?? 6;
  const gap    = s.labelGapMm   ?? 3;
  return Math.max(1, Math.floor((page.w - margin * 2 + gap) / (dims.w + gap)));
}

/** Rows per page — respects rowsOverride, else auto-fits. 9999 for roll paper. */
export function resolveEffectiveRows(
  s: BarcodeLabelSettings,
  dims: { h: number },
  page: { h: number },
  isRoll: boolean
): number {
  if (isRoll) return 9999;
  const ov = s.rowsOverride;
  if (ov != null && Number.isFinite(Number(ov)) && Number(ov) >= 1) {
    return Math.max(1, Math.min(200, Math.round(Number(ov))));
  }
  const margin = s.pageMarginMm ?? 6;
  const gap    = s.labelGapMm   ?? 3;
  return Math.max(1, Math.floor((page.h - margin * 2 + gap) / (dims.h + gap)));
}

/**
 * Effective gap (mm) between labels.
 * When autoFitGap + columnsOverride are active, distributes leftover width evenly.
 */
export function resolveEffectiveGapMm(
  s: BarcodeLabelSettings,
  cols: number,
  dims: { w: number },
  page: { w: number }
): number {
  const hasColOv = s.columnsOverride != null && Number(s.columnsOverride) >= 1;
  if (s.autoFitGap && hasColOv && cols > 1) {
    const margin = s.pageMarginMm ?? 6;
    const avail  = page.w - margin * 2;
    const gap    = (avail - cols * dims.w) / (cols - 1);
    return Math.max(0, +gap.toFixed(3));
  }
  return s.labelGapMm ?? 3;
}

/**
 * X/Y offset (mm) from page margin to first label when centering is on.
 * Roll paper only centres on X axis.
 */
export function resolveCenterOffsetMm(
  s: BarcodeLabelSettings,
  cols: number,
  rows: number,
  dims: { w: number; h: number },
  gap: number,
  page: { w: number; h: number },
  isRoll: boolean
): { x: number; y: number } {
  if (!s.centerLabelsOnPage) return { x: 0, y: 0 };
  const margin  = s.pageMarginMm ?? 6;
  const gridW   = cols * dims.w + Math.max(0, cols - 1) * gap;
  const availW  = page.w - margin * 2;
  const offsetX = Math.max(0, (availW - gridW) / 2);
  if (isRoll) return { x: offsetX, y: 0 };
  const gridH   = rows * dims.h + Math.max(0, rows - 1) * gap;
  const availH  = page.h - margin * 2;
  const offsetY = Math.max(0, (availH - gridH) / 2);
  return { x: offsetX, y: offsetY };
}

// ─────────────────────────────────────────────────────────────────────────────

export function mergeBarcodeLabelSettings(
  raw: Partial<BarcodeLabelSettings> | null | undefined
): BarcodeLabelSettings {
  const d = DEFAULT_BARCODE_LABEL_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  const r = raw as Record<string, unknown>;

  const sz = r['labelSize'];
  const labelSize: BarcodeLabelSize =
    sz === 'medium' || sz === 'large' || sz === 'custom' ? sz : 'small';

  const fmt = r['barcodeFormat'];
  const barcodeFormat: BarcodeLabelFormat =
    fmt === 'CODE39' || fmt === 'EAN13' ? fmt : 'CODE128';

  const bs = r['borderStyle'];
  const borderStyle: BarcodeLabelBorderStyle =
    bs === 'dashed' || bs === 'dotted' || bs === 'none' ? bs : 'solid';

  const fw = r['fontWeightName'];
  const fontWeightName: BarcodeLabelFontWeight = fw === 'normal' ? 'normal' : 'bold';

  const ps = r['pageSize'];
  const pageSize: BarcodeLabelPageSize =
    ps === 'a5' || ps === 'letter' || ps === 'custom' ? ps : 'a4';

  const orient = r['labelOrientation'];
  const labelOrientation: BarcodeLabelOrientation =
    orient === 'landscape' ? 'landscape' : 'portrait';

  const num = (k: string, def: number, min = 0, max = 9999) => {
    const v = Number(r[k]);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  };

  const numOrNull = (k: string, min = 1, max = 200): number | null => {
    const v = r[k];
    if (v == null || v === '' || v === false) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= min ? Math.min(max, Math.max(min, Math.round(n))) : null;
  };

  const cphRaw = r['customPageHeightMm'];
  const customPageHeightMm =
    cphRaw === 0 || cphRaw === '0'
      ? 0
      : num('customPageHeightMm', d.customPageHeightMm, 0, 1000);

  return {
    labelSize,
    labelsPerUnit:  r['labelsPerUnit']  !== false,
    enableSizeWise: r['enableSizeWise'] !== false,
    enableSetWise:  !!r['enableSetWise'],

    showBarcode:     r['showBarcode'] !== false,
    barcodeFormat,
    barcodeHeightMm: num('barcodeHeightMm', d.barcodeHeightMm, 6, 28),

    showSku:         r['showSku']   !== false,
    showPrice:       r['showPrice'] !== false,
    showProductName: !!r['showProductName'],
    showSize:        !!r['showSize'],
    showColor:       !!r['showColor'],
    showStoreName:   !!r['showStoreName'],
    customStoreName: String(r['customStoreName'] ?? ''),
    showCustomText:  !!r['showCustomText'],
    customText:      String(r['customText'] ?? ''),

    fontSizeName: num('fontSizeName', d.fontSizeName, 4, 10),
    fontSizeMeta: num('fontSizeMeta', d.fontSizeMeta, 4, 9),
    fontSizeBot:  num('fontSizeBot',  d.fontSizeBot,  4, 9),
    fontWeightName,

    borderStyle,
    cornerRadius: num('cornerRadius', d.cornerRadius, 0, 4),
    paddingMm:    num('paddingMm',    d.paddingMm, 0.5, 3),

    pageSize,
    labelGapMm:   num('labelGapMm',   d.labelGapMm,   0, 20),
    pageMarginMm: num('pageMarginMm', d.pageMarginMm, 3, 15),
    showCuttingGuides: !!r['showCuttingGuides'],

    customLabelWidthMm:  num('customLabelWidthMm',  d.customLabelWidthMm,  10, 250),
    customLabelHeightMm: num('customLabelHeightMm', d.customLabelHeightMm,  5, 250),
    customPageWidthMm:   num('customPageWidthMm',   d.customPageWidthMm,   30, 1000),
    customPageHeightMm,

    columnsOverride:    numOrNull('columnsOverride', 1, 50),
    rowsOverride:       numOrNull('rowsOverride', 1, 200),
    labelOrientation,
    autoFitGap:         !!r['autoFitGap'],
    centerLabelsOnPage: !!r['centerLabelsOnPage'],
  };
}