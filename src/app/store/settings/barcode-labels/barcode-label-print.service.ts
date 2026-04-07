import { Injectable } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import {
  BarcodeLabelPdfItem,
  BarcodeLabelSettings,
  BarcodeLabelDims,
  DEFAULT_BARCODE_LABEL_SETTINGS,
  mergeBarcodeLabelSettings,
  labelDimsForSize,
} from './barcode-label.types';

@Injectable({ providedIn: 'root' })
export class BarcodeLabelPrintService {
  constructor(private firestore: Firestore) {}

  private docRef(storeId: string) {
    return doc(this.firestore, `stores/${storeId}/settings/barcode-labels`);
  }

  async getSettings(storeId: string): Promise<BarcodeLabelSettings> {
    try {
      const snap = await getDoc(this.docRef(storeId));
      if (!snap.exists()) return { ...DEFAULT_BARCODE_LABEL_SETTINGS };
      return mergeBarcodeLabelSettings(snap.data() as any);
    } catch {
      return { ...DEFAULT_BARCODE_LABEL_SETTINGS };
    }
  }

  async saveSettings(storeId: string, settings: BarcodeLabelSettings): Promise<void> {
    await setDoc(this.docRef(storeId), { ...settings, updatedAt: new Date() } as any, { merge: true });
  }

