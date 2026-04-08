import { Injectable } from "@angular/core";
import { Firestore } from "@angular/fire/firestore";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export interface PurchaseInvoiceData {
  purchaseId: string;
  invoiceNo?: string;
  invoiceDate: Date;
  deliveryDate?: Date;
  expectedDeliveryDate?: Date;
  /** Notes / terms shown on PO */
  notes?: string;
  vendor: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    gstin?: string;
    state?: string;
    stateCode?: string;
  };
  agent?: {
    name: string;
  };
  items: Array<{
    name: string;
    sku?: string;
    size?: string;
    quantity: number;
    unitPrice: number;
    total: number;
    /** First product photo URL for PDF thumbnail */
    imageUrl?: string;
  }>;
  /** When set, PO table uses size matrix (rows aggregated by product + variant + color) */
  purchaseLines?: Array<{
    productId?: string;
    variantId?: string;
    productName: string;
    sku?: string;
    colorName?: string;
    unitCost: number;
    sizeQuantities: { label: string; qty: number }[];
    lineTotal?: number;
    imageUrl?: string;
  }>;
  subtotal: number;
  shipping: number;
  other: number;
  discount: number;
  total: number;
  paidAmount?: number;
  balancePending?: number;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeLogo?: string;
  storeGstin?: string;
  storeState?: string;
  storeStateCode?: string;
  companyPan?: string;
  companyCin?: string;
  brandName?: string;
  supplierRef?: string;
  otherReference?: string;
  despatchThrough?: string;
  destination?: string;
  poClosingDate?: Date;
  termsOfDelivery?: string;
  transportNotice?: string;
  tax?: { cgst?: number; sgst?: number; igst?: number; total?: number };
}

const SIZE_ORDER = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "4XL",
  "5XL",
  "6XL",
  "7XL",
  "8XL",
  "9XL",
  "10XL",
  "FS",
  "FREE SIZE",
  "OS",
  "STD",
];

@Injectable({ providedIn: "root" })
export class PurchaseInvoiceService {
  constructor(private firestore?: Firestore) {}

