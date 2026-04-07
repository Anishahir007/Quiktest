export type BarcodeLabelSize = 'small' | 'medium' | 'large';

/** Saved under `stores/{id}/settings/barcode-labels`. */
export interface BarcodeLabelSettings {
  labelSize: BarcodeLabelSize;
  /** When true, print one sticker per piece (uses line qty). */
  labelsPerUnit: boolean;
  showBarcode: boolean;
  showSku: boolean;
  showPrice: boolean;
  showProductName: boolean;
  showSize: boolean;
  showColor: boolean;
  /** Product label generation mode toggles. If both enabled, user chooses at download time. */
  enableSizeWise: boolean;
  enableSetWise: boolean;
}

export const DEFAULT_BARCODE_LABEL_SETTINGS: BarcodeLabelSettings = {
  labelSize: 'small',
  labelsPerUnit: true,
  showBarcode: true,
  showSku: true,
  showPrice: true,
  showProductName: false,
  showSize: false,
  showColor: false,
  enableSizeWise: true,
  enableSetWise: false,
};

export interface BarcodeLabelPdfItem {
  sku: string;
  /** Optional encoded barcode payload; when absent, `sku` is encoded. */
  barcodeValue?: string;
  price?: number;
  productName?: string;
  /** Size token only (e.g. `M`, not full SKU). */
  sizeLabel?: string;
  color?: string;
}

export interface BarcodeLabelDims {
  w: number;
  h: number;
  fBot: number;
  barH: number;
  fName: number;
  fMeta: number;
}

export function labelDimsForSize(size: BarcodeLabelSize): BarcodeLabelDims {
  switch (size) {
    case 'large':
      return { w: 62, h: 38, fBot: 7.8, barH: 26, fName: 7, fMeta: 6.5 };
    case 'medium':
      return { w: 50, h: 30, fBot: 7.6, barH: 20, fName: 6.8, fMeta: 6 };
    default:
      return { w: 38, h: 21, fBot: 7, barH: 12, fName: 6, fMeta: 5.5 };
  }
}

export function mergeBarcodeLabelSettings(raw: Partial<BarcodeLabelSettings> | null | undefined): BarcodeLabelSettings {
  const d = DEFAULT_BARCODE_LABEL_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  const r = raw as Record<string, unknown>;
  const sz = r['labelSize'];
  const labelSize: BarcodeLabelSize =
    sz === 'medium' || sz === 'large' ? sz : typeof sz === 'string' && sz === 'small' ? 'small' : d.labelSize;
  return {
    labelSize,
    labelsPerUnit: r['labelsPerUnit'] !== false,
    showBarcode: r['showBarcode'] !== false,
    showSku: r['showSku'] !== false,
    showPrice: r['showPrice'] !== false,
    showProductName: !!r['showProductName'],
    showSize: !!r['showSize'],
    showColor: !!r['showColor'],
    enableSizeWise: r['enableSizeWise'] !== false,
    enableSetWise: !!r['enableSetWise'],
  };
}