  ensureLib(globalName: string, src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if ((window as any)[globalName]) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  private fitTextWidth(doc: any, text: string, maxWidth: number): string {
    if (!text) return '';
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t) > maxWidth) {
      t = t.slice(0, -2) + '…';
    }
    return t;
  }

  private drawLabelCell(
    doc: any,
    x: number,
    y: number,
    dims: BarcodeLabelDims,
    it: BarcodeLabelPdfItem,
    s: BarcodeLabelSettings,
    canvas: HTMLCanvasElement
  ): void {
    const lw = dims.w;
    const lh = dims.h;
    doc.setDrawColor(225);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, lw, lh, 2, 2);
    const padX = 1.2;
    const padTop = 1.2;
    const padBottom = 1.2;
    const maxW = lw - padX * 2;
    const hasPrice = s.showPrice && it.price != null && !Number.isNaN(Number(it.price)) && Number(it.price) > 0;

    const nameLineH = 2.6;
    const metaLineH = 2.2;
    const skuLineH = s.showSku ? 2.8 : 0;
    const priceLineH = hasPrice ? 2.4 : 0;
    const bottomBlockH = skuLineH + priceLineH + (skuLineH > 0 || priceLineH > 0 ? 0.4 : 0);

    let topUsed = 0;
    let textY = y + padTop + 1.7;
    if (s.showProductName && it.productName) {
      doc.setFontSize(dims.fName);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30);
      const t = this.fitTextWidth(doc, it.productName, maxW);
      doc.text(t, x + lw / 2, textY, { align: 'center' });
      topUsed += nameLineH;
      textY += nameLineH;
    }

    const metaParts: string[] = [];
    if (s.showColor && it.color) metaParts.push(it.color);
    if (s.showSize && it.sizeLabel) metaParts.push(it.sizeLabel);
    if (metaParts.length) {
      doc.setFontSize(dims.fMeta);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(60);
      const meta = this.fitTextWidth(doc, metaParts.join(' · '), maxW);
      doc.text(meta, x + lw / 2, textY, { align: 'center' });
      topUsed += metaLineH;
    }

    const barcodeTop = y + padTop + topUsed + 0.3;
    const barcodeBottom = y + lh - padBottom - bottomBlockH - 0.2;
    const barcodeZoneH = Math.max(0, barcodeBottom - barcodeTop);
    const barcodeDrawHeight = Math.max(0, Math.min(dims.barH, barcodeZoneH));

    if (s.showBarcode && barcodeDrawHeight >= 4) {
      try {
        const barcodeText = it.barcodeValue || it.sku || 'N/A';
        (window as any).JsBarcode(canvas, barcodeText, {
          format: 'CODE128',
          displayValue: false,
          width: 1.2,
          height: Math.max(18, Math.round(barcodeDrawHeight * 5)),
          margin: 0,
          textMargin: 0,
        });
        const data = canvas.toDataURL('image/png');
        const drawY = barcodeTop + (barcodeZoneH - barcodeDrawHeight) / 2;
        doc.addImage(data, 'PNG', x + padX, drawY, lw - padX * 2, barcodeDrawHeight, undefined, 'FAST');
      } catch (e) {
        console.warn('Barcode fail', it.sku, e);
      }
    }

    let bottomY = y + lh - padBottom - priceLineH;
    if (s.showSku) {
      doc.setFontSize(dims.fBot);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20);
      const skuTxt = this.fitTextWidth(doc, it.sku || '', maxW);
      doc.text(skuTxt, x + lw / 2, bottomY - (hasPrice ? 0.6 : 0), { align: 'center' });
    }

    const priceNum = typeof it.price === 'number' ? it.price : undefined;
    if (hasPrice && priceNum !== undefined) {
      const priceTxt = `₹${priceNum.toFixed(2)}`;
      doc.setFontSize(dims.fBot - 1);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(55);
      doc.text(priceTxt, x + lw / 2, y + lh - padBottom, { align: 'center' });
    }
  }

  /**
   * Renders barcode label PDF using store settings (loads settings when `settings` omitted).
   */
  async downloadPdf(
    storeId: string,
    items: BarcodeLabelPdfItem[],
    fileName: string,
    settings?: BarcodeLabelSettings
  ): Promise<void> {
    const s = settings ?? (await this.getSettings(storeId));
    await this.ensureLib('JsBarcode', 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
    await this.ensureLib('jspdf', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
    const { jsPDF } = (window as any).jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const dims = labelDimsForSize(s.labelSize);

    const page = { w: 210, h: 297, margin: 6, gap: 3 };
    const innerW = page.w - page.margin * 2;
    const cols = Math.max(1, Math.floor((innerW + page.gap) / (dims.w + page.gap)));
    const xStart = page.margin;
    let x = xStart;
    let y = page.margin;
    const canvas = document.createElement('canvas');
    let col = 0;

    for (let i = 0; i < items.length; i++) {
      if (y + dims.h + page.margin > page.h) {
        doc.addPage();
        y = page.margin;
        x = xStart;
        col = 0;
      }
      this.drawLabelCell(doc, x, y, dims, items[i], s, canvas);
      col++;
      if (col >= cols) {
        col = 0;
        x = xStart;
        y += dims.h + page.gap;
      } else {
        x += dims.w + page.gap;
      }
    }
    doc.save(fileName);
  }

  private escapeHtml(s: any): string {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Print dialog with same layout flags as PDF (approximate).
   */
  openPrintWindow(items: BarcodeLabelPdfItem[], settings: BarcodeLabelSettings): void {
    const w = window.open('', '_blank', 'noopener,noreferrer,width=1080,height=800');
    if (!w) return;
    const dims = labelDimsForSize(settings.labelSize);
    const mm = (n: number) => Math.round(n * 3.78);
    const barcodeHeightPx =
      settings.labelSize === 'large' ? 82 : settings.labelSize === 'medium' ? 64 : 46;

    const nameBlock = (it: BarcodeLabelPdfItem, i: number) => {
      if (!settings.showProductName || !it.productName) return '';
      return `<div class="name">${this.escapeHtml(it.productName)}</div>`;
    };
    const metaBlock = (it: BarcodeLabelPdfItem) => {
      const p: string[] = [];
      if (settings.showColor && it.color) p.push(this.escapeHtml(it.color));
      if (settings.showSize && it.sizeLabel) p.push(this.escapeHtml(it.sizeLabel));
      if (!p.length) return '';
      return `<div class="meta">${p.join(' · ')}</div>`;
    };
    const barcodeBlock = (i: number) =>
      settings.showBarcode
        ? `<div class="barcode-wrap"><svg id="bc_${i}" class="barcode"></svg></div>`
        : '';
    const skuBlock = (it: BarcodeLabelPdfItem) =>
      settings.showSku ? `<div class="sku">${this.escapeHtml(it.sku)}</div>` : '';
    const priceBlock = (it: BarcodeLabelPdfItem) => {
      const n = typeof it.price === 'number' ? it.price : undefined;
      if (!settings.showPrice || n === undefined || n <= 0) return '';
      return `<div class="price">₹${n.toFixed(2)}</div>`;
    };

    const styles = `
      <style>
        @page { margin: 6mm; }
        body { font-family: ui-sans-serif, system-ui, sans-serif; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(${mm(dims.w)}px, 1fr)); gap: 8px; }
        .label { width: ${mm(dims.w)}px; height: ${mm(dims.h)}px; border: 1px solid #e5e7eb; border-radius: 6px;
          padding: 4px 6px; box-sizing: border-box; overflow: hidden;
          display: grid; grid-template-rows: auto auto 1fr auto auto; align-items: start; }
        .name { font-size: ${dims.fName}px; font-weight: 700; color: #111; text-align: center; line-height: 1.1;
          max-height: 2.2em; overflow: hidden; margin-bottom: 2px; }
        .meta { font-size: ${dims.fMeta}px; color: #444; text-align: center; margin-bottom: 2px; line-height: 1.1; max-height: 2.2em; overflow: hidden; }
        .barcode-wrap { display: flex; align-items: center; justify-content: center; min-height: 16px; overflow: hidden; }
        .barcode { width: 100%; max-height: 100%; display: block; }
        .sku { font-size: ${dims.fBot}px; font-weight: 700; color: #111827; text-align: center; line-height: 1.1; margin-top: 2px; }
        .price { font-size: ${dims.fBot - 1}px; color: #374151; text-align: center; line-height: 1.1; margin-top: 1px; }
        @media print { .label { border: 0; } body { margin: 0; } }
      </style>`;

    const labelHtml = items
      .map((it, i) => {
        return `
        <div class="label">
          ${nameBlock(it, i)}
          ${metaBlock(it)}
          ${barcodeBlock(i)}
          ${skuBlock(it)}
          ${priceBlock(it)}
        </div>`;
      })
      .join('');

    const barcodeValuesJson = JSON.stringify(items.map((it) => it.barcodeValue || it.sku));

    w.document.open();
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Labels</title>
      ${styles}
      <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
      </head><body>
      <div class="grid">${labelHtml}</div>
      <script>
        (function(){
          function draw(){
            var values = ${barcodeValuesJson};
            for (var i=0;i<values.length;i++){
              var el = document.getElementById('bc_'+i);
              if (!el) continue;
              try {
                JsBarcode(el, values[i], {
                  format:'CODE128',
                  width: 1.2,
                  height: ${barcodeHeightPx},
                  displayValue:false,
                  margin:0,
                  textMargin:0
                });
              } catch(e){}
            }
            setTimeout(function(){ window.print(); }, 300);
          }
          if (window.JsBarcode) draw(); else window.addEventListener('load', draw);
        })();
      </script>
      </body></html>`);
    w.document.close();
  }
}