  async downloadPurchaseInvoice(
    data: PurchaseInvoiceData,
    storeId: string
  ): Promise<void> {
    const dataForPdf = await this.preparePurchaseOrderData(data);
    const template = this.getPurchaseOrderTemplate(dataForPdf);
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "794px";
    tempDiv.style.padding = "16px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await this.waitForImagesInNode(tempDiv);
      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
      });
      const pdf = new jsPDF("p", "mm", "a4");
      const imgData = canvas.toDataURL("image/png");
      const pageHeightMm = pdf.internal.pageSize.getHeight();
      const pageWidthMm = pdf.internal.pageSize.getWidth();
      const imgHeightMm = (canvas.height * pageWidthMm) / canvas.width;
      const totalPages = Math.ceil(imgHeightMm / pageHeightMm);
      for (let i = 0; i < totalPages; i++) {
        if (i > 0) pdf.addPage();
        pdf.addImage(
          imgData,
          "PNG",
          0,
          -(i * pageHeightMm),
          pageWidthMm,
          imgHeightMm,
          "",
          "FAST"
        );
      }
      const fileName = `Purchase-Order-${data.invoiceNo || data.purchaseId}-${Date.now()}.pdf`;
      pdf.save(fileName);
    } catch (error) {
      console.error("Error generating PDF:", error);
      throw error;
    } finally {
      if (document.body.contains(tempDiv)) {
        document.body.removeChild(tempDiv);
      }
    }
  }

  async generatePurchaseInvoiceBlob(
    data: PurchaseInvoiceData,
    storeId: string
  ): Promise<Blob> {
    const dataForPdf = this.preparePurchaseOrderData(data);
    const template = this.getPurchaseOrderTemplate(dataForPdf);
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "794px";
    tempDiv.style.padding = "16px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await this.waitForImagesInNode(tempDiv);
      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
      });
      const pdf = new jsPDF("p", "mm", "a4");
      const imgData = canvas.toDataURL("image/png");
      const pageHeightMm = pdf.internal.pageSize.getHeight();
      const pageWidthMm = pdf.internal.pageSize.getWidth();
      const imgHeightMm = (canvas.height * pageWidthMm) / canvas.width;
      const totalPages = Math.ceil(imgHeightMm / pageHeightMm);
      for (let i = 0; i < totalPages; i++) {
        if (i > 0) pdf.addPage();
        pdf.addImage(
          imgData,
          "PNG",
          0,
          -(i * pageHeightMm),
          pageWidthMm,
          imgHeightMm,
          "",
          "FAST"
        );
      }
      return pdf.output("blob");
    } finally {
      if (document.body.contains(tempDiv)) {
        document.body.removeChild(tempDiv);
      }
    }
  }

  /** Ensures remote thumbnails are painted before html2canvas runs. */
  private waitForImagesInNode(root: HTMLElement): Promise<void> {
    const imgs = Array.from(root.querySelectorAll("img"));
    if (!imgs.length) return Promise.resolve();
    return Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            const done = () => resolve();
            if (img.complete && img.naturalHeight > 0) {
              done();
              return;
            }
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
            setTimeout(done, 10000);
          })
      )
    ).then(() => undefined);
  }

  private esc(s: unknown): string {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** Multi-line text for PDF: escape each line, join with &lt;br/&gt; */
  private escLinesHtml(s: unknown): string {
    return String(s ?? "")
      .split(/\r?\n/)
      .map((line) => this.esc(line))
      .join("<br/>");
  }

  private formatDateShort(d: Date): string {
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    });
  }

  private sortSizeLabels(labels: string[]): string[] {
    const rank = (l: string) => {
      const u = l.trim().toUpperCase();
      const i = SIZE_ORDER.indexOf(u);
      if (i >= 0) return i;
      const num = parseInt(u, 10);
      if (!isNaN(num) && String(num) === u.trim()) return 200 + num;
      return 500 + u.charCodeAt(0);
    };
    return [...new Set(labels.map((x) => x.trim()).filter(Boolean))].sort(
      (a, b) => rank(a) - rank(b) || a.localeCompare(b)
    );
  }

  /** Same label key for merging rows and table cells (e.g. "m" → "M", "2xl" → "2XL") */
  private normalizeSizeLabelForMatrix(label: unknown): string {
    const s = String(label ?? "").trim();
    if (!s) return "";
    return s.toUpperCase().replace(/\s+/g, " ").trim();
  }

  private purchaseLineGroupKey(
    ln: NonNullable<PurchaseInvoiceData["purchaseLines"]>[number]
  ): string {
    const pid = String(ln.productId || "").trim();
    const vid = String(ln.variantId || "").trim();
    const color = String(ln.colorName || "").trim().toLowerCase();
    if (pid) return `${pid}::${vid}::${color}`;
    const sku = String(ln.sku || "").trim().toLowerCase();
    return `${sku}::${color}`;
  }

  private sumSqQty(
    sqs: { label: string; qty: number }[] | undefined
  ): number {
    return (sqs || []).reduce((a, s) => a + (Number(s.qty) || 0), 0);
  }

  /**
   * Merges multiple saved lines for the same product+color (e.g. one row per size)
   * into a single PO row with a full size matrix and total qty.
   */
  private aggregatePurchaseLines(
    lines: NonNullable<PurchaseInvoiceData["purchaseLines"]>
  ): NonNullable<PurchaseInvoiceData["purchaseLines"]> {
    type PL = NonNullable<PurchaseInvoiceData["purchaseLines"]>[number];
    const buckets = new Map<string, PL[]>();
    for (const ln of lines) {
      const k = this.purchaseLineGroupKey(ln);
      const arr = buckets.get(k) || [];
      arr.push(ln);
      buckets.set(k, arr);
    }
    const merged: PL[] = [];
    for (const arr of buckets.values()) {
      if (arr.length === 1) {
        merged.push(this.mergeSizeQuantitiesSingle(arr[0]));
        continue;
      }
      const sizes = new Map<string, number>();
      let lineTotalSum = 0;
      const first = arr[0];
      for (const ln of arr) {
        for (const sq of ln.sizeQuantities || []) {
          const lb = this.normalizeSizeLabelForMatrix(sq.label);
          if (!lb) continue;
          sizes.set(lb, (sizes.get(lb) || 0) + (Number(sq.qty) || 0));
        }
        const lt =
          typeof ln.lineTotal === "number" && !Number.isNaN(ln.lineTotal)
            ? ln.lineTotal
            : (Number(ln.unitCost) || 0) * this.sumSqQty(ln.sizeQuantities);
        lineTotalSum += lt;
      }
      const sizeQuantities = Array.from(sizes.entries()).map(([label, qty]) => ({
        label,
        qty,
      }));
      const qty = this.sumSqQty(sizeQuantities);
      const unitCost =
        qty > 0 ? lineTotalSum / qty : Number(first.unitCost) || 0;
      const imageUrl =
        arr.map((l) => l.imageUrl).find((u) => String(u || "").trim()) ||
        first.imageUrl;
      merged.push({
        ...first,
        imageUrl,
        sizeQuantities,
        lineTotal: lineTotalSum,
        unitCost,
      });
    }
    return merged;
  }

  private mergeSizeQuantitiesSingle(
    ln: NonNullable<PurchaseInvoiceData["purchaseLines"]>[number]
  ): NonNullable<PurchaseInvoiceData["purchaseLines"]>[number] {
    const sizes = new Map<string, number>();
    for (const sq of ln.sizeQuantities || []) {
      const lb = this.normalizeSizeLabelForMatrix(sq.label);
      if (!lb) continue;
      sizes.set(lb, (sizes.get(lb) || 0) + (Number(sq.qty) || 0));
    }
    const sizeQuantities = Array.from(sizes.entries()).map(([label, qty]) => ({
      label,
      qty,
    }));
    const qty = this.sumSqQty(sizeQuantities);
    const rate = Number(ln.unitCost) || 0;
    const lineTotal =
      typeof ln.lineTotal === "number" && !Number.isNaN(ln.lineTotal) && ln.lineTotal > 0
        ? ln.lineTotal
        : qty * rate;
    return { ...ln, sizeQuantities, lineTotal, unitCost: rate };
  }

  private preparePurchaseOrderData(data: PurchaseInvoiceData): PurchaseInvoiceData {
    const pl = data.purchaseLines;
    if (!pl?.length) return data;
    return { ...data, purchaseLines: this.aggregatePurchaseLines(pl) };
  }

  private collectSizeColumns(data: PurchaseInvoiceData): string[] {
    if (data.purchaseLines?.length) {
      const set = new Set<string>();
      for (const ln of data.purchaseLines) {
        for (const sq of ln.sizeQuantities || []) {
          const lb = this.normalizeSizeLabelForMatrix(sq.label);
          if (lb) set.add(lb);
        }
      }
      const arr = this.sortSizeLabels([...set]);
      return arr.length ? arr : ["—"];
    }
    const set = new Set<string>();
    for (const it of data.items || []) {
      if (it.size) set.add(String(it.size).trim());
    }
    const arr = this.sortSizeLabels([...set]);
    return arr.length ? arr : ["Qty"];
  }

  private rupeesToWords(n: number): string {
    const num = Math.floor(Math.abs(n));
    if (num === 0) return "Zero";
    const below20 = [
      "",
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
      "Seven",
      "Eight",
      "Nine",
      "Ten",
      "Eleven",
      "Twelve",
      "Thirteen",
      "Fourteen",
      "Fifteen",
      "Sixteen",
      "Seventeen",
      "Eighteen",
      "Nineteen",
    ];
    const tens = [
      "",
      "",
      "Twenty",
      "Thirty",
      "Forty",
      "Fifty",
      "Sixty",
      "Seventy",
      "Eighty",
      "Ninety",
    ];
    const two = (x: number): string => {
      if (x < 20) return below20[x];
      return tens[Math.floor(x / 10)] + (x % 10 ? " " + below20[x % 10] : "");
    };
    const three = (x: number): string => {
      if (x < 100) return two(x);
      const h = Math.floor(x / 100);
      const r = x % 100;
      return below20[h] + " Hundred" + (r ? " " + two(r) : "");
    };
    let rest = num;
    const crore = Math.floor(rest / 10000000);
    rest %= 10000000;
    const lakh = Math.floor(rest / 100000);
    rest %= 100000;
    const thousand = Math.floor(rest / 1000);
    rest %= 1000;
    const parts: string[] = [];
    if (crore) parts.push(three(crore) + " Crore");
    if (lakh) parts.push(three(lakh) + " Lakh");
    if (thousand) parts.push(three(thousand) + " Thousand");
    if (rest) parts.push(three(rest));
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  private amountInWordsINR(total: number): string {
    const rupees = Math.floor(total);
    const paise = Math.round((total - rupees) * 100);
    let w = "INR " + this.rupeesToWords(rupees) + " Rupees";
    if (paise > 0) w += " and " + this.rupeesToWords(paise) + " Paise";
    return w + " Only";
  }

  private getPurchaseOrderTemplate(data: PurchaseInvoiceData): string {
    const formatCurrency = (amount: number) => `₹${amount.toFixed(2)}`;
    const brand =
      data.brandName ||
      data.storeName ||
      "—";
    const transport =
      data.transportNotice ||
      "Transportation charges will be paid by the supplier only";
    const sizeCols = this.collectSizeColumns(data);
    const matrixRows: {
      sl: number;
      imageUrl?: string;
      sku: string;
      color: string;
      sizes: Record<string, number>;
      qty: number;
      rate: number;
      amount: number;
    }[] = [];

    if (data.purchaseLines?.length) {
      let sl = 1;
      for (const ln of data.purchaseLines) {
        const sizes: Record<string, number> = {};
        let qty = 0;
        for (const sq of ln.sizeQuantities || []) {
          const lb = this.normalizeSizeLabelForMatrix(sq.label);
          const q = Number(sq.qty || 0);
          if (!lb) continue;
          sizes[lb] = (sizes[lb] || 0) + q;
          qty += q;
        }
        const rate = Number(ln.unitCost || 0);
        const amount =
          typeof ln.lineTotal === "number" && ln.lineTotal > 0
            ? ln.lineTotal
            : qty * rate;
        const colorRaw = String(ln.colorName || "").trim();
        const img = String(ln.imageUrl || "").trim();
        matrixRows.push({
          sl: sl++,
          imageUrl: img || undefined,
          sku: ln.sku || "—",
          color: colorRaw || "—",
          sizes,
          qty,
          rate,
          amount,
        });
      }
    } else {
      let sl = 1;
      for (const it of data.items || []) {
        const qty = Number(it.quantity || 0);
        const img = String(it.imageUrl || "").trim();
        matrixRows.push({
          sl: sl++,
          imageUrl: img || undefined,
          sku: it.sku || "—",
          color: "—",
          sizes: { [it.size || "Qty"]: qty },
          qty,
          rate: Number(it.unitPrice || 0),
          amount: Number(it.total || 0),
        });
      }
    }

    const tax = data.tax || {};
    const cgst = Number(tax.cgst || 0);
    const sgst = Number(tax.sgst || 0);
    const igst = Number(tax.igst || 0);
    const taxTotal = Number(tax.total || 0);
    const taxableBase =
      data.subtotal + data.shipping + data.other - data.discount;
    const grandTotal = data.total;

    const sizeHeaderHtml = sizeCols
      .map((c) => `<th class="sz">${this.esc(c)}</th>`)
      .join("");

    const rowsHtml = matrixRows
      .map((row) => {
        const sizeCells = sizeCols
          .map((col) => {
            const v = row.sizes[col];
            return `<td class="num">${v ? v : "—"}</td>`;
          })
          .join("");
        const thumb = row.imageUrl
          ? `<img crossorigin="anonymous" class="po-thumb" width="36" height="46" src="${this.esc(row.imageUrl)}" alt="" />`
          : "—";
        return `<tr>
          <td class="num">${row.sl}</td>
          <td class="thumb">${thumb}</td>
          <td class="sku">${this.esc(row.sku)}</td>
          <td class="color">${this.esc(row.color)}</td>
          ${sizeCells}
          <td class="num"><strong>${row.qty}</strong></td>
          <td class="num">${formatCurrency(row.rate)}</td>
          <td class="cen">Pcs</td>
          <td class="num">${formatCurrency(row.amount)}</td>
        </tr>`;
      })
      .join("");

    const expDel = data.expectedDeliveryDate || data.deliveryDate;

    return `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<title>Purchase Order - ${this.esc(data.invoiceNo || data.purchaseId)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; font-size: 10px; color: #111; background: #fff; }
  .po { max-width: 760px; margin: 0 auto; padding: 8px; }
  .po-title { text-align: center; font-size: 18px; font-weight: 700; letter-spacing: 0.12em; margin-bottom: 6px; }
  .alert-bar { background: #b91c1c; color: #fff; text-align: center; padding: 6px 8px; font-size: 9px; font-weight: 600; margin-bottom: 10px; }
  .grid-top { display: table; width: 100%; border: 1px solid #000; margin-bottom: 8px; }
  .grid-top > div { display: table-cell; vertical-align: top; width: 50%; padding: 8px; border-right: 1px solid #000; }
  .grid-top > div:last-child { border-right: none; }
  .lbl { font-weight: 700; font-size: 9px; text-transform: uppercase; color: #333; margin-bottom: 4px; }
  .box { font-size: 9px; line-height: 1.45; }
  .right-panel { padding: 0 !important; }
  .right-inner { border-bottom: 1px solid #000; padding: 6px 8px; }
  .right-inner:last-child { border-bottom: none; }
  .kv { display: table; width: 100%; font-size: 9px; margin: 2px 0; }
  .kv span:first-child { font-weight: 600; }
  .brand-pill { display: inline-block; background: #0c9349; color: #fff; padding: 4px 12px; font-weight: 700; font-size: 11px; margin-top: 4px; }
  .terms { font-size: 8px; line-height: 1.35; color: #222; max-height: 72px; overflow: hidden; }
  .terms .red { color: #b91c1c; font-weight: 600; }
  .lbl-terms-delivery { color: #b91c1c; font-weight: 700; font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 4px; }
  .matrix { width: 100%; border-collapse: collapse; border: 1px solid #000; font-size: 8px; }
  .matrix th, .matrix td { border: 1px solid #000; padding: 4px 3px; vertical-align: middle; }
  .matrix th { background: #f3f4f6; font-weight: 700; text-align: center; }
  .matrix th.sz { min-width: 22px; }
  .matrix .num { text-align: right; }
  .matrix .cen { text-align: center; }
  .matrix .thumb { text-align: center; width: 44px; padding: 2px; vertical-align: middle; }
  .matrix .thumb .po-thumb { display: block; margin: 0 auto; object-fit: cover; border: 1px solid #e5e7eb; background: #f9fafb; }
  .matrix .sku { font-weight: 600; max-width: 88px; word-break: break-word; }
  .matrix .color { text-align: left; max-width: 96px; font-size: 8px; word-break: break-word; }
  .sum-wrap { margin-top: 10px; display: table; width: 100%; }
  .sum-left { display: table-cell; width: 58%; vertical-align: top; padding-right: 8px; }
  .sum-right { display: table-cell; width: 42%; vertical-align: top; }
  .words { border: 1px solid #000; padding: 8px; font-size: 9px; min-height: 36px; line-height: 1.4; }
  .tot-table { width: 100%; border-collapse: collapse; border: 1px solid #000; font-size: 9px; }
  .tot-table td { padding: 5px 8px; border-bottom: 1px solid #ccc; }
  .tot-table tr:last-child td { border-bottom: none; font-weight: 700; font-size: 11px; background: #f9fafb; }
  .tot-table td:first-child { text-align: left; width: 55%; }
  .tot-table td:last-child { text-align: right; font-weight: 600; }
  .sign { margin-top: 20px; text-align: right; font-size: 9px; }
  .footer-note { text-align: center; font-size: 8px; color: #6b7280; margin-top: 12px; padding-top: 8px; border-top: 1px solid #e5e7eb; }
</style></head>
<body>
<div class="po">
  <div class="po-title">PURCHASE ORDER</div>
  <div class="alert-bar">${this.esc(transport)}</div>

  <div class="grid-top">
    <div>
      <div class="lbl">Invoice To (Company)</div>
      <div class="box">
        <strong>${this.esc(data.storeName || "Company")}</strong><br/>
        ${data.storeAddress ? this.escLinesHtml(data.storeAddress) + "<br/>" : ""}
        ${data.storeGstin ? `GSTIN: ${this.esc(data.storeGstin)}<br/>` : ""}
        ${data.storeState ? `State: ${this.esc(data.storeState)}${data.storeStateCode ? " (" + this.esc(data.storeStateCode) + ")" : ""}<br/>` : ""}
        ${data.companyPan ? `PAN: ${this.esc(data.companyPan)}<br/>` : ""}
        ${data.companyCin ? `CIN: ${this.esc(data.companyCin)}<br/>` : ""}
        ${data.storePhone ? `Ph: ${this.esc(data.storePhone)}<br/>` : ""}
        ${data.storeEmail ? `Email: ${this.esc(data.storeEmail)}` : ""}
      </div>
      <div class="lbl" style="margin-top:8px">Supplier</div>
      <div class="box">
        <strong>${this.esc(data.vendor.name)}</strong><br/>
        ${data.vendor.address ? this.esc(data.vendor.address) + "<br/>" : ""}
        ${data.vendor.gstin ? `GSTIN: ${this.esc(data.vendor.gstin)}<br/>` : ""}
        ${data.vendor.state ? `State: ${this.esc(data.vendor.state)}${data.vendor.stateCode ? " (" + this.esc(data.vendor.stateCode) + ")" : ""}<br/>` : ""}
        ${data.vendor.phone ? `Ph: ${this.esc(data.vendor.phone)}` : ""}
      </div>
    </div>
    <div class="right-panel">
      <div class="right-inner">
        <div class="kv"><span>Voucher No.:&nbsp;</span><span>${this.esc(data.invoiceNo || data.purchaseId)}</span></div>
        <div class="kv"><span>Date:&nbsp;</span><span>${this.formatDateShort(data.invoiceDate)}</span></div>
        ${expDel ? `<div class="kv"><span>Delivery:&nbsp;</span><span>${this.formatDateShort(expDel instanceof Date ? expDel : new Date(expDel))}</span></div>` : ""}
        <div class="brand-pill">${this.esc(brand)}</div>
      </div>
      <div class="right-inner">
        <div class="kv"><span>Supplier's Ref / Order No.:&nbsp;</span><span>${this.esc(data.supplierRef || "—")}</span></div>
        <div class="kv"><span>Other Reference(s):&nbsp;</span><span>${this.esc(data.otherReference || "—")}</span></div>
      </div>
      <div class="right-inner">
        <div class="kv"><span>Despatch through:&nbsp;</span><span>${this.esc(data.despatchThrough || "—")}</span></div>
        <div class="kv"><span>Destination:&nbsp;</span><span>${this.esc(data.destination || "—")}</span></div>
      </div>
      <div class="right-inner">
        <div class="lbl lbl-terms-delivery">Terms of Delivery</div>
        <div class="terms">
          PO Date: ${this.formatDateShort(data.invoiceDate)}.
          ${data.poClosingDate ? ` <span class="red">PO Closing: ${this.formatDateShort(data.poClosingDate instanceof Date ? data.poClosingDate : new Date(data.poClosingDate))}.</span>` : ""}
          ${data.termsOfDelivery ? `<br/>${this.escLinesHtml(data.termsOfDelivery)}` : ""}
          ${data.notes && !data.termsOfDelivery ? `<br/>${this.esc(data.notes)}` : ""}
          ${data.agent ? `<br/>Agent: ${this.esc(data.agent.name)}` : ""}
        </div>
      </div>
    </div>
  </div>

  <table class="matrix">
    <thead>
      <tr>
        <th>Sl</th>
        <th>Image</th>
        <th>Garment SKU</th>
        <th>Color</th>
        ${sizeHeaderHtml}
        <th>Qty</th>
        <th>Rate</th>
        <th>per</th>
        <th>Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="sum-wrap">
    <div class="sum-left">
      <div class="lbl">Amount in Words</div>
      <div class="words">${this.esc(this.amountInWordsINR(grandTotal))}</div>
      ${data.companyPan ? `<div style="margin-top:6px;font-size:9px;">Company PAN: ${this.esc(data.companyPan)}</div>` : ""}
    </div>
    <div class="sum-right">
      <table class="tot-table">
        <tr><td>Taxable value</td><td class="num">${formatCurrency(taxableBase)}</td></tr>
        ${cgst > 0 ? `<tr><td>INPUT CGST</td><td class="num">${formatCurrency(cgst)}</td></tr>` : ""}
        ${sgst > 0 ? `<tr><td>INPUT SGST</td><td class="num">${formatCurrency(sgst)}</td></tr>` : ""}
        ${igst > 0 ? `<tr><td>INPUT IGST</td><td class="num">${formatCurrency(igst)}</td></tr>` : ""}
        ${taxTotal > 0 && !cgst && !sgst && !igst ? `<tr><td>Tax</td><td class="num">${formatCurrency(taxTotal)}</td></tr>` : ""}
        <tr><td>Total Amount After Tax</td><td class="num">${formatCurrency(grandTotal)}</td></tr>
        ${typeof data.paidAmount === "number" ? `<tr><td>Paid</td><td class="num">${formatCurrency(data.paidAmount)}</td></tr>` : ""}
        ${typeof data.balancePending === "number" ? `<tr><td>Balance Due</td><td class="num">${formatCurrency(data.balancePending)}</td></tr>` : ""}
      </table>
    </div>
  </div>

  <div class="sign">
    <div>For <strong>${this.esc(data.storeName || "Company")}</strong></div>
    <div style="margin-top:28px;">Authorized Signatory</div>
  </div>
  <div class="footer-note">This is a Computer Generated Document</div>
</div>
</body></html>`;
  }
}
