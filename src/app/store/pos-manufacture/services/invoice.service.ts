import { Injectable } from "@angular/core";
import { Firestore, doc, getDoc } from "@angular/fire/firestore";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { getGstRate } from "../../../utils/gst-slab.util";

export interface InvoiceData {
  orderId: string;
  orderNumber?: string;
  /**
   * Manufacturer PO Sales Order only: human-readable sequence (1, 2, 3…) per store.
   * `orderNumber` remains the internal ORD-… reference.
   */
  salesOrderNumber?: number;
  /** Optional heading override (e.g. TAX INVOICE / POS SALES INVOICE). */
  invoiceTitle?: string;
  date: Date;
  customer: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    pin?: string;
    gstin?: string;
    /**
     * Receiver / Billed-to address (usually POS Billing popup).
     * When not provided, templates fallback to `customer.address`.
     */
    billTo?: {
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      city?: string;
      state?: string;
      pin?: string;
      gstin?: string;
    };
    /**
     * Consignee / Shipped-to address (usually CRM customer address).
     * When not provided, templates fallback to `customer.address`.
     */
    shipTo?: {
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      city?: string;
      state?: string;
      pin?: string;
      gstin?: string;
    };
    /** From CRM / Transport master — print only, not receiver GSTIN. */
    transporterName?: string;
    transporterGstin?: string;
    /** CRM / legacy single field */
    agencyName?: string;
    /** POS agent master — full name */
    agentName?: string;
    agentPhone?: string;
  };
  items: Array<{
    name: string;
    sku?: string;
    size?: string;
    /** Per-line size keys from POS product (single or set); drives manufacturer invoice columns. */
    sizes?: string[];
    selectedSetSizes?: string[];
    hsn?: string;
    quantity: number;
    unitPrice: number;
    total: number;
    taxRate?: number;
    /** Sizes per set (manufacturer); used when deriving per-piece rate from set price. */
    pieceCount?: number;
    isSet?: boolean;
    /** Resolved color label (variant or single-color product) for manufacturer TAX INVOICE COLOR column. */
    color?: string;
    /** Per-size qty when present on the line (manufacturer). */
    sizeQuantities?: Array<{ label?: string; size?: string; name?: string; qty?: number; quantity?: number }>;
  }>;
  subtotal: number;
  shipping: number;
  tax: number;
  discount?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  total: number;
  /** How line `total` / `unitPrice` should be read for GST (inclusive MRP vs exclusive taxable base). */
  pricingMode?: "inclusive" | "exclusive";
  paymentMethod: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeLogo?: string;
  storeGstin?: string;
  storeState?: string;
  storeStateCode?: string;
  bankName?: string;
  bankAccount?: string;
  bankIfsc?: string;
  bankBranch?: string;
}

export interface InvoiceCustomization {
  headerColor: string;
  accentColor: string;
  fontFamily: string;
  showLogo: boolean;
  showStoreAddress: boolean;
  footerText: string;
  showTaxBreakdown: boolean;
  headerText: string;
}

@Injectable({ providedIn: "root" })
export class InvoiceService {
  constructor(private firestore?: Firestore) {}

  private buildKeepTogetherRanges(
    rootEl: HTMLElement,
    sourceCanvas: HTMLCanvasElement
  ): Array<{ start: number; end: number }> {
    const selectors = [
      ".notes",
      ".totals",
      ".summary",
      ".bank-row",
      ".amount-words",
      ".gst-summary",
      ".terms"
    ];
    const ratio = sourceCanvas.height / Math.max(1, rootEl.scrollHeight);
    const ranges: Array<{ start: number; end: number }> = [];
    for (const sel of selectors) {
      const nodes = rootEl.querySelectorAll(sel);
      nodes.forEach((node) => {
        const el = node as HTMLElement;
        const top = Math.max(0, Math.floor(el.offsetTop * ratio));
        const end = Math.max(top + 1, Math.ceil((el.offsetTop + el.offsetHeight) * ratio));
        ranges.push({ start: top, end });
      });
    }
    return ranges.sort((a, b) => a.start - b.start);
  }

