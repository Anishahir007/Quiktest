import { Injectable } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import {
  BarcodeLabelPdfItem,
  BarcodeLabelSettings,
  BarcodeLabelDims,
  DEFAULT_BARCODE_LABEL_SETTINGS,
  mergeBarcodeLabelSettings,
  resolveEffectiveLabelDims,
  resolvePageDims,
  resolveEffectiveCols,
  resolveEffectiveRows,
  resolveEffectiveGapMm,
  resolveCenterOffsetMm,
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

  async saveSettings(storeId: string, s: BarcodeLabelSettings): Promise<void> {
    await setDoc(this.docRef(storeId), { ...s, updatedAt: new Date() } as any, { merge: true });
  }

  ensureLib(globalName: string, src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if ((window as any)[globalName]) return resolve();
      const el = document.createElement('script');
      el.src = src; el.async = true;
      el.onload  = () => resolve();
      el.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(el);
    });
  }

  private fitText(doc: any, text: string, maxW: number): string {
    if (!text) return '';
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t) > maxW) t = t.slice(0, -2) + '…';
    return t;
  }

  private safeBarcodeValue(raw: string, fmt: string): string {
    const val = (raw || 'SAMPLE').trim();
    if (fmt === 'EAN13') {
      const digits = val.replace(/\D/g, '');
      if (digits.length === 13) return digits;
      if (digits.length >  13)  return digits.slice(0, 13);
      return digits.padStart(13, '0');
    }
    if (fmt === 'CODE39') return val.toUpperCase().replace(/[^A-Z0-9 \-\.\$\/\+\%]/g, '');
    return val;
  }

  private drawLabel(
    doc: any, x: number, y: number,
    dims: BarcodeLabelDims,
    item: BarcodeLabelPdfItem,
    s: BarcodeLabelSettings,
    canvas: HTMLCanvasElement
  ): void {
    const W   = dims.w;
    const H   = dims.h;
    const pad = s.paddingMm ?? 1.2;
    const maxW = W - pad * 2;

    if (s.borderStyle !== 'none') {
      doc.setDrawColor(210, 210, 210);
      doc.setLineWidth(0.2);
      if      (s.borderStyle === 'dashed') doc.setLineDash([1.2, 0.8], 0);
      else if (s.borderStyle === 'dotted') doc.setLineDash([0.4, 0.8], 0);
      else                                  doc.setLineDash([], 0);
      const r = Math.min(s.cornerRadius ?? 2, W / 4, H / 4);
      if (r > 0) doc.roundedRect(x, y, W, H, r, r);
      else        doc.rect(x, y, W, H);
      doc.setLineDash([], 0);
    }

    if (s.showCuttingGuides) {
      doc.setDrawColor(220);
      doc.setLineWidth(0.1);
      doc.setLineDash([0.5, 1], 0);
      const ext = 1.5;
      doc.line(x - ext, y,       x,           y      );
      doc.line(x,        y - ext, x,           y      );
      doc.line(x + W,    y - ext, x + W,       y      );
      doc.line(x + W,    y,       x + W + ext, y      );
      doc.line(x - ext,  y + H,   x,           y + H  );
      doc.line(x + W,    y + H,   x + W + ext, y + H  );
      doc.setLineDash([], 0);
    }

    const fName = s.fontSizeName ?? dims.fName;
    const fMeta = s.fontSizeMeta ?? dims.fMeta;
    const fBot  = s.fontSizeBot  ?? dims.fBot;
    const fwN   = (s.fontWeightName === 'normal') ? 'normal' : 'bold';

    const LH_NAME  = fName * 0.55;
    const LH_STORE = (fMeta - 1) * 0.55;
    const LH_META  = fMeta * 0.55;
    const LH_SKU   = fBot  * 0.55;
    const LH_PRICE = (fBot - 1) * 0.55;
    const LH_CUST  = (fMeta - 1.5) * 0.55;

    let topUsed = 0;
    let textY   = y + pad + fName * 0.38;

    const drawText = (size: number, weight: string, color: number, txt: string) => {
      doc.setFontSize(size);
      doc.setFont('helvetica', weight);
      doc.setTextColor(color);
      doc.text(this.fitText(doc, txt, maxW), x + W / 2, textY, { align: 'center' });
    };

    if (s.showProductName && item.productName) {
      drawText(fName, fwN, 20, item.productName);
      topUsed += LH_NAME + 0.3; textY += LH_NAME + 0.3;
    }
    if (s.showStoreName && s.customStoreName) {
      drawText(fMeta - 1, 'normal', 160, s.customStoreName);
      topUsed += LH_STORE + 0.2; textY += LH_STORE + 0.2;
    }
    const metaParts: string[] = [];
    if (s.showColor && item.color)     metaParts.push(item.color);
    if (s.showSize  && item.sizeLabel) metaParts.push(item.sizeLabel);
    if (metaParts.length) {
      drawText(fMeta, 'normal', 70, metaParts.join(' · '));
      topUsed += LH_META + 0.2; textY += LH_META + 0.2;
    }

    const hasPrice = s.showPrice && item.price != null && Number(item.price) > 0;
    const hasCust  = s.showCustomText && !!s.customText;
    const botH = (s.showSku ? LH_SKU + 0.3 : 0)
               + (hasPrice  ? LH_PRICE + 0.2 : 0)
               + (hasCust   ? LH_CUST  + 0.2 : 0);

    const barTop    = y + pad + topUsed + 0.4;
    const barBottom = y + H - pad - botH - 0.3;
    const zoneH     = Math.max(0, barBottom - barTop);
    const drawH     = Math.min(s.barcodeHeightMm ?? dims.barH, zoneH);

    if (s.showBarcode && drawH >= 3) {
      try {
        const raw  = item.barcodeValue || item.sku || 'SAMPLE';
        const fmt  = s.barcodeFormat ?? 'CODE128';
        const safe = this.safeBarcodeValue(raw, fmt);
        (window as any).JsBarcode(canvas, safe, {
          format: fmt, displayValue: false,
          width: 1.2, height: Math.max(16, Math.round(drawH * 5)), margin: 0, textMargin: 0,
        });
        const imgData = canvas.toDataURL('image/png');
        const drawY   = barTop + (zoneH - drawH) / 2;
        doc.addImage(imgData, 'PNG', x + pad, drawY, W - pad * 2, drawH, undefined, 'FAST');
      } catch (e) { console.warn('Barcode draw error', item.sku, e); }
    }

    let botY = y + H - pad - (hasCust ? LH_CUST : 0);
    if (hasCust) {
      doc.setFontSize(fMeta - 1.5); doc.setFont('helvetica', 'italic'); doc.setTextColor(160);
      doc.text(this.fitText(doc, s.customText, maxW), x + W / 2, botY, { align: 'center' });
      botY -= LH_CUST + 0.2;
    }
    if (hasPrice) {
      doc.setFontSize(fBot - 1); doc.setFont('helvetica', 'normal'); doc.setTextColor(80);
      doc.text(`₹${Number(item.price).toFixed(2)}`, x + W / 2, botY, { align: 'center' });
      botY -= LH_PRICE + 0.2;
    }
    if (s.showSku) {
      doc.setFontSize(fBot); doc.setFont('helvetica', 'bold'); doc.setTextColor(20);
      doc.text(this.fitText(doc, item.sku || '', maxW), x + W / 2, botY, { align: 'center' });
    }
  }

  async downloadPdf(
    storeId: string,
    items: BarcodeLabelPdfItem[],
    fileName: string,
    settings?: BarcodeLabelSettings
  ): Promise<void> {
    const s = settings ?? (await this.getSettings(storeId));
    await this.ensureLib('JsBarcode', 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
    await this.ensureLib('jspdf',     'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
    const { jsPDF } = (window as any).jspdf;

    // Resolve all layout parameters
    const dims     = resolveEffectiveLabelDims(s);
    const pageInfo = resolvePageDims(s);
    const margin   = s.pageMarginMm ?? 6;
    const cols     = resolveEffectiveCols(s, dims, pageInfo);
    const gap      = resolveEffectiveGapMm(s, cols, dims, pageInfo);
    const rows     = resolveEffectiveRows(s, dims, pageInfo, pageInfo.isRoll);
    const offset   = resolveCenterOffsetMm(s, cols, rows, dims, gap, pageInfo, pageInfo.isRoll);

    let pdf: any;
    const canvas = document.createElement('canvas');

    if (pageInfo.isRoll) {
      const actualRows = Math.ceil(items.length / cols);
      const rollH = offset.y + margin + actualRows * dims.h + Math.max(0, actualRows - 1) * gap + margin;
      pdf = new jsPDF({ unit: 'mm', format: [pageInfo.w, Math.max(dims.h + margin * 2, rollH)], compress: true });

      let col = 0, row = 0;
      for (let i = 0; i < items.length; i++) {
        const x = margin + offset.x + col * (dims.w + gap);
        const y = margin + offset.y + row * (dims.h + gap);
        this.drawLabel(pdf, x, y, dims, items[i], s, canvas);
        col++;
        if (col >= cols) { col = 0; row++; }
      }
    } else {
      pdf = new jsPDF({ unit: 'mm', format: [pageInfo.w, pageInfo.h], compress: true });
      let col = 0, row = 0;
      for (let i = 0; i < items.length; i++) {
        if (row >= rows) { pdf.addPage(); col = 0; row = 0; }
        const x = margin + offset.x + col * (dims.w + gap);
        const y = margin + offset.y + row * (dims.h + gap);
        this.drawLabel(pdf, x, y, dims, items[i], s, canvas);
        col++;
        if (col >= cols) { col = 0; row++; }
      }
    }

    pdf.save(fileName);
  }

  private esc(v: any): string {
    return String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  openPrintWindow(items: BarcodeLabelPdfItem[], s: BarcodeLabelSettings): void {
    const w = window.open('', '_blank', 'noopener,noreferrer,width=1080,height=800');
    if (!w) return;

    const dims     = resolveEffectiveLabelDims(s);
    const pageInfo = resolvePageDims(s);
    const margin   = s.pageMarginMm ?? 6;
    const cols     = resolveEffectiveCols(s, dims, pageInfo);
    const gap      = resolveEffectiveGapMm(s, cols, dims, pageInfo);
    const rows     = resolveEffectiveRows(s, dims, pageInfo, pageInfo.isRoll);
    const offset   = resolveCenterOffsetMm(s, cols, rows, dims, gap, pageInfo, pageInfo.isRoll);

    const mm    = (n: number) => +(n * 3.78).toFixed(1);
    const barPx = mm(s.barcodeHeightMm ?? dims.barH);
    const fName = s.fontSizeName ?? dims.fName;
    const fMeta = s.fontSizeMeta ?? dims.fMeta;
    const fBot  = s.fontSizeBot  ?? dims.fBot;
    const fwN   = s.fontWeightName ?? 'bold';
    const border = s.borderStyle === 'none' ? 'none' : `1px ${s.borderStyle} #ddd`;
    const rad    = mm(s.cornerRadius ?? 2);
    const pad    = mm(s.paddingMm    ?? 1.2);

    const atPageSize = pageInfo.isRoll
      ? `${pageInfo.w}mm auto`
      : `${pageInfo.w}mm ${pageInfo.h}mm`;

    // When centering is active, pad the grid wrapper with the offset
    const gridPaddingTop  = mm(offset.y);
    const gridPaddingLeft = mm(offset.x);

    const barcodeValues = JSON.stringify(
      items.map(it => this.safeBarcodeValue(
        it.barcodeValue || it.sku || 'SAMPLE',
        s.barcodeFormat ?? 'CODE128'
      ))
    );
    const fmt = s.barcodeFormat ?? 'CODE128';

    const labelHtml = items.map((it, i) => {
      const name  = s.showProductName && it.productName ? `<div class="n">${this.esc(it.productName)}</div>` : '';
      const store = s.showStoreName && s.customStoreName ? `<div class="st">${this.esc(s.customStoreName)}</div>` : '';
      const mp: string[] = [];
      if (s.showColor && it.color)     mp.push(this.esc(it.color));
      if (s.showSize  && it.sizeLabel) mp.push(this.esc(it.sizeLabel));
      const meta  = mp.length ? `<div class="m">${mp.join(' · ')}</div>` : '';
      const bar   = s.showBarcode ? `<div class="bw"><svg id="b${i}"></svg></div>` : '';
      const sku   = s.showSku   ? `<div class="sk">${this.esc(it.sku)}</div>` : '';
      const price = s.showPrice && it.price && it.price > 0 ? `<div class="pr">₹${Number(it.price).toFixed(2)}</div>` : '';
      const cust  = s.showCustomText && s.customText ? `<div class="ct">${this.esc(s.customText)}</div>` : '';
      return `<div class="l">${name}${store}${meta}${bar}${sku}${price}${cust}</div>`;
    }).join('');

    const gridHeight = pageInfo.isRoll ? '' : `max-height:${mm(pageInfo.h - margin * 2)}px;`;

    w.document.open();
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Labels</title>
<style>
@page{size:${atPageSize};margin:${margin}mm}
body{font-family:system-ui,sans-serif;margin:0}
.wrap{padding-top:${gridPaddingTop}px;padding-left:${gridPaddingLeft}px}
.g{display:grid;grid-template-columns:repeat(${cols},${mm(dims.w)}px);gap:${mm(gap)}px;${gridHeight}overflow:hidden}
.l{width:${mm(dims.w)}px;height:${mm(dims.h)}px;border:${border};border-radius:${rad}px;
   padding:${pad}px;box-sizing:border-box;overflow:hidden;
   display:flex;flex-direction:column;align-items:center;justify-content:space-between;
   page-break-inside:avoid;break-inside:avoid}
.n{font-size:${fName}px;font-weight:${fwN};color:#111;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100%}
.st{font-size:${fMeta-1}px;color:#aaa;text-align:center;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m{font-size:${fMeta}px;color:#555;text-align:center;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bw{width:100%;flex:1;display:flex;align-items:center;justify-content:center;overflow:hidden;min-height:${barPx}px}
.bw svg{width:100%;height:${barPx}px;display:block}
.sk{font-size:${fBot}px;font-weight:700;color:#111;text-align:center;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pr{font-size:${fBot-1}px;color:#555;text-align:center;width:100%}
.ct{font-size:${fMeta-1.5}px;color:#aaa;font-style:italic;text-align:center;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media print{body{margin:0}}
</style>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
</head><body>
<div class="wrap"><div class="g">${labelHtml}</div></div>
<script>
(function(){
  var vals=${barcodeValues};
  function draw(){
    for(var i=0;i<vals.length;i++){
      var el=document.getElementById('b'+i);if(!el)continue;
      try{JsBarcode(el,vals[i],{format:'${fmt}',displayValue:false,width:1.2,height:${barPx},margin:0,textMargin:0});}
      catch(e){try{JsBarcode(el,'SAMPLE',{format:'CODE128',displayValue:false,width:1.2,height:${barPx},margin:0});}catch(_){}}
    }
    setTimeout(function(){window.print();},400);
  }
  if(window.JsBarcode)draw();else window.addEventListener('load',draw);
})();
</script></body></html>`);
    w.document.close();
  }
}