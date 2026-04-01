import { Injectable } from "@angular/core";
import { Firestore, doc, getDoc } from "@angular/fire/firestore";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export interface PurchaseInvoiceData {
  purchaseId: string;
  invoiceNo?: string;
  invoiceDate: Date;
  deliveryDate?: Date;
  vendor: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    gstin?: string;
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
  }>;
  subtotal: number;
  shipping: number;
  other: number;
  discount: number;
  total: number;
  /** Total amount paid so far (optional – shown on invoice when provided) */
  paidAmount?: number;
  /** Balance due / pending (optional – total - paidAmount) */
  balancePending?: number;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeLogo?: string;
  storeGstin?: string;
  storeState?: string;
  storeStateCode?: string;
}

@Injectable({ providedIn: "root" })
export class PurchaseInvoiceService {
  constructor(private firestore?: Firestore) {}

  async downloadPurchaseInvoice(
    data: PurchaseInvoiceData,
    storeId: string
  ): Promise<void> {
    const template = this.getPurchaseInvoiceTemplate(data);

    // Create a temporary hidden div to render the invoice
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "210mm"; // A4 width
    tempDiv.style.padding = "20px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      // Wait a bit for styles to apply
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Convert HTML to canvas
      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
      });

      // Create PDF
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

      // Download PDF
      const fileName = `Purchase-Invoice-${data.invoiceNo || data.purchaseId}-${new Date().getTime()}.pdf`;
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
    const template = this.getPurchaseInvoiceTemplate(data);

    // Create a temporary hidden div to render the invoice
    const tempDiv = document.createElement("div");
    tempDiv.style.position = "absolute";
    tempDiv.style.left = "-9999px";
    tempDiv.style.width = "210mm"; // A4 width
    tempDiv.style.padding = "20px";
    tempDiv.style.backgroundColor = "white";
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      // Wait a bit for styles to apply
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Convert HTML to canvas
      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
      });

      // Create PDF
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

      // Generate PDF as Blob
      const blob = pdf.output("blob");

      return blob;
    } catch (error) {
      console.error("Error generating PDF:", error);
      throw error;
    } finally {
      if (document.body.contains(tempDiv)) {
        document.body.removeChild(tempDiv);
      }
    }
  }

  private getPurchaseInvoiceTemplate(data: PurchaseInvoiceData): string {
    const formatDate = (date: Date) => {
      return date.toLocaleDateString("en-IN", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    };

    const formatCurrency = (amount: number) => {
      return `₹${amount.toFixed(2)}`;
    };

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Purchase Invoice - ${data.invoiceNo || data.purchaseId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #333; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 20px; }
    .invoice-header { border-bottom: 3px solid #0c9349; padding-bottom: 15px; margin-bottom: 20px; }
    .invoice-title { text-align: center; font-size: 24px; font-weight: bold; color: #0c9349; margin-bottom: 10px; }
    .invoice-details { display: flex; justify-content: space-between; margin-top: 15px; }
    .invoice-info { flex: 1; }
    .invoice-info h3 { font-size: 14px; margin-bottom: 8px; color: #333; }
    .invoice-info p { margin: 3px 0; font-size: 11px; color: #666; }
    .items-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    .items-table th { background: #0c9349; color: white; padding: 10px; text-align: left; font-size: 11px; font-weight: bold; }
    .items-table td { padding: 10px; border-bottom: 1px solid #ddd; font-size: 11px; }
    .items-table tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 20px; display: flex; justify-content: flex-end; }
    .totals-table { width: 300px; border-collapse: collapse; }
    .totals-table td { padding: 8px 10px; border-bottom: 1px solid #ddd; }
    .totals-table td:first-child { text-align: right; font-weight: bold; }
    .totals-table td:last-child { text-align: right; }
    .totals-table tr:last-child td { border-bottom: 2px solid #0c9349; font-size: 14px; font-weight: bold; }
    .footer { margin-top: 30px; padding-top: 15px; border-top: 1px solid #ddd; text-align: center; font-size: 10px; color: #666; }
    .store-logo { max-width: 120px; max-height: 60px; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="invoice-header">
      <div class="invoice-title">PURCHASE INVOICE</div>
      <div class="invoice-details">
        <div class="invoice-info">
          <h3>From (Vendor):</h3>
          <p><strong>${data.vendor.name}</strong></p>
          ${data.vendor.address ? `<p>${data.vendor.address}</p>` : ""}
          ${data.vendor.phone ? `<p>Phone: ${data.vendor.phone}</p>` : ""}
          ${data.vendor.email ? `<p>Email: ${data.vendor.email}</p>` : ""}
          ${data.vendor.gstin ? `<p>GSTIN: ${data.vendor.gstin}</p>` : ""}
        </div>
        <div class="invoice-info">
          <h3>To (Store):</h3>
          <p><strong>${data.storeName || "Store"}</strong></p>
          ${data.storeAddress ? `<p>${data.storeAddress}</p>` : ""}
          ${data.storePhone ? `<p>Phone: ${data.storePhone}</p>` : ""}
          ${data.storeEmail ? `<p>Email: ${data.storeEmail}</p>` : ""}
          ${data.storeGstin ? `<p>GSTIN: ${data.storeGstin}</p>` : ""}
        </div>
        <div class="invoice-info">
          <h3>Invoice Details:</h3>
          <p><strong>Invoice No.:</strong> ${data.invoiceNo || data.purchaseId}</p>
          <p><strong>Date:</strong> ${formatDate(data.invoiceDate)}</p>
          ${data.deliveryDate ? `<p><strong>Delivery Date:</strong> ${formatDate(data.deliveryDate)}</p>` : ""}
          ${data.agent ? `<p><strong>Agent:</strong> ${data.agent.name}</p>` : ""}
        </div>
      </div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Product Name</th>
          <th>SKU</th>
          <th>Size</th>
          <th class="text-right">Qty</th>
          <th class="text-right">Unit Price</th>
          <th class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (item, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${item.name}</td>
          <td>${item.sku || "—"}</td>
          <td>${item.size || "—"}</td>
          <td class="text-right">${item.quantity}</td>
          <td class="text-right">${formatCurrency(item.unitPrice)}</td>
          <td class="text-right">${formatCurrency(item.total)}</td>
        </tr>
        `
          )
          .join("")}
      </tbody>
    </table>

    <div class="totals-section">
      <table class="totals-table">
        <tr>
          <td>Subtotal:</td>
          <td>${formatCurrency(data.subtotal)}</td>
        </tr>
        ${data.shipping > 0
          ? `<tr><td>Shipping:</td><td>${formatCurrency(data.shipping)}</td></tr>`
          : ""}
        ${data.other > 0
          ? `<tr><td>Other Charges:</td><td>${formatCurrency(data.other)}</td></tr>`
          : ""}
        ${data.discount > 0
          ? `<tr><td>Discount:</td><td>-${formatCurrency(data.discount)}</td></tr>`
          : ""}
        <tr>
          <td>Total:</td>
          <td>${formatCurrency(data.total)}</td>
        </tr>
        ${typeof data.paidAmount === "number"
          ? `
        <tr>
          <td>Paid:</td>
          <td>${formatCurrency(data.paidAmount)}</td>
        </tr>
        <tr style="font-weight: bold;">
          <td>Balance Due:</td>
          <td>${formatCurrency(typeof data.balancePending === "number" ? data.balancePending : Math.max(0, data.total - data.paidAmount))}</td>
        </tr>
        `
          : ""}
      </table>
    </div>

    <div class="footer">
      <p>This is a Computer Generated Purchase Invoice</p>
      <p>Thank you for your business!</p>
    </div>
  </div>
</body>
</html>
    `;
  }
}