  /**
   * Render large invoice canvas into paginated A4 PDF pages.
   * Prevents bottom content cutoff when item count is high.
   */
  private findLowInkCutRow(
    sourceCanvas: HTMLCanvasElement,
    startY: number,
    targetSliceHeight: number,
    keepTogetherRanges: Array<{ start: number; end: number }>
  ): number {
    const minSliceHeight = Math.max(200, Math.floor(targetSliceHeight * 0.72));
    if (targetSliceHeight <= minSliceHeight) return targetSliceHeight;

    const scanWindow = Math.min(260, Math.floor(targetSliceHeight * 0.2));
    const from = Math.max(minSliceHeight, targetSliceHeight - scanWindow);
    const to = Math.min(sourceCanvas.height - startY, targetSliceHeight + scanWindow);
    if (to <= from + 4) return targetSliceHeight;

    const ctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return targetSliceHeight;
    const img = ctx.getImageData(0, startY + from, sourceCanvas.width, to - from);
    const { data, width, height } = img;

    let bestOffset = targetSliceHeight;
    let bestInk = Number.MAX_SAFE_INTEGER;
    const colStep = 4;
    const rowStep = 2;
    for (let y = 0; y < height; y += rowStep) {
      let ink = 0;
      const rowBase = y * width * 4;
      for (let x = 0; x < width; x += colStep) {
        const i = rowBase + x * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a > 20 && (r < 245 || g < 245 || b < 245)) ink++;
      }
      if (ink < bestInk) {
        bestInk = ink;
        bestOffset = from + y;
      }
    }
    let cut = Math.max(minSliceHeight, Math.min(bestOffset, targetSliceHeight + scanWindow));
    const absoluteCut = startY + cut;
    for (const range of keepTogetherRanges) {
      if (absoluteCut > range.start && absoluteCut < range.end) {
        const moveAbove = range.start - startY - 4;
        if (moveAbove >= minSliceHeight) cut = moveAbove;
        break;
      }
    }
    return cut;
  }

  private addCanvasAsPaginatedA4(
    pdf: jsPDF,
    sourceCanvas: HTMLCanvasElement,
    keepTogetherRanges: Array<{ start: number; end: number }> = []
  ): void {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const pageCanvas = document.createElement("canvas");
    const pageCtx = pageCanvas.getContext("2d");
    if (!pageCtx) throw new Error("Could not create canvas context");

    const pagePixelHeight = Math.floor((sourceCanvas.width * pageHeight) / pageWidth);
    pageCanvas.width = sourceCanvas.width;
    pageCanvas.height = pagePixelHeight;

    let renderedHeight = 0;
    let pageIndex = 0;

    while (renderedHeight < sourceCanvas.height) {
      const remaining = sourceCanvas.height - renderedHeight;
      const suggestedHeight = Math.min(pagePixelHeight, remaining);
      const sliceHeight =
        remaining > pagePixelHeight
          ? this.findLowInkCutRow(sourceCanvas, renderedHeight, suggestedHeight, keepTogetherRanges)
          : suggestedHeight;
      pageCanvas.height = sliceHeight;
      pageCtx.clearRect(0, 0, pageCanvas.width, sliceHeight);
      pageCtx.drawImage(
        sourceCanvas,
        0,
        renderedHeight,
        sourceCanvas.width,
        sliceHeight,
        0,
        0,
        sourceCanvas.width,
        sliceHeight
      );

      const imgData = pageCanvas.toDataURL("image/png");
      const renderHeightMm = (sliceHeight * pageWidth) / sourceCanvas.width;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(imgData, "PNG", 0, 0, pageWidth, renderHeightMm, "", "FAST");

      renderedHeight += sliceHeight;
      pageIndex++;
    }
  }

  async loadInvoiceSettings(
    storeId: string,
    format: "format1" | "format3"
  ): Promise<InvoiceCustomization | null> {
    if (!this.firestore || !storeId) return null;
    try {
      const docRef = doc(this.firestore, `stores/${storeId}/settings/invoices`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as any;
        return data[format] || null;
      }
    } catch (error) {
      console.error("Error loading invoice settings:", error);
    }
    return null;
  }

  /**
   * Render each `.sheet` element as its own full A4 PDF page.
   * Used for the manufacturer template where every sheet is exactly one page.
   */
  private async renderSheetsPaged(
    pdf: jsPDF,
    tempDiv: HTMLElement
  ): Promise<void> {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const sheets = Array.from(tempDiv.querySelectorAll<HTMLElement>(".sheet"));
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetCanvas = await html2canvas(sheet, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
        width: sheet.clientWidth,
        height: sheet.clientHeight,
        // windowWidth/windowHeight must cover the ENTIRE tempDiv so that
        // sheets at y > 297mm are not treated as "off-viewport" by html2canvas.
        // width/height above still clip the capture to exactly 297mm per sheet.
        windowWidth: tempDiv.scrollWidth,
        windowHeight: tempDiv.scrollHeight,
      });
      if (i > 0) pdf.addPage();
      pdf.addImage(
        sheetCanvas.toDataURL("image/png"),
        "PNG",
        0,
        0,
        pageWidth,
        pageHeight,
        "",
        "FAST"
      );
    }
  }

  async downloadInvoice(
    data: InvoiceData,
    format: "format1" | "format3",
    storeId?: string,
    storeType?: string
  ): Promise<void> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization, storeType);
    const isManufacturer = this.isManufacturerStoreType(storeType);

    // Create a temporary hidden div to render the invoice
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "210mm"; // A4 width
    tempDiv.style.padding = isManufacturer ? "0" : "20px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      // Wait a bit for styles to apply
      await new Promise((resolve) => setTimeout(resolve, 100));

      const pdf = new jsPDF("p", "mm", "a4");

      if (isManufacturer) {
        // Manufacturer: render each .sheet separately so page breaks align perfectly
        await this.renderSheetsPaged(pdf, tempDiv);
      } else {
        // Convert HTML to canvas
        const canvas = await html2canvas(tempDiv, {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: "#ffffff",
          width: tempDiv.scrollWidth,
          height: tempDiv.scrollHeight,
          windowWidth: tempDiv.scrollWidth,
          windowHeight: tempDiv.scrollHeight,
        });

        // Create paginated A4 PDF (prevents cutoff on long invoices)
        const keepTogetherRanges = this.buildKeepTogetherRanges(tempDiv, canvas);
        this.addCanvasAsPaginatedA4(pdf, canvas, keepTogetherRanges);
      }

      // Download PDF
      const fileName = `Invoice-${
        data.orderNumber || data.orderId
      }-${new Date().getTime()}.pdf`;
      pdf.save(fileName);

      // Clean up
      document.body.removeChild(tempDiv);
    } catch (error) {
      console.error("Error generating PDF:", error);
      // Fallback to print if PDF generation fails
      this.printInvoice(data, format, storeId, storeType);
      document.body.removeChild(tempDiv);
    }
  }

  async generateInvoiceBlob(
    data: InvoiceData,
    format: "format1" | "format3",
    storeId?: string,
    storeType?: string
  ): Promise<Blob> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization, storeType);
    const isManufacturer = this.isManufacturerStoreType(storeType);

    // Create a temporary hidden div to render the invoice
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "210mm"; // A4 width
    tempDiv.style.padding = isManufacturer ? "0" : "20px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      // Wait a bit for styles to apply
      await new Promise((resolve) => setTimeout(resolve, 100));

      const pdf = new jsPDF("p", "mm", "a4");

      if (isManufacturer) {
        // Manufacturer: render each .sheet separately so page breaks align perfectly
        await this.renderSheetsPaged(pdf, tempDiv);
      } else {
        // Convert HTML to canvas
        const canvas = await html2canvas(tempDiv, {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: "#ffffff",
          width: tempDiv.scrollWidth,
          height: tempDiv.scrollHeight,
          windowWidth: tempDiv.scrollWidth,
          windowHeight: tempDiv.scrollHeight,
        });

        // Create paginated A4 PDF (prevents cutoff on long invoices)
        const keepTogetherRanges = this.buildKeepTogetherRanges(tempDiv, canvas);
        this.addCanvasAsPaginatedA4(pdf, canvas, keepTogetherRanges);
      }

      // Generate PDF as Blob
      const blob = pdf.output("blob");

      // Clean up
      document.body.removeChild(tempDiv);

      return blob;
    } catch (error) {
      console.error("Error generating PDF blob:", error);
      // Clean up
      document.body.removeChild(tempDiv);
      throw error;
    }
  }

  async printInvoice(
    data: InvoiceData,
    format: "format1" | "format3",
    storeId?: string,
    storeType?: string
  ): Promise<void> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization, storeType);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow popups to print invoice");
      return;
    }

    printWindow.document.write(template);
    printWindow.document.close();

    // Wait for content to load, then print
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
      }, 250);
    };
  }

  private getInvoiceTemplate(
    data: InvoiceData,
    format: string,
    customization: InvoiceCustomization | null,
    storeType?: string
  ): string {
    if (this.isManufacturerStoreType(storeType)) {
      return this.getManufacturerTemplate(data, customization);
    }

    switch (format) {
      case "format1":
        return this.getFormat1Template(data, customization);
      case "format3":
        return this.getFormat3Template(data, customization);
      default:
        return this.getFormat1Template(data, customization);
    }
  }

  private getFormat1Template(
    data: InvoiceData,
    customization: InvoiceCustomization | null
  ): string {
    const settings = customization || {
      headerColor: "#0c9349",
      accentColor: "#28a745",
      fontFamily: "Arial, sans-serif",
      showLogo: true,
      showStoreAddress: true,
      footerText: "Thank you for your business!",
      showTaxBreakdown: true,
      headerText: "TAX INVOICE",
    };
    const invoiceTitle = String(data.invoiceTitle || settings.headerText || "INVOICE");

    const isSameState =
      data.storeState &&
      data.customer.state &&
      data.storeState.toLowerCase() === data.customer.state.toLowerCase();

    // Match Invoice Settings preview: header block (centered, headerColor bg), Bill To + From, table Item/SKU/Size/Qty/Price/Total, summary
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${settings.fontFamily}; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .preview-header { background-color: ${settings.headerColor}; color: #ffffff; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
    .preview-header img { max-width: 150px; max-height: 60px; margin-bottom: 10px; }
    .preview-header h3 { margin: 0; font-size: 24px; }
    .preview-header .store-name { font-size: 14px; margin-top: 5px; }
    .preview-header .invoice-meta { margin-top: 15px; padding-top: 15px; border-top: 1px solid rgba(255,255,255,0.3); }
    .preview-header .invoice-meta p { margin: 3px 0; }
    .preview-body { padding: 20px; background: #fff; }
    .billing-row { display: flex; justify-content: space-between; margin-bottom: 20px; gap: 20px; }
    .billing-box { flex: 1; }
    .section-title { font-size: 14px; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-weight: bold; color: ${settings.headerColor}; }
    .billing-box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: ${settings.accentColor}; color: #fff; padding: 10px; text-align: left; font-size: 10px; }
    th.text-right { text-align: right; }
    td { padding: 10px; border-bottom: 1px solid #ddd; vertical-align: top; }
    td.text-right { text-align: right; }
    .summary-row { display: flex; justify-content: space-between; padding: 8px 0; }
    .summary-total { display: flex; justify-content: space-between; padding: 8px 0; border-top: 2px solid ${settings.accentColor}; font-weight: bold; font-size: 16px; margin-top: 10px; color: ${settings.accentColor}; }
    .footer-invoice { margin-top: 30px; text-align: center; color: #666; font-size: 10px; }
    .footer-invoice p { margin: 5px 0; }
    .footer-invoice .disclaimer { font-size: 9px; margin-top: 10px; color: #999; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="preview-header">
      ${settings.showLogo && data.storeLogo ? `<img src="${data.storeLogo}" alt="Logo" />` : ""}
      <h3>${invoiceTitle}</h3>
      <p class="store-name">${data.storeName || "Store Name"}</p>
      <div class="invoice-meta">
        <p>Invoice #: ${data.orderNumber || data.orderId}</p>
        <p>Date: ${this.formatDate(data.date)}</p>
      </div>
    </div>

    <div class="preview-body">
      <div class="billing-row">
        <div class="billing-box">
          <div class="section-title">Bill To:</div>
          <p><strong>${data.customer.billTo?.name || data.customer.name}</strong></p>
          <p>Phone: ${data.customer.billTo?.phone || data.customer.phone || "N/A"}</p>
          <p>${data.customer.billTo?.address || data.customer.address || ""}</p>
          <p>
            ${data.customer.billTo?.city || data.customer.city || ""}, ${data.customer.billTo?.state || data.customer.state || ""} ${data.customer.billTo?.pin || data.customer.pin || ""}
          </p>
          ${data.customer.billTo?.gstin ? `<p>GSTIN: ${data.customer.billTo.gstin}</p>` : ""}
        </div>
        ${settings.showStoreAddress !== false ? `
        <div class="billing-box">
          <div class="section-title">From:</div>
          <p><strong>${data.storeName || "Store Name"}</strong></p>
          <p>${data.storeAddress || "—"}</p>
          <p>Phone: ${data.storePhone || "—"}</p>
          ${data.storeEmail ? `<p>Email: ${data.storeEmail}</p>` : ""}
          ${data.storeGstin ? `<p>GSTIN: ${data.storeGstin}</p>` : ""}
        </div>
        ` : ""}
      </div>

      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>SKU</th>
            <th>Size</th>
            <th class="text-right">Qty</th>
            <th class="text-right">Price</th>
            <th class="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          ${data.items
            .map(
              (item) => `
          <tr>
            <td>${item.name}</td>
            <td>${item.sku || "-"}</td>
            <td>${item.size || "-"}</td>
            <td class="text-right">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right">₹${item.total.toFixed(2)}</td>
          </tr>
        `
            )
            .join("")}
        </tbody>
      </table>

      <div>
        <div class="summary-row">
          <span>Subtotal:</span>
          <span>₹${data.subtotal.toFixed(2)}</span>
        </div>
        <div class="summary-row">
          <span>Shipping:</span>
          <span>₹${data.shipping.toFixed(2)}</span>
        </div>
        ${(data.discount ?? 0) > 0 ? `<div class="summary-row"><span>Discount:</span><span>- ₹${(data.discount || 0).toFixed(2)}</span></div>` : ""}
        ${
          data.tax > 0 && (settings.showTaxBreakdown !== false)
            ? isSameState
              ? `
        <div class="summary-row"><span>CGST:</span><span>₹${(data.cgst || 0).toFixed(2)}</span></div>
        <div class="summary-row"><span>SGST:</span><span>₹${(data.sgst || 0).toFixed(2)}</span></div>
        `
              : `
        <div class="summary-row"><span>IGST:</span><span>₹${(data.igst || 0).toFixed(2)}</span></div>
        `
            : data.tax > 0
            ? `<div class="summary-row"><span>Tax:</span><span>₹${data.tax.toFixed(2)}</span></div>`
            : ""
        }
        <div class="summary-total">
          <span>Total:</span>
          <span>₹${data.total.toFixed(2)}</span>
        </div>
      </div>

      <div class="footer-invoice" style="margin-top: 20px;">
        <p>Payment Method: ${data.paymentMethod}</p>
        <p>${settings.footerText}</p>
        <p><strong>Amount in Words:</strong> ${this.amountInWords(data.total)}</p>
        <p class="disclaimer">This is a computer generated invoice and does not require a physical signature.</p>
      </div>
    </div>
  </div>
</body>
</html>
    `;
  }

  private isManufacturerStoreType(storeType?: string): boolean {
    const normalized = String(storeType || "")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return (
      normalized.includes("manufacturer") ||
      normalized.includes("manufacture") ||
      normalized.includes("manufacturing")
    );
  }

  private getManufacturerTemplate(
    data: InvoiceData,
    customization: InvoiceCustomization | null
  ): string {
    const custom: any = customization || {};
    const topHeading = String(custom?.topHeading || "*SHREE GANESHAY NAMAH*");
    const rawInvoiceTitle = String(data.invoiceTitle || "TAX INVOICE");
    const invoiceTitle =
      rawInvoiceTitle.trim().toUpperCase() === "POS SALES INVOICE"
        ? "SALES ORDER"
        : rawInvoiceTitle;
    const isPoSalesOrderDoc =
      invoiceTitle.trim().toUpperCase() === "SALES ORDER";
    const salesSeq =
      data.salesOrderNumber != null && Number(data.salesOrderNumber) > 0
        ? String(Number(data.salesOrderNumber))
        : "—";
    const refNo = String(data.orderNumber || data.orderId || "").trim() || "—";
    const termsHeading = String(custom?.termsHeading || "TERMS & CONDITIONS");
    const termsText = String(
      custom?.termsText ||
        "1. Interest @ 18% p.a will be charged if payment not made within due date.\n2. Goods once sold will not be taken back.\n3. Subject to local jurisdiction."
    );
    const termsHtml = termsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `${line}<br>`)
      .join("");

    /** Collapse whitespace + case only — no synonym / category size table. */
    const normalizeSize = (v: any): string =>
      String(v || "")
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase();

    const escHtml = (v: any): string =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    /**
     * Order of sizes as defined on the line — ONLY for set items (isSet=true).
     * Single-size lines: size text goes in DESCRIPTION with the name; COLOR holds the color only.
     */
    const sizeOrderFromItem = (item: any): string[] => {
      // Non-set items: no size columns
      if (!item?.isSet) return [];
      const n = normalizeSize;
      if (Array.isArray(item?.sizeQuantities) && item.sizeQuantities.length) {
        const out: string[] = item.sizeQuantities
          .map((sq: any) => n(sq?.label ?? sq?.size ?? sq?.name))
          .filter((x: string) => !!x);
        return [...new Set(out)];
      }
      const raw = Array.isArray(item?.selectedSetSizes)
        ? item.selectedSetSizes
        : Array.isArray(item?.sizes)
        ? item.sizes
        : [];
      if (raw.length) {
        const out: string[] = raw.map((s: any) => n(s)).filter((x: string) => !!x);
        return [...new Set(out)];
      }
      return [];
    };

    /**
     * Split label into tokens; expand "START-END" only if both appear in `rangeContext` (same order as on product).
     * No global hardcoded size list — shoes/jeans/etc. keep their own sequences from data.
     */
    const parseSizeTokens = (value: string, rangeContext: string[] | null): string[] => {
      const rawTokens = String(value || "")
        .split(/[,/|\s]+/g)
        .map((s) => normalizeSize(s))
        .filter(Boolean);
      const expanded: string[] = [];
      for (const token of rawTokens) {
        const rangeMatch = token.match(/^([A-Z0-9]+)-([A-Z0-9]+)$/);
        if (rangeMatch && rangeContext && rangeContext.length) {
          const start = rangeMatch[1];
          const end = rangeMatch[2];
          const si = rangeContext.indexOf(start);
          const ei = rangeContext.indexOf(end);
          if (si !== -1 && ei !== -1) {
            const lo = Math.min(si, ei);
            const hi = Math.max(si, ei);
            for (let i = lo; i <= hi; i++) expanded.push(rangeContext[i]);
            continue;
          }
        }
        expanded.push(token);
      }
      return Array.from(new Set(expanded));
    };

    const buildSizeMapForItem = (item: any): Record<string, number> => {
      const qty = Number(item?.quantity || 0);
      const map: Record<string, number> = {};

      // Non-set items: no individual size columns — size shown in COLOR cell instead
      if (!item?.isSet) return map;

      // Highest priority: explicit size-wise quantities from payload.
      const sizeQuantities = Array.isArray(item?.sizeQuantities) ? item.sizeQuantities : [];
      if (sizeQuantities.length > 0) {
        for (const sq of sizeQuantities) {
          const label = normalizeSize(sq?.label ?? sq?.size ?? sq?.name);
          const sqQty = Number(sq?.qty ?? sq?.quantity ?? 0);
          if (!label || sqQty <= 0) continue;
          map[label] = (map[label] || 0) + sqQty;
        }
        if (Object.keys(map).length > 0) return map;
      }

      // Set items: use explicit selectedSetSizes array
      const selectedSizesRaw = Array.isArray(item?.selectedSetSizes)
        ? item.selectedSetSizes
        : Array.isArray(item?.sizes)
        ? item.sizes
        : [];
      const selectedSizes = selectedSizesRaw.map((s: any) => normalizeSize(s)).filter(Boolean);
      if (selectedSizes.length > 0) {
        for (const s of selectedSizes) {
          map[s] = (map[s] || 0) + qty;
        }
        return map;
      }

      // Fallback for sets: parse from size label
      const lineOrder = sizeOrderFromItem(item);
      const parsedFromLabel = parseSizeTokens(
        String(item?.size || ""),
        lineOrder.length ? lineOrder : null
      );
      for (const s of parsedFromLabel) map[s] = qty;
      return map;
    };

    const rowSizeMaps = data.items.map((item: any) => buildSizeMapForItem(item));
    const allSizeKeys = Array.from(new Set(rowSizeMaps.flatMap((m) => Object.keys(m))));

    /** Column order: first-seen order from each line's product `sizes` / `sizeQuantities`, then any leftovers A–Z. */
    const finalSizeColsOrdered: string[] = [];
    const seenCol = new Set<string>();
    for (const item of data.items) {
      for (const k of sizeOrderFromItem(item)) {
        if (allSizeKeys.includes(k) && !seenCol.has(k)) {
          seenCol.add(k);
          finalSizeColsOrdered.push(k);
        }
      }
    }
    const leftovers = allSizeKeys.filter((k) => !seenCol.has(k)).sort((a, b) => a.localeCompare(b));
    finalSizeColsOrdered.push(...leftovers);

    const finalSizeCols = finalSizeColsOrdered.length > 0 ? finalSizeColsOrdered : ["SIZE"];

    const rowTotals = data.items.map((item: any, idx) => {
      const sizeMap = rowSizeMaps[idx] || {};
      const mappedTotal = Object.values(sizeMap).reduce((sum, n) => sum + Number(n || 0), 0);
      return mappedTotal > 0 ? mappedTotal : Number(item?.quantity || 0);
    });
    const grandTotalPcs = rowTotals.reduce((sum, n) => sum + Number(n || 0), 0);

    const pricingMode = data.pricingMode || "inclusive";

    const effectiveLineTaxRatePct = (item: any): number => {
      const tr = Number(item?.taxRate);
      if (tr > 0) return tr;
      const pc = Number(item?.pieceCount) || 1;
      const up = Number(item?.unitPrice || 0);
      return getGstRate(up, pc) * 100;
    };

    /** Per-row taxable (GST-exclusive) amounts — must match GROSS AMT column; TOTAL row sums these only. */
    const lineTaxableFromItem = (item: any): number => {
      const lineTotal = Number(item.total || 0);
      const taxRate = effectiveLineTaxRatePct(item);
      if (taxRate <= 0) return lineTotal;
      if (pricingMode === "exclusive") return lineTotal;
      return lineTotal / (1 + taxRate / 100);
    };

    const rowLineNets: number[] = data.items.map((item: any) => lineTaxableFromItem(item));

    const itemRowList = data.items
      .map((item: any, index) => {
        const qty = Number(item.quantity || 0);
        const listPrice = Number(item.unitPrice || 0);
        const taxRate = effectiveLineTaxRatePct(item);
        const taxDivisor = taxRate > 0 ? (1 + taxRate / 100) : 1;

        const lineNet = rowLineNets[index];

        const sizeMap = rowSizeMaps[index] || {};
        const rowTotalPcs = rowTotals[index] || qty;
        const pcsForRate = rowTotalPcs > 0 ? rowTotalPcs : qty > 0 ? qty : 0;

        const ratePerPiece = pcsForRate > 0 && lineNet
          ? lineNet / pcsForRate
          : pricingMode === "exclusive"
            ? listPrice
            : listPrice / taxDivisor;

        const skuText = String(item.sku || "").trim();
        const descriptionCell = skuText || "-";
        const colorCell = String(item.color || "").trim();

        const sizeCells = finalSizeCols
          .map((sz) => `<td class="c">${sizeMap[sz] != null ? sizeMap[sz] : ""}</td>`)
          .join("");

        return `
          <tr>
            <td class="c">${index + 1}</td>
            <td>${escHtml(descriptionCell)}</td>
            <td>${escHtml(colorCell)}</td>
            <td class="c">${item.hsn || "621142"}</td>
            ${sizeCells}
            <td class="c">${rowTotalPcs}</td>
            <td class="r">${ratePerPiece.toFixed(2)}</td>
            <td class="r">${lineNet.toFixed(2)}</td>
          </tr>
        `;
      })
      ;

    const subtotal = Number(data.subtotal || 0);
    const discount = Number(data.discount || 0);
    const shipping = Number(data.shipping || 0);
    const cgst = Number(data.cgst || 0);
    const sgst = Number(data.sgst || 0);
    const igst = Number(data.igst || 0);
    const taxTotal = Number(data.tax || 0);
    const grandTotal = Number(data.total || 0);
    /** Sum of displayed GROSS AMT column (taxable value); never use `data.total` / inclusive subtotal here. */
    const taxableSubtotalFromLines =
      data.items.length > 0 ? rowLineNets.reduce((sum, v) => sum + v, 0) : subtotal;
    const tableTotalWithoutTax = taxableSubtotalFromLines;
    const taxValueAfter = taxableSubtotalFromLines + taxTotal;
    const gstPct = taxableSubtotalFromLines > 0 ? (taxTotal / taxableSubtotalFromLines) * 100 : 0;
    const isSameState =
      !!data.storeState &&
      !!data.customer.state &&
      String(data.storeState).toLowerCase() === String(data.customer.state).toLowerCase();
    const useIgst = igst > 0 || !isSameState;

    const columnCount = 7 + finalSizeCols.length;
    const totalRowHtml = `
        <tr>
          <td colspan="${4 + finalSizeCols.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${grandTotalPcs}</strong></td>
          <td></td>
          <td class="r"><strong>${tableTotalWithoutTax.toFixed(2)}</strong></td>
        </tr>`;
    const fillerRows = (count: number) =>
      Array.from({ length: Math.max(0, count) })
        .map(
          () => `
          <tr class="fill">
            ${Array.from({ length: columnCount }).map(() => "<td></td>").join("")}
          </tr>
        `
        )
        .join("");
    const buildItemsTable = (rows: string[], pagePcs: number, pageAmt: number, showAmt: boolean = true, maxRows: number = 16): string => {
      const bodyRows = rows.length
        ? rows.join("")
        : `<tr>
            <td class="c">1</td>
            <td>-</td>
            <td>-</td>
            <td class="c">-</td>
            ${finalSizeCols.map(() => `<td class="c"></td>`).join("")}
            <td class="c">0</td>
            <td class="r">0.00</td>
            <td class="r">0.00</td>
          </tr>`;
      const pageTotalRowHtml = `
        <tr>
          <td colspan="${4 + finalSizeCols.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${pagePcs}</strong></td>
          <td></td>
          <td class="r"><strong>${showAmt ? pageAmt.toFixed(2) : ""}</strong></td>
        </tr>`;
      return `
    <table class="items">
      <thead>
        <tr>
          <th class="c" style="width:30px;">SR.<br>NO</th>
          <th style="width:90px;">DESCRIPTION OF<br>GOODS</th>
          <th>COLOR</th>
          <th class="c" style="width:72px;">HSN CODE</th>
          ${finalSizeCols
            .map((sz) => `<th class="c" style="width:26px;">${sz}</th>`)
            .join("")}
          <th class="c" style="width:54px;">TOTAL PCS</th>
          <th class="r" style="width:72px;">RATE</th>
          <th class="r" style="width:92px;">GROSS<br>AMT</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
        ${fillerRows(Math.max(0, maxRows - rows.length))}
        ${pageTotalRowHtml}
      </tbody>
    </table>`;
    };

    /** Compute pieces + taxable amount for a slice of items by index range. */
    const pageSliceTotals = (startIdx: number, count: number): { pcs: number; amt: number } => {
      const end = Math.min(startIdx + count, data.items.length);
      let pcs = 0, amt = 0;
      for (let i = startIdx; i < end; i++) {
        pcs += rowTotals[i] || 0;
        amt += rowLineNets[i] || 0;
      }
      return { pcs, amt };
    };

    /** Footer for non-last pages: pieces-only TOTAL row, all amount cells empty. */
    const buildNonFinalFooter = (): string => `
    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words :</div>
        <div class="pad">
          <table class="gst-summary">
            ${useIgst ? `
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr><th>TAXABLE VALUE</th><th>IGST (%)</th><th>IGST AMOUNT</th><th>VALUE AFTER TAX</th></tr>
            <tr><td></td><td></td><td></td><td></td></tr>
            ` : `
            <tr><th colspan="6">GST SUMMARY</th></tr>
            <tr><th>TAXABLE VALUE</th><th>CGST (%)</th><th>CGST AMOUNT</th><th>SGST (%)</th><th>SGST AMOUNT</th><th>VALUE AFTER TAX</th></tr>
            <tr><td></td><td></td><td></td><td></td><td></td><td></td></tr>
            `}
          </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${termsHeading}</div>
          ${termsHtml}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r"></td></tr>
          ${shipping > 0 ? `<tr><td class="label">Freight Paid</td><td class="r"></td></tr>` : ""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r"></td></tr>
          ${useIgst
            ? `<tr><td class="label">IGST Total</td><td class="r"></td></tr>`
            : `<tr><td class="label">CGST Total</td><td class="r"></td></tr>
               <tr><td class="label">SGST Total</td><td class="r"></td></tr>`}
          <tr><td class="label">Tax Amount GST</td><td class="r"></td></tr>
          <tr><td class="label">TCS</td><td class="r"></td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong></strong></td></tr>
        </table>
      </div>
    </div>
    <div class="bank-row">
      <div class="bank">
        <div class="kv"><strong>Bank</strong><span>: ${data.bankName || "-"}</span></div>
        <div class="kv"><strong>Account Number</strong><span>: ${data.bankAccount || "-"}</span></div>
        <div class="kv"><strong>IFSC Code</strong><span>: ${data.bankIfsc || "-"}</span></div>
        <div class="kv"><strong>Branch</strong><span>: ${data.bankBranch || "-"}</span></div>
      </div>
      <div class="sign">
        <div class="small">Certified that the particulars given above are true and correct.</div>
        <div><strong>For, ${data.storeName || "COMPANY NAME"}</strong></div>
        <div style="padding-top: 16px;"><strong>Authorised Signatory</strong></div>
      </div>
    </div>`;

    const firstPageRowsCount = 16;
    const middlePageRowsCount = 16;
    const taxRowsPerPage = 17; // TAX INVOICE: items per page chunk
    const totalRows = itemRowList.length;

    const headerBlockHtml = `
    <div class="header-wrap">
      <div class="top-title">${topHeading}</div>
      <div class="head">
        <div class="left">
          <div class="company">${data.storeName || "COMPANY NAME"}</div>
          <div class="muted">${data.storeAddress || "-"}</div>
          <div class="muted">Contact: ${data.storePhone || "-"} ${data.storeEmail ? `, E-mail: ${data.storeEmail}` : ""}</div>
          <div><strong>GSTIN : ${data.storeGstin || "-"}</strong></div>
        </div>
        <div class="right">
          ${data.storeLogo ? `<img src="${data.storeLogo}" alt="logo" style="max-width:160px;max-height:82px;" />` : "<div style='font-size:24px;font-weight:700;'>LOGO</div>"}
        </div>
      </div>
    </div>
    <div class="inv-title">${invoiceTitle}</div>
    <div class="meta">
      <div class="box">
        ${
          isPoSalesOrderDoc
            ? `<div class="kv"><strong>Sales Order Number</strong><span>: ${salesSeq}</span></div>
        <div class="kv"><strong>Reference No</strong><span>: ${refNo}</span></div>`
            : `<div class="kv"><strong>Invoice No</strong><span>: ${data.orderNumber || data.orderId}</span></div>`
        }
        <div class="kv"><strong>Date</strong><span>: ${this.formatDateShort(data.date)}</span></div>
        <div class="kv"><strong>E-Way Bill No</strong><span>: -</span></div>
      </div>
      <div class="box">
        <div class="kv"><strong>Transport</strong><span>: ${(data.customer as any)?.transporterName || "-"}</span></div>
        <div class="kv"><strong>Trans. Gst No</strong><span>: ${String((data.customer as any)?.transporterGstin || "").trim() || "-"}</span></div>
        <div class="kv"><strong>Place of Supply</strong><span>: ${data.customer.billTo?.city || data.customer.city || "-"}</span></div>
        <div class="kv"><strong>Agent</strong><span>: ${this.formatInvoiceAgentLine(data.customer)}</span></div>
      </div>
    </div>
    <div class="party-wrap">
      <div class="party">
        <h4>Details Of Receiver (Billed to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${data.customer.billTo?.name || data.customer.name || "-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${data.customer.billTo?.address || data.customer.address || "-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${data.customer.billTo?.city || data.customer.city || "-"}, ${data.customer.billTo?.state || data.customer.state || "-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${data.customer.billTo?.pin || data.customer.pin || "-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${data.customer.billTo?.gstin || data.customer.gstin || "-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${data.customer.billTo?.phone || data.customer.phone || "-"}</span></div>
      </div>
      <div class="party">
        <h4>Details Of Consignee (Shipped to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${data.customer.shipTo?.name || data.customer.name || "-"}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${data.customer.shipTo?.address || data.customer.address || "-"}</span></div>
        <div class="kv"><strong>City</strong><span>: ${data.customer.shipTo?.city || data.customer.city || "-"}, ${data.customer.shipTo?.state || data.customer.state || "-"}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${data.customer.shipTo?.pin || data.customer.pin || "-"}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${data.customer.shipTo?.gstin || data.customer.gstin || "-"}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${data.customer.shipTo?.phone || data.customer.phone || "-"}</span></div>
      </div>
    </div>`;

    const compactHeaderBlockHtml = `
    <div class="header-wrap">
      <div class="top-title">${topHeading}</div>
      <div class="head compact-head">
        <div class="left">
          <div class="company">${data.storeName || "COMPANY NAME"}</div>
          <div class="muted">${data.storeAddress || "-"}</div>
          <div class="muted">Contact: ${data.storePhone || "-"} ${data.storeEmail ? `, E-mail: ${data.storeEmail}` : ""}</div>
          <div><strong>GSTIN : ${data.storeGstin || "-"}</strong></div>
        </div>
        <div class="right">
          ${data.storeLogo ? `<img src="${data.storeLogo}" alt="logo" style="max-width:145px;max-height:70px;" />` : "<div style='font-size:20px;font-weight:700;'>LOGO</div>"}
        </div>
      </div>
    </div>
    <div class="inv-title compact-title">${invoiceTitle}</div>`;

    const sheetHtmlParts: string[] = [];

    if (isPoSalesOrderDoc) {
      // ══ SALES ORDER ══════════════════════════════════════════════════════
      // Page 1  : full header  + items | NO footer
      // Page 2+ : compact header + items | NO footer
      // Last    : compact header + items | FULL footer
      if (totalRows <= firstPageRowsCount) {
        // Single page — full header + items + footer
        sheetHtmlParts.push(`
  <div class="sheet final-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(itemRowList, grandTotalPcs, tableTotalWithoutTax, true)}
    __TOTALS_AND_BANK__
  </div>`);
      } else {
        const firstRows = itemRowList.slice(0, firstPageRowsCount);
        const remainingRows = itemRowList.slice(firstPageRowsCount);
        const soChunks: string[][] = [];
        for (let i = 0; i < remainingRows.length; i += middlePageRowsCount) {
          soChunks.push(remainingRows.slice(i, i + middlePageRowsCount));
        }
        const soFinalRows = soChunks.pop() || [];

        // Page 1 — full header, no footer; large maxRows so filler fills entire 297mm visible area
        const sop1 = pageSliceTotals(0, firstPageRowsCount);
        sheetHtmlParts.push(`
  <div class="sheet first-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(firstRows, sop1.pcs, sop1.amt, false, 32)}
  </div>`);

        // Middle pages — compact header, no footer; large maxRows so filler fills entire 297mm visible area
        let soMid = firstPageRowsCount;
        for (const chunk of soChunks) {
          const sopm = pageSliceTotals(soMid, middlePageRowsCount);
          sheetHtmlParts.push(`
  <div class="sheet continuation-sheet">
    ${compactHeaderBlockHtml}
    ${buildItemsTable(chunk, sopm.pcs, sopm.amt, false, 46)}
  </div>`);
          soMid += middlePageRowsCount;
        }

        // Last page — compact header + full footer; 16 rows (footer takes remaining space)
        sheetHtmlParts.push(`
  <div class="sheet final-sheet">
    ${compactHeaderBlockHtml}
    ${buildItemsTable(soFinalRows, grandTotalPcs, tableTotalWithoutTax, true, 30)}
    __TOTALS_AND_BANK__
  </div>`);
      }

    } else {
      // ══ TAX INVOICE ══════════════════════════════════════════════════════
      // Every page: full header + taxRowsPerPage(18) rows + footer
      //   Non-final pages : empty footer frame (buildNonFinalFooter)
      //   Last page       : full footer with all amounts (__TOTALS_AND_BANK__)
      if (totalRows <= taxRowsPerPage) {
        // Single page — full header + items + full footer
        sheetHtmlParts.push(`
  <div class="sheet final-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(itemRowList, grandTotalPcs, tableTotalWithoutTax, true, taxRowsPerPage)}
    __TOTALS_AND_BANK__
  </div>`);
      } else {
        const tiFirstRows = itemRowList.slice(0, taxRowsPerPage);
        const tiRemaining = itemRowList.slice(taxRowsPerPage);
        const tiChunks: string[][] = [];
        for (let i = 0; i < tiRemaining.length; i += taxRowsPerPage) {
          tiChunks.push(tiRemaining.slice(i, i + taxRowsPerPage));
        }
        const tiFinalRows = tiChunks.pop() || [];

        // Page 1 — full header + 18 rows + non-final footer (empty amounts)
        const tip1 = pageSliceTotals(0, taxRowsPerPage);
        sheetHtmlParts.push(`
  <div class="sheet first-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(tiFirstRows, tip1.pcs, tip1.amt, false, taxRowsPerPage)}
    ${buildNonFinalFooter()}
  </div>`);

        // Middle pages — full header + 18 rows + non-final footer (empty amounts)
        let tiMid = taxRowsPerPage;
        for (const chunk of tiChunks) {
          const tipm = pageSliceTotals(tiMid, taxRowsPerPage);
          sheetHtmlParts.push(`
  <div class="sheet continuation continuation-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(chunk, tipm.pcs, tipm.amt, false, taxRowsPerPage)}
    ${buildNonFinalFooter()}
  </div>`);
          tiMid += taxRowsPerPage;
        }

        // Last page — full header + remaining items + full footer (all amounts filled)
        sheetHtmlParts.push(`
  <div class="sheet continuation final-sheet">
    ${headerBlockHtml}
    ${buildItemsTable(tiFinalRows, grandTotalPcs, tableTotalWithoutTax, true, taxRowsPerPage)}
    __TOTALS_AND_BANK__
  </div>`);
      }
    }

    const sheetsHtml = sheetHtmlParts.join("");

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 8mm; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 11px; color: #111; background: #fff; }
    .sheet {
      width: 100%;
      border: 1px solid #111;
      page-break-after: always;
      height: 297mm;
      overflow: hidden;
      padding: 0 4px;
    }
    .sheet + .sheet { page-break-before: always; }
    .header-wrap { border: 1px solid #111; margin: 3px 3px 0 3px; }
    .top-title { text-align: center; font-weight: 700; padding: 1px 8px; font-size: 11px; line-height: 1.1; border-bottom: 1px solid #111; }
    .head { display: grid; grid-template-columns: 2fr 1fr; min-height: 100px; }
    .compact-head { min-height: 72px; }
    .head .left { border-right: 1px solid #111; padding: 5px 8px; }
    .head .right { padding: 5px 8px; display: flex; align-items: flex-start; justify-content: center; }
    .company { font-size: 20px; font-weight: 800; line-height: 1; letter-spacing: .3px; margin-bottom: 4px; text-transform: uppercase; }
    .muted { color: #111; font-size: 10px; line-height: 1.2; }
    .inv-title { text-align: center; font-weight: 600; padding: 2px 4px; border-bottom: 1px solid #111; font-size: 20px; letter-spacing: .6px; text-transform: uppercase; }
    .compact-title { font-size: 16px; padding: 1px 4px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .meta .box { min-height: 84px; padding: 6px 8px; }
    .meta .box:first-child { border-right: 1px solid #111; }
    .kv { display: grid; grid-template-columns: 120px 1fr; gap: 4px; margin-bottom: 2px; font-size: 11px; }
    .party-wrap { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .party { min-height: 95px; padding: 4px 8px; }
    .party:first-child { border-right: 1px solid #111; }
    .party h4 { margin: 0 0 4px 0; text-align: center; border-bottom: 1px solid #111; font-size: 12px; line-height: 1.2; }
    table { width: 100%; border-collapse: collapse; }
    .items th, .items td { border: 1px solid #111; padding: 3px; font-size: 10px; }
    .items th { background: #f2f2f2; font-weight: 700; }
    .r { text-align: right; }
    .c { text-align: center; }
    .fill td { height: 18px; }
    .totals {
      display: grid;
      grid-template-columns: 63% 37%;
      border-top: 1px solid #111;
      border-left: 1px solid #111;
      border-right: 1px solid #111;
    }
    .notes { border-right: 1px solid #111; min-height: 170px; }
    .notes .pad { padding: 4px 6px; }
    .summary table td { border: 1px solid #111; padding: 3px 4px; font-size: 11px; }
    .summary .label { width: 64%; }
    .bank-row {
      display: grid;
      grid-template-columns: 63% 37%;
      border-top: 1px solid #111;
      border-left: 1px solid #111;
      border-right: 1px solid #111;
      border-bottom: 1px solid #111;
      min-height: 86px;
    }
    .bank { border-right: 1px solid #111; padding: 6px; }
    .sign { padding: 6px; display: flex; flex-direction: column; justify-content: space-between; }
    .amount-words { font-weight: 700; margin: 6px 0; font-size: 10px; text-transform: uppercase; }
    .small { font-size: 9px; line-height: 1.3; }
    .gst-summary { width: 100%; margin-top: 4px; border-collapse: collapse; }
    .gst-summary th, .gst-summary td { border: 1px solid #111; padding: 3px; font-size: 10px; }
    .gst-summary th { text-align: center; background: #f2f2f2; }
  </style>
</head>
<body>
  ${sheetsHtml.replace(
    /__TOTALS_AND_BANK__/g,
    `

    <div class="totals">
      <div class="notes">
        <div class="pad"><strong>Remark :</strong></div>
        <div class="pad amount-words">In Words : ${this.amountInWords(taxableSubtotalFromLines)}</div>
        <div class="pad">
          <table class="gst-summary">
            ${
              useIgst
                ? `
            <tr><th colspan="4">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>IGST (%)</th>
              <th>IGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
            </tr>
            <tr>
              <td class="r">${taxableSubtotalFromLines.toFixed(2)}</td>
              <td class="r">${gstPct.toFixed(2)}</td>
              <td class="r">${igst.toFixed(2)}</td>
              <td class="r">${taxValueAfter.toFixed(2)}</td>
            </tr>
            `
                : `
            <tr><th colspan="6">GST SUMMARY</th></tr>
            <tr>
              <th>TAXABLE VALUE</th>
              <th>CGST (%)</th>
              <th>CGST AMOUNT</th>
              <th>SGST (%)</th>
              <th>SGST AMOUNT</th>
              <th>VALUE AFTER TAX</th>
            </tr>
            <tr>
              <td class="r">${taxableSubtotalFromLines.toFixed(2)}</td>
              <td class="r">${(gstPct / 2).toFixed(2)}</td>
              <td class="r">${cgst.toFixed(2)}</td>
              <td class="r">${(gstPct / 2).toFixed(2)}</td>
              <td class="r">${sgst.toFixed(2)}</td>
              <td class="r">${taxValueAfter.toFixed(2)}</td>
            </tr>
            `
            }
          </table>
        </div>
        <div class="pad small">
          <div style="text-align:center; font-weight:700; margin-bottom:2px;">${termsHeading}</div>
          ${termsHtml}
        </div>
      </div>
      <div class="summary">
        <table>
          <tr><td class="label">Discount</td><td class="r">${discount.toFixed(2)}</td></tr>
          ${shipping > 0 ? `<tr><td class="label">Freight Paid</td><td class="r">${shipping.toFixed(2)}</td></tr>` : ""}
          <tr><td class="label">Total Amount Before Tax</td><td class="r">${taxableSubtotalFromLines.toFixed(2)}</td></tr>
          ${
            useIgst
              ? `<tr><td class="label">IGST Total</td><td class="r">${igst.toFixed(2)}</td></tr>`
              : `
                <tr><td class="label">CGST Total</td><td class="r">${cgst.toFixed(2)}</td></tr>
                <tr><td class="label">SGST Total</td><td class="r">${sgst.toFixed(2)}</td></tr>
              `
          }
          ${taxTotal > 0 ? `<tr><td class="label">Tax Amount GST</td><td class="r">${taxTotal.toFixed(2)}</td></tr>` : `<tr><td class="label">Tax Amount GST</td><td class="r">0.00</td></tr>`}
          <tr><td class="label">TCS</td><td class="r">0.00</td></tr>
          <tr><td class="label"><strong>Total Amount After Tax</strong></td><td class="r"><strong>${grandTotal.toFixed(2)}</strong></td></tr>
        </table>
      </div>
    </div>

    <div class="bank-row">
      <div class="bank">
        <div class="kv"><strong>Bank</strong><span>: ${data.bankName || "-"}</span></div>
        <div class="kv"><strong>Account Number</strong><span>: ${data.bankAccount || "-"}</span></div>
        <div class="kv"><strong>IFSC Code</strong><span>: ${data.bankIfsc || "-"}</span></div>
        <div class="kv"><strong>Branch</strong><span>: ${data.bankBranch || "-"}</span></div>
      </div>
      <div class="sign">
        <div class="small">Certified that the particulars given above are true and correct.</div>
        <div><strong>For, ${data.storeName || "COMPANY NAME"}</strong></div>
        <div style="padding-top: 16px;"><strong>Authorised Signatory</strong></div>
      </div>
    </div>
    `
  )}
</body>
</html>
    `;
  }

  private getFormat3Template(
    data: InvoiceData,
    customization: InvoiceCustomization | null
  ): string {
    const settings = customization || {
      headerColor: "#0c9349",
      accentColor: "#dc3545",
      fontFamily: "Arial, sans-serif",
      showLogo: true,
      showStoreAddress: true,
      footerText: "Thank You! For Purchase",
      showTaxBreakdown: false,
      headerText: "INVOICE",
    };
    const invoiceTitle = String(data.invoiceTitle || settings.headerText || "INVOICE");

    const isSameState =
      data.storeState &&
      data.customer.state &&
      data.storeState.toLowerCase() === data.customer.state.toLowerCase();

    // Match Invoice Settings Format3 preview: centered header (logo, store name, address, headerText underline), Bill To, table #|Item|Qty|Rate|Total, summary, amount in words box, terms, signatures, footer
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${settings.fontFamily}; padding: 12px; font-size: 11px; background: white; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 15px; }
    .header-section .logo-wrap { margin-bottom: 10px; }
    .header-section .logo-wrap img { max-width: 80px; max-height: 80px; border-radius: 50%; }
    .header-section .company-name { font-size: 20px; font-weight: bold; color: ${settings.headerColor}; margin-bottom: 5px; }
    .header-section .company-details { font-size: 10px; color: #333; line-height: 1.5; margin-bottom: 10px; }
    .header-section .invoice-title { font-size: 18px; font-weight: bold; color: ${settings.headerColor}; margin: 10px 0; text-decoration: underline; text-decoration-color: ${settings.headerColor}; }
    .header-section .invoice-info { display: flex; justify-content: space-between; font-size: 10px; margin-top: 8px; }
    .bill-to-section { margin-bottom: 15px; }
    .bill-to-title { font-size: 12px; font-weight: bold; color: ${settings.accentColor}; margin-bottom: 5px; }
    .bill-to-details { font-size: 10px; color: #333; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
    table th { background: ${settings.accentColor}; color: white; padding: 8px 5px; font-weight: bold; border: 1px solid #ddd; }
    table td { padding: 6px 5px; border: 1px solid #ddd; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 15px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 11px; color: ${settings.headerColor}; }
    .total-row.final { padding: 8px 0; border-top: 2px solid ${settings.accentColor}; font-weight: bold; font-size: 14px; margin-top: 8px; color: ${settings.accentColor}; }
    .tax-summary { margin-top: 10px; }
    .tax-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; color: ${settings.headerColor}; }
    .amount-words { margin-top: 10px; padding: 8px; background: #fff3cd; border: 1px solid #ffc107; font-size: 10px; font-weight: bold; border-radius: 4px; }
    .terms { margin-top: 15px; font-size: 9px; color: #666; }
    .signature-section { margin-top: 25px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 160px; font-size: 10px; }
    .signature-box .line { border-top: 1px solid #000; padding-top: 5px; margin-top: 30px; }
    .footer { margin-top: 20px; padding-top: 15px; border-top: 1px solid #ddd; text-align: center; font-size: 9px; color: #666; }
    .footer p { margin: 4px 0; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      ${settings.showLogo && data.storeLogo ? `<div class="logo-wrap"><img src="${data.storeLogo}" alt="Logo" /></div>` : ""}
      <div class="company-name">${data.storeName || "Store Name"}</div>
      <div class="company-details">
        ${data.storeAddress || "Store Address"}<br>
        Ph: ${data.storePhone || "—"} | ${data.storeEmail || "—"}
      </div>
      <div class="invoice-title">${invoiceTitle}</div>
      <div class="invoice-info">
        <div><strong>Invoice No:</strong> ${data.orderNumber || data.orderId}</div>
        <div><strong>Date:</strong> ${this.formatDate(data.date)}</div>
      </div>
    </div>

    <div class="bill-to-section">
      <div class="bill-to-title">Bill To:</div>
      <div class="bill-to-details">
        <strong>${data.customer.billTo?.name || data.customer.name}</strong><br>
        ${data.customer.billTo?.address || data.customer.address || ""}<br>
        ${data.customer.billTo?.city || data.customer.city || ""}, ${data.customer.billTo?.state || data.customer.state || ""} ${data.customer.billTo?.pin || data.customer.pin || ""}<br>
        Ph: ${data.customer.billTo?.phone || data.customer.phone || "N/A"}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 30px;">#</th>
          <th>Item</th>
          <th style="width: 40px;" class="text-center">Qty</th>
          <th style="width: 70px;" class="text-right">Rate</th>
          <th style="width: 70px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (item, index) => `
          <tr>
            <td class="text-center">${index + 1}</td>
            <td>${item.name}${item.size ? ` (${item.size})` : ""}${item.sku ? ` [${item.sku}]` : ""}<br><small style="color: #666; font-size: 9px;">HSN: ${item.hsn || "621142"}</small></td>
            <td class="text-center">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>₹${item.total.toFixed(2)}</strong></td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>

    <div class="totals-section">
      <div class="total-row"><span>Subtotal:</span><span>₹${data.subtotal.toFixed(2)}</span></div>
      <div class="total-row"><span>Shipping:</span><span>₹${data.shipping.toFixed(2)}</span></div>
      ${(data.discount ?? 0) > 0 ? `<div class="total-row"><span>Discount:</span><span>- ₹${(data.discount || 0).toFixed(2)}</span></div>` : ""}
      ${
        data.tax > 0 && (settings.showTaxBreakdown !== false)
          ? isSameState
            ? `
      <div class="tax-summary">
        <div class="tax-row"><span>CGST:</span><span>₹${(data.cgst || 0).toFixed(2)}</span></div>
        <div class="tax-row"><span>SGST:</span><span>₹${(data.sgst || 0).toFixed(2)}</span></div>
        <div class="tax-row"><span>Total Tax:</span><span>₹${data.tax.toFixed(2)}</span></div>
      </div>
      `
            : `
      <div class="tax-summary">
        <div class="tax-row"><span>IGST:</span><span>₹${(data.igst || 0).toFixed(2)}</span></div>
        <div class="tax-row"><span>Total Tax:</span><span>₹${data.tax.toFixed(2)}</span></div>
      </div>
      `
          : ""
      }
      <div class="total-row final"><span>Grand Total:</span><span>₹${data.total.toFixed(2)}</span></div>
      <div class="amount-words">Amount in words: <strong>INR ${this.amountInWords(data.total)}</strong></div>
    </div>

    <div class="terms"><strong>Terms:</strong> Subject to local jurisdiction. Goods once sold will not be taken back.</div>

    <div class="signature-section">
      <div class="signature-box"><div class="line">Receiver's Signature</div></div>
      <div class="signature-box"><div class="line">For ${data.storeName || "Store Name"}</div><div style="margin-top: 5px; font-size: 9px;">Authorised Signatory</div></div>
    </div>

    <div class="footer">
      <p><strong>Payment:</strong> ${data.paymentMethod}</p>
      <p>${settings.footerText}</p>
      <p style="margin-top: 8px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `;
  }

  private formatDate(date: Date): string {
    return new Intl.DateTimeFormat("en-IN", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  private formatDateShort(date: Date): string {
    return new Intl.DateTimeFormat("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(date);
  }

  private numberToWords(num: number): string {
    const ones = [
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

    if (num === 0) return "Zero";
    if (num < 20) return ones[num];
    if (num < 100)
      return (
        tens[Math.floor(num / 10)] +
        (num % 10 !== 0 ? " " + ones[num % 10] : "")
      );
    if (num < 1000)
      return (
        ones[Math.floor(num / 100)] +
        " Hundred" +
        (num % 100 !== 0 ? " " + this.numberToWords(num % 100) : "")
      );
    if (num < 100000)
      return (
        this.numberToWords(Math.floor(num / 1000)) +
        " Thousand" +
        (num % 1000 !== 0 ? " " + this.numberToWords(num % 1000) : "")
      );
    if (num < 10000000)
      return (
        this.numberToWords(Math.floor(num / 100000)) +
        " Lakh" +
        (num % 100000 !== 0 ? " " + this.numberToWords(num % 100000) : "")
      );
    return (
      this.numberToWords(Math.floor(num / 10000000)) +
      " Crore" +
      (num % 10000000 !== 0 ? " " + this.numberToWords(num % 10000000) : "")
    );
  }

  /** Manufacturer invoice meta: full agent name + mobile when available. */
  private formatInvoiceAgentLine(customer: InvoiceData["customer"]): string {
    const c = customer as any;
    const name = String(c?.agentName || c?.agencyName || "").trim();
    const phone = String(c?.agentPhone || "").trim();
    if (!name && !phone) return "-";
    if (name && phone) return `${name} — ${phone}`;
    return name || phone;
  }

  private amountInWords(amount: number): string {
    const rupees = Math.floor(amount);
    const paise = Math.round((amount - rupees) * 100);
    let words = this.numberToWords(rupees) + " Rupees";
    if (paise > 0) {
      words += " and " + this.numberToWords(paise) + " Paise";
    }
    return words + " Only";
  }
}
