import { Injectable } from "@angular/core";
import { Firestore, doc, getDoc } from "@angular/fire/firestore";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export interface InvoiceData {
  orderId: string;
  orderNumber?: string;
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
  };
  items: Array<{
    name: string;
    sku?: string;
    size?: string;
    hsn?: string;
    quantity: number;
    unitPrice: number;
    total: number;
    taxRate?: number;
  }>;
  subtotal: number;
  shipping: number;
  tax: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  total: number;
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

  async downloadInvoice(
    data: InvoiceData,
    format: "format1" | "format3",
    storeId?: string
  ): Promise<void> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization);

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
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      // Add image to PDF
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight, "", "FAST");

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
      this.printInvoice(data, format);
      document.body.removeChild(tempDiv);
    }
  }

  async generateInvoiceBlob(
    data: InvoiceData,
    format: "format1" | "format3",
    storeId?: string
  ): Promise<Blob> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization);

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
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      // Add image to PDF
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight, "", "FAST");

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
    storeId?: string
  ): Promise<void> {
    const customization = storeId
      ? await this.loadInvoiceSettings(storeId, format)
      : null;
    const template = this.getInvoiceTemplate(data, format, customization);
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
    customization: InvoiceCustomization | null
  ): string {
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

    const isSameState =
      data.storeState &&
      data.customer.state &&
      data.storeState.toLowerCase() === data.customer.state.toLowerCase();

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${
      settings.fontFamily
    }; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 20px; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .header-section { border-bottom: 2px solid ${
      settings.headerColor
    }; padding-bottom: 15px; margin-bottom: 15px; }
    .company-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
    .company-info { flex: 1; }
    .company-name { font-size: 20px; font-weight: bold; color: ${
      settings.headerColor
    }; margin-bottom: 5px; }
    .company-details { font-size: 10px; color: #333; line-height: 1.4; }
    .invoice-title { text-align: center; font-size: 18px; font-weight: bold; color: ${
      settings.headerColor
    }; margin: 10px 0; }
    .invoice-meta { display: flex; justify-content: space-between; margin-bottom: 15px; padding: 10px; background: #f9f9f9; }
    .billing-section { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
    .billing-box { padding: 10px; border: 1px solid #eee; border-radius: 4px; }
    .section-title { font-weight: bold; color: ${
      settings.headerColor
    }; margin-bottom: 5px; border-bottom: 1px solid #eee; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: ${
      settings.accentColor
    }; color: white; padding: 8px; text-align: left; font-size: 10px; }
    td { padding: 8px; border-bottom: 1px solid #eee; vertical-align: top; }
    .totals-section { display: flex; justify-content: flex-end; }
    .totals-table { width: 250px; }
    .totals-table td { padding: 5px; border: none; }
    .grand-total { font-size: 14px; font-weight: bold; color: ${
      settings.accentColor
    }; border-top: 2px solid ${settings.accentColor} !important; }
    .footer { margin-top: 30px; text-align: center; color: #666; font-size: 10px; border-top: 1px solid #eee; padding-top: 15px; }
    .text-right { text-align: right; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 10px; background: ${
      settings.accentColor
    }; color: white; font-size: 9px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      <div class="company-header">
        <div class="company-info">
          ${
            settings.showLogo && data.storeLogo
              ? `<img src="${data.storeLogo}" style="max-height: 50px; margin-bottom: 10px;" />`
              : ""
          }
          <div class="company-name">${data.storeName || "Store Name"}</div>
          <div class="company-details">
            ${
              settings.showStoreAddress
                ? `${data.storeAddress || ""}<br>`
                : ""
            }
            ${data.storePhone ? `Phone: ${data.storePhone}` : ""}
            ${data.storeEmail ? ` | Email: ${data.storeEmail}` : ""}
            ${data.storeGstin ? `<br>GSTIN: ${data.storeGstin}` : ""}
          </div>
        </div>
        <div class="text-right">
          <div class="invoice-title">${settings.headerText}</div>
          <div class="invoice-meta">
            <div><strong>Invoice No:</strong><br>${
              data.orderNumber || data.orderId
            }</div>
            <div style="margin-left: 20px;"><strong>Date:</strong><br>${this.formatDate(
              data.date
            )}</div>
          </div>
        </div>
      </div>
    </div>

    <div class="billing-section">
      <div class="billing-box">
        <div class="section-title">Bill To:</div>
        <strong>${data.customer.name}</strong><br>
        ${data.customer.address || ""}<br>
        ${data.customer.city || ""}, ${data.customer.state || ""} ${
      data.customer.pin || ""
    }<br>
        Phone: ${data.customer.phone || "N/A"}<br>
        ${data.customer.gstin ? `GSTIN: ${data.customer.gstin}` : ""}
      </div>
      <div class="billing-box">
        <div class="section-title">Payment Info:</div>
        Method: ${data.paymentMethod}<br>
        Status: <span class="badge">PAID</span><br>
        Currency: INR
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Item Description</th>
          <th>SKU</th>
          <th>Size</th>
          <th class="text-right">Qty</th>
          <th class="text-right">Rate</th>
          <th class="text-right">Tax (%)</th>
          <th class="text-right">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (item, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${item.name}</td>
            <td>${item.sku || "-"}</td>
            <td>${item.size || "-"}</td>
            <td class="text-right">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right">${item.taxRate || 0}%</td>
            <td class="text-right">₹${item.total.toFixed(2)}</td>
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
          <td class="text-right">₹${data.subtotal.toFixed(2)}</td>
        </tr>
        <tr>
          <td>Shipping:</td>
          <td class="text-right">₹${data.shipping.toFixed(2)}</td>
        </tr>
        ${
          settings.showTaxBreakdown && data.tax > 0
            ? isSameState
              ? `
          <tr>
            <td>CGST:</td>
            <td class="text-right">₹${(data.cgst || 0).toFixed(2)}</td>
          </tr>
          <tr>
            <td>SGST:</td>
            <td class="text-right">₹${(data.sgst || 0).toFixed(2)}</td>
          </tr>
        `
              : `
          <tr>
            <td>IGST:</td>
            <td class="text-right">₹${(data.igst || 0).toFixed(2)}</td>
          </tr>
        `
            : data.tax > 0 ? `
          <tr>
            <td>Total Tax:</td>
            <td class="text-right">₹${data.tax.toFixed(2)}</td>
          </tr>
        ` : ""
        }
        <tr class="grand-total">
          <td>Total:</td>
          <td class="text-right">₹${data.total.toFixed(2)}</td>
        </tr>
      </table>
    </div>

    <div class="footer">
      <p><strong>Amount in Words:</strong> ${this.amountInWords(
        data.total
      )}</p>
      <p style="margin-top: 15px;">${settings.footerText}</p>
      <p style="font-size: 9px; margin-top: 10px; color: #999;">This is a computer generated invoice and does not require a physical signature.</p>
    </div>
  </div>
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

    const isSameState =
      data.storeState &&
      data.customer.state &&
      data.storeState.toLowerCase() === data.customer.state.toLowerCase();

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: ${settings.fontFamily}; padding: 12px; font-size: 10px; background: white; }
    .invoice-container { max-width: 100%; width: 100%; background: white; padding: 15px; }
    .header-section { text-align: center; margin-bottom: 12px; }
    .company-logo { margin-bottom: 8px; }
    .company-logo img { max-width: 70px; max-height: 70px; border-radius: 50%; }
    .company-name { font-size: 18px; font-weight: bold; color: ${settings.headerColor}; margin-bottom: 4px; }
    .company-details { font-size: 9px; color: #333; line-height: 1.4; margin-bottom: 8px; }
    .invoice-title { font-size: 16px; font-weight: bold; color: ${settings.headerColor}; margin: 8px 0; text-decoration: underline; text-decoration-color: ${settings.headerColor}; }
    .invoice-info { display: flex; justify-content: space-between; font-size: 9px; margin-top: 6px; }
    .bill-to-section { margin-bottom: 12px; }
    .bill-to-title { font-size: 11px; font-weight: bold; color: ${settings.accentColor}; margin-bottom: 4px; }
    .bill-to-details { font-size: 9px; color: #333; line-height: 1.4; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9px; }
    table th { background: ${settings.accentColor}; color: white; padding: 6px 4px; text-align: left; font-weight: bold; border: 1px solid #ddd; font-size: 9px; }
    table td { padding: 5px 4px; border: 1px solid #ddd; font-size: 9px; }
    table tbody tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 12px; }
    .total-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 10px; color: ${settings.headerColor}; }
    .total-row.final { border-top: 2px solid ${settings.accentColor}; font-weight: bold; font-size: 13px; margin-top: 6px; padding-top: 6px; color: ${settings.accentColor}; }
    .tax-summary { margin-top: 8px; }
    .tax-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 10px; color: ${settings.headerColor}; }
    .amount-words { margin-top: 8px; padding: 6px; background: #fff3cd; border: 1px solid #ffc107; font-size: 9px; font-weight: bold; border-radius: 3px; }
    .terms { margin-top: 12px; font-size: 8px; color: #666; }
    .footer { margin-top: 15px; padding-top: 12px; border-top: 1px solid #ddd; text-align: center; font-size: 8px; color: #666; }
    .signature-section { margin-top: 20px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 150px; font-size: 9px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      ${
        settings.showLogo && data.storeLogo
          ? `<div class="company-logo"><img src="${data.storeLogo}" alt="${
              data.storeName || "Store"
            }" /></div>`
          : ""
      }
      <div class="company-name">${data.storeName || "Store"}</div>
      <div class="company-details">
        ${data.storeAddress || ""}<br>
        ${data.storePhone ? `Ph: ${data.storePhone}` : ""} ${data.storeEmail ? `${data.storeEmail}` : ""}
      </div>
      <div class="invoice-title">${settings.headerText}</div>
      <div class="invoice-info">
        <div><strong>Invoice No:</strong> ${data.orderNumber || data.orderId}</div>
        <div><strong>Date:</strong> ${this.formatDateShort(data.date)}</div>
      </div>
    </div>
    
    <div class="bill-to-section">
      <div class="bill-to-title">Bill To:</div>
      <div class="bill-to-details">
        <strong>${data.customer.name}</strong><br>
        ${data.customer.address ? `${data.customer.address},<br>` : ""}
        ${
          data.customer.city
            ? `${data.customer.city}, ${data.customer.state || ""} ${data.customer.pin || ""}<br>`
            : ""
        }
        ${data.customer.phone ? `Ph: ${data.customer.phone}` : ""}
      </div>
    </div>
    
    <table>
      <thead>
        <tr>
          <th style="width: 25px;">#</th>
          <th>Item</th>
          <th style="width: 35px;" class="text-center">Qty</th>
          <th style="width: 65px;" class="text-right">Rate</th>
          <th style="width: 65px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (item, index) => `
          <tr>
            <td class="text-center">${index + 1}</td>
            <td>${item.name}${item.size ? ` (${item.size})` : ""}${item.sku ? ` [${item.sku}]` : ""}<br>
              <small style="color: #666; font-size: 8px;">HSN: ${item.hsn || "621142"}</small>
            </td>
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
      <div class="total-row">
        <span>Subtotal:</span>
        <span>₹${data.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>₹${data.shipping.toFixed(2)}</span>
      </div>
      ${
        settings.showTaxBreakdown && data.tax > 0
          ? `
      <div class="tax-summary">
        ${
          isSameState
            ? `
        <div class="tax-row">
          <span>CGST:</span>
          <span>₹${(data.cgst || 0).toFixed(2)}</span>
        </div>
        <div class="tax-row">
          <span>SGST:</span>
          <span>₹${(data.sgst || 0).toFixed(2)}</span>
        </div>
        `
            : `
        <div class="tax-row">
          <span>IGST:</span>
          <span>₹${(data.igst || 0).toFixed(2)}</span>
        </div>
        `
        }
        <div class="tax-row">
          <span>Total Tax:</span>
          <span>₹${data.tax.toFixed(2)}</span>
        </div>
      </div>
      `
          : ""
      }
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>₹${data.total.toFixed(2)}</span>
      </div>
      <div class="amount-words">
        Amount in words: <strong>INR ${this.amountInWords(data.total)}</strong>
      </div>
    </div>
    
    <div class="terms">
      <strong>Terms:</strong> Subject to local jurisdiction. Goods once sold will not be taken back.
    </div>
    
    <div class="signature-section">
      <div class="signature-box">
        <div style="border-top: 1px solid #000; padding-top: 4px; margin-top: 25px;">Receiver's Signature</div>
      </div>
      <div class="signature-box">
        <div style="border-top: 1px solid #000; padding-top: 4px; margin-top: 25px;">For ${data.storeName || "Store"}</div>
        <div style="margin-top: 4px; font-size: 8px;">Authorised Signatory</div>
      </div>
    </div>
    
    <div class="footer">
      <p><strong>Payment:</strong> ${data.paymentMethod}</p>
      <p>${settings.footerText}</p>
      <p style="margin-top: 6px;">This is a Computer Generated Invoice</p>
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
