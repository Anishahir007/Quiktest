import {
  Component, OnInit, OnDestroy, ViewEncapsulation,
  ChangeDetectorRef, NgZone
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { BarcodeLabelPrintService } from './barcode-label-print.service';
import {
  BarcodeLabelSettings,
  BarcodeLabelPdfItem,
  DEFAULT_BARCODE_LABEL_SETTINGS,
  mergeBarcodeLabelSettings,
  resolveEffectiveLabelDims,
  resolvePageDims,
  resolveEffectiveCols,
  resolveEffectiveRows,
  resolveEffectiveGapMm,
} from './barcode-label.types';

interface SizeOption { value: string; label: string; dim: string; pw: number; ph: number; }
interface ContentRow { key: string; label: string; desc: string; icon: string; }

const CUSTOM_DEFAULTS = {
  customLabelWidthMm: 50, customLabelHeightMm: 30,
  customPageWidthMm: 210, customPageHeightMm: 297,
  columnsOverride: null as number | null,
  rowsOverride: null as number | null,
  labelOrientation: 'portrait' as 'portrait' | 'landscape',
  autoFitGap: false, centerLabelsOnPage: false,
};

@Component({
  selector: 'app-barcode-labels',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './barcode-labels.component.html',
  styleUrl: './barcode-labels.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class BarcodeLabelsComponent implements OnInit, OnDestroy {

  storeId = '';
  loading = false;
  saving  = false;

  settings: BarcodeLabelSettings = { ...DEFAULT_BARCODE_LABEL_SETTINGS, ...CUSTOM_DEFAULTS };

  previewScalePct = 150;
  get previewScale(): number { return this.previewScalePct / 100; }

  previewSamples: BarcodeLabelPdfItem[] = [
    { sku: 'KUR-0042-M',  productName: 'Silk Kurta', sizeLabel: 'M',  color: 'Red',  price: 1999 },
    { sku: 'TOP-0018-S',  productName: 'Floral Top', sizeLabel: 'S',  color: 'Blue', price: 849  },
    { sku: 'ANK-0007-XL', productName: 'Anarkali',   sizeLabel: 'XL', color: 'Gold', price: 3499 },
  ];

  readonly sizeOptions: SizeOption[] = [
    { value: 'small',  label: 'Small',  dim: '38×21 mm', pw: 38, ph: 21 },
    { value: 'medium', label: 'Medium', dim: '50×30 mm', pw: 50, ph: 30 },
    { value: 'large',  label: 'Large',  dim: '62×38 mm', pw: 62, ph: 38 },
    { value: 'custom', label: 'Custom', dim: 'Any size',  pw: 44, ph: 26 },
  ];

  readonly contentRows: ContentRow[] = [
    { key: 'showProductName', label: 'Product name', desc: 'Full product title',       icon: 'bi-card-heading'   },
    { key: 'showColor',       label: 'Color',        desc: 'Variant colour name',       icon: 'bi-palette'        },
    { key: 'showSize',        label: 'Size',         desc: 'Size label (M, XL …)',      icon: 'bi-rulers'         },
    { key: 'showSku',         label: 'SKU text',     desc: 'Human-readable SKU',        icon: 'bi-upc'            },
    { key: 'showPrice',       label: 'Price (MRP)',  desc: '₹ selling price',           icon: 'bi-currency-rupee' },
    { key: 'showStoreName',   label: 'Store name',   desc: 'Custom brand / store text', icon: 'bi-shop'           },
    { key: 'showCustomText',  label: 'Custom text',  desc: 'Free text line',            icon: 'bi-chat-left-text' },
  ];

  private renderTimer: any = null;

  constructor(
    private route: ActivatedRoute,
    private toast: ToastService,
    private svc: BarcodeLabelPrintService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { this.toast.show('Invalid store ID', 'error'); return; }
    this.storeId = slug;
    this.load();
  }

  ngOnDestroy(): void { clearTimeout(this.renderTimer); }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const loaded = await this.svc.getSettings(this.storeId);
      this.settings = { ...CUSTOM_DEFAULTS, ...loaded };
      this.scheduleRender();
    } catch (e) {
      console.error(e);
      this.settings = { ...DEFAULT_BARCODE_LABEL_SETTINGS, ...CUSTOM_DEFAULTS };
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  resetDefaults(): void {
    this.settings = { ...DEFAULT_BARCODE_LABEL_SETTINGS, ...CUSTOM_DEFAULTS };
    this.scheduleRender();
  }

  async save(): Promise<void> {
    if (!this.storeId) return;
    if (!this.settings.showBarcode && !this.settings.showSku) {
      this.toast.show('Keep at least Barcode or SKU visible.', 'error'); return;
    }
    if (!this.settings.enableSizeWise && !this.settings.enableSetWise) {
      this.toast.show('Enable at least one label mode.', 'error'); return;
    }
    if (this.settings.labelSize === 'custom') {
      const w = Number(this.settings.customLabelWidthMm);
      const h = Number(this.settings.customLabelHeightMm);
      if (!w || w < 10 || !h || h < 5) {
        this.toast.show('Custom label: enter valid width (≥10 mm) and height (≥5 mm).', 'error'); return;
      }
    }
    if (this.settings.pageSize === 'custom') {
      const w = Number(this.settings.customPageWidthMm);
      if (!w || w < 30) {
        this.toast.show('Custom page: enter valid width (≥30 mm).', 'error'); return;
      }
    }
    this.saving = true;
    try {
      const merged = mergeBarcodeLabelSettings(this.settings);
      await this.svc.saveSettings(this.storeId, merged);
      this.settings = merged;
      this.toast.show('Settings saved.', 'success');
    } catch (e: any) {
      this.toast.show(e?.message || 'Save failed', 'error');
    } finally {
      this.saving = false;
    }
  }

  // ── Content toggles ──
  getContentEnabled(key: string): boolean { return !!(this.settings as any)[key]; }
  toggleContent(key: string, v: boolean): void { (this.settings as any)[key] = v; this.onSettingChange(); }

  // ── Zoom ──
  zoomIn():  void { if (this.previewScalePct < 250) { this.previewScalePct += 25; this.scheduleRender(); } }
  zoomOut(): void { if (this.previewScalePct > 75)  { this.previewScalePct -= 25; this.scheduleRender(); } }

  onSettingChange(): void { this.scheduleRender(); }

  // ── Column/row override inputs ── (empty string or 0 → set to null = Auto)
  onColumnsChange(val: string | number): void {
    const n = parseInt(String(val), 10);
    this.settings.columnsOverride = Number.isFinite(n) && n >= 1 ? n : null;
    this.onSettingChange();
  }

  onRowsChange(val: string | number): void {
    const n = parseInt(String(val), 10);
    this.settings.rowsOverride = Number.isFinite(n) && n >= 1 ? n : null;
    this.onSettingChange();
  }

  clearColumnsOverride(): void { this.settings.columnsOverride = null; this.onSettingChange(); }
  clearRowsOverride():    void { this.settings.rowsOverride    = null; this.onSettingChange(); }

  // ── Custom page preset ──
  applyPagePreset(widthMm: number, heightMm: number): void {
    this.settings.customPageWidthMm  = widthMm;
    this.settings.customPageHeightMm = heightMm;
    this.onSettingChange();
  }

  isRollPaper(): boolean {
    if (this.settings.pageSize !== 'custom') return false;
    return !this.settings.customPageHeightMm || this.settings.customPageHeightMm === 0;
  }

  // ── Dimension helpers (component-side) ──

  /** Base label dims, orientation applied. */
  getLabelDims(): { w: number; h: number } {
    return resolveEffectiveLabelDims(this.settings);
  }

  getPageDims(): { w: number; h: number } {
    const info = resolvePageDims(this.settings);
    return { w: info.w, h: info.h };
  }

  /** Effective gap in mm (may differ from labelGapMm when autoFitGap is on). */
  getEffectiveGap(): number {
    const dims = this.getLabelDims();
    const page = this.getPageDims();
    const cols = this.getLabelsPerRow();
    return resolveEffectiveGapMm(this.settings, cols, dims, page);
  }

  getPageDimsDisplay(): string {
    if (this.settings.pageSize === 'custom') {
      const w = Number(this.settings.customPageWidthMm)  || 210;
      const h = Number(this.settings.customPageHeightMm) ?? 297;
      return h === 0 ? `${w} mm roll` : `${w}×${h}`;
    }
    return this.settings.pageSize.toUpperCase();
  }

  getLabelsPerRow(): number {
    const dims = this.getLabelDims();
    const page = this.getPageDims();
    return resolveEffectiveCols(this.settings, dims, page);
  }

  getLabelsPerCol(): number {
    const dims     = this.getLabelDims();
    const page     = this.getPageDims();
    const pageInfo = resolvePageDims(this.settings);
    const v = resolveEffectiveRows(this.settings, dims, page, pageInfo.isRoll);
    return v >= 9999 ? 0 : v; // 0 displayed as ∞ in template
  }

  getLabelsPerPage(): number {
    if (this.isRollPaper()) return 0;
    return this.getLabelsPerRow() * this.getLabelsPerCol();
  }

  /** Effective gap display (shown in stats bar). */
  getEffectiveGapDisplay(): string {
    const g = this.getEffectiveGap();
    return +g.toFixed(1) + ' mm';
  }

  private scheduleRender(): void {
    clearTimeout(this.renderTimer);
    this.renderTimer = setTimeout(() => this.zone.run(() => this.renderBarcodes()), 150);
  }

  private async renderBarcodes(): Promise<void> {
    if (!this.settings.showBarcode) { this.cdr.detectChanges(); return; }
    try {
      await this.svc.ensureLib('JsBarcode',
        'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
      const JsBarcode = (window as any).JsBarcode;
      if (!JsBarcode) return;
      this.cdr.detectChanges();
      for (let i = 0; i < this.previewSamples.length; i++) {
        const el = document.getElementById(`prev-bc-${i}`);
        if (!el) continue;
        const val = this.previewSamples[i].barcodeValue || this.previewSamples[i].sku || 'SAMPLE';
        const fmt = this.settings.barcodeFormat || 'CODE128';
        try {
          JsBarcode(el, val, {
            format: fmt, displayValue: false,
            width: 1.2, height: Math.max(18, Math.round(this.getBarcodePreviewPx() * 2.5)),
            margin: 0, textMargin: 0,
          });
        } catch (_) {
          try { JsBarcode(el, 'SAMPLE', { format: 'CODE128', displayValue: false, width: 1.2, height: 40, margin: 0 }); }
          catch (_2) {}
        }
      }
      this.cdr.detectChanges();
    } catch (e) { console.warn('Barcode lib error', e); }
  }

  private px(mm: number): number { return mm * 3.78 * this.previewScale; }

  getBarcodePreviewPx(): number { return Math.max(8, this.px(this.settings.barcodeHeightMm)); }

  getLabelPreviewStyle(): Record<string, string> {
    const d  = this.getLabelDims(); // already orientation-applied
    const bs = this.settings.borderStyle;
    return {
      width:        `${this.px(d.w)}px`,
      height:       `${this.px(d.h)}px`,
      padding:      `${this.px(this.settings.paddingMm)}px`,
      borderRadius: `${this.px(this.settings.cornerRadius)}px`,
      border: bs === 'none' ? 'none' : `1px ${bs} #d1d5db`,
    };
  }

  getNameStyle():   Record<string,string> { return { fontSize:`${this.settings.fontSizeName  * this.previewScale}px`, fontWeight: this.settings.fontWeightName }; }
  getMetaStyle():   Record<string,string> { return { fontSize:`${this.settings.fontSizeMeta  * this.previewScale}px` }; }
  getStoreStyle():  Record<string,string> { return { fontSize:`${(this.settings.fontSizeMeta - 1) * this.previewScale}px` }; }
  getBotStyle():    Record<string,string> { return { fontSize:`${this.settings.fontSizeBot   * this.previewScale}px` }; }
  getPriceStyle():  Record<string,string> { return { fontSize:`${(this.settings.fontSizeBot - 1) * this.previewScale}px` }; }
  getCustomStyle(): Record<string,string> { return { fontSize:`${(this.settings.fontSizeMeta - 1.5) * this.previewScale}px` }; }

  buildMeta(sample: BarcodeLabelPdfItem): string {
    const parts: string[] = [];
    if (this.settings.showColor && sample.color) parts.push(sample.color);
    if (this.settings.showSize && sample.sizeLabel) parts.push(sample.sizeLabel);
    return parts.join(' · ');
  }

  async openPrintPreview(): Promise<void> {
    await this.svc.downloadPdf(
      this.storeId,
      this.previewSamples.map(s => ({ ...s })),
      `label-preview-${new Date().toISOString().slice(0, 10)}.pdf`,
      this.settings
    );
  }
}