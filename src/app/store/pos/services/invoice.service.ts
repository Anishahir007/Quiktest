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
    format: "format1" | "format2" | "format3"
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
    format: "format1" | "format2" | "format3",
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

  async printInvoice(
    data: InvoiceData,
    format: "format1" | "format2" | "format3",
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
      case "format2":
        return this.getFormat2Template(data, customization);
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
    .invoice-details { display: flex; justify-content: space-between; margin-top: 10px; font-size: 10px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px; }
    .info-box { border: 1px solid #ddd; padding: 10px; background: #f9f9f9; }
    .info-box h4 { font-size: 11px; font-weight: bold; color: ${
      settings.accentColor
    }; margin-bottom: 5px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
    .info-box p { font-size: 10px; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
    table th { background: ${
      settings.accentColor
    }; color: white; padding: 8px 5px; text-align: left; font-weight: bold; border: 1px solid #ddd; }
    table td { padding: 6px 5px; border: 1px solid #ddd; }
    table tbody tr:nth-child(even) { background: #f9f9f9; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .totals-section { margin-top: 15px; }
    .total-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 11px; }
    .total-row.final { border-top: 2px solid ${
      settings.accentColor
    }; font-weight: bold; font-size: 13px; margin-top: 5px; padding-top: 5px; color: ${
      settings.accentColor
    }; }
    .tax-breakdown { margin-top: 10px; padding: 10px; background: #f9f9f9; border: 1px solid #ddd; }
    .tax-breakdown h4 { font-size: 11px; margin-bottom: 5px; }
    .bank-details { margin-top: 15px; padding: 10px; background: #f9f9f9; border: 1px solid #ddd; }
    .bank-details h4 { font-size: 11px; margin-bottom: 5px; }
    .terms { margin-top: 15px; font-size: 9px; color: #666; }
    .footer { margin-top: 20px; padding-top: 15px; border-top: 1px solid #ddd; text-align: center; font-size: 9px; color: #666; }
    .amount-words { margin-top: 10px; padding: 8px; background: #fff3cd; border: 1px solid #ffc107; font-size: 10px; font-weight: bold; }
    .signature-section { margin-top: 30px; display: flex; justify-content: space-between; }
    .signature-box { text-align: center; width: 200px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      <div class="company-header">
        <div class="company-info">
          ${
            settings.showLogo && data.storeLogo
              ? `<img src="${data.storeLogo}" alt="${
                  data.storeName || "Store"
                }" style="max-width: 120px; max-height: 50px; margin-bottom: 8px;" />`
              : ""
          }
          <div class="company-name">${data.storeName || "Store"}</div>
          <div class="company-details">
            ${data.storeAddress || ""}<br>
            ${data.storePhone ? `Phone: ${data.storePhone}` : ""} ${
      data.storeEmail ? `| Email: ${data.storeEmail}` : ""
    }<br>
            ${data.storeGstin ? `GSTIN: ${data.storeGstin}` : ""} ${
      data.storeState
        ? `| State: ${data.storeState} (${data.storeStateCode || ""})`
        : ""
    }
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 16px; font-weight: bold; color: ${
            settings.headerColor
          }; margin-bottom: 5px;">${settings.headerText}</div>
          <div style="font-size: 10px; margin-top: 10px;">
            <strong>Invoice No.:</strong> ${
              data.orderNumber || data.orderId
            }<br>
            <strong>Date:</strong> ${this.formatDateShort(data.date)}
          </div>
        </div>
      </div>
    </div>
    
    <div class="info-grid">
      <div class="info-box">
        <h4>Details of Receiver | Billed To:</h4>
        <p><strong>${data.customer.name}</strong></p>
        ${data.customer.address ? `<p>${data.customer.address}</p>` : ""}
        ${
          data.customer.city
            ? `<p>${data.customer.city}, ${data.customer.state || ""} - ${
                data.customer.pin || ""
              }</p>`
            : ""
        }
        ${data.customer.phone ? `<p>Phone: ${data.customer.phone}</p>` : ""}
        ${data.customer.email ? `<p>Email: ${data.customer.email}</p>` : ""}
        ${data.customer.gstin ? `<p>GSTIN: ${data.customer.gstin}</p>` : ""}
        ${data.customer.state ? `<p>State: ${data.customer.state}</p>` : ""}
      </div>
      <div class="info-box">
        <h4>Details of Consignee | Shipped To:</h4>
        <p><strong>${data.customer.name}</strong></p>
        ${data.customer.address ? `<p>${data.customer.address}</p>` : ""}
        ${
          data.customer.city
            ? `<p>${data.customer.city}, ${data.customer.state || ""} - ${
                data.customer.pin || ""
              }</p>`
            : ""
        }
        ${data.customer.phone ? `<p>Phone: ${data.customer.phone}</p>` : ""}
        ${
          data.customer.state
            ? `<p>Place of Supply: ${data.customer.city || ""} - ${
                data.customer.state || ""
              }</p>`
            : ""
        }
      </div>
    </div>
    
    <table>
      <thead>
        <tr>
          <th style="width: 30px;">Sr.</th>
          <th>Description of Goods</th>
          <th style="width: 80px;">HSN/SAC</th>
          <th style="width: 50px;" class="text-center">Qty</th>
          <th style="width: 60px;" class="text-center">UOM</th>
          <th style="width: 80px;" class="text-right">Rate</th>
          <th style="width: 80px;" class="text-right">Amount</th>
          <th style="width: 70px;" class="text-right">Taxable Value</th>
          ${
            isSameState
              ? `
          <th style="width: 60px;" class="text-center">CGST</th>
          <th style="width: 60px;" class="text-center">SGST</th>
          `
              : `
          <th style="width: 60px;" class="text-center">IGST</th>
          `
          }
          <th style="width: 80px;" class="text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map((item, index) => {
            const itemTax = item.taxRate
              ? (item.total * item.taxRate) / 100
              : 0;
            const taxableValue = item.total;
            const cgst = isSameState ? itemTax / 2 : 0;
            const sgst = isSameState ? itemTax / 2 : 0;
            const igst = !isSameState ? itemTax : 0;
            return `
          <tr>
            <td class="text-center">${index + 1}</td>
            <td>${item.name}${item.size ? ` (${item.size})` : ""}${
              item.sku ? ` [${item.sku}]` : ""
            }</td>
            <td class="text-center">${item.hsn || "621142"}</td>
            <td class="text-center">${item.quantity}</td>
            <td class="text-center">Pcs</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right">₹${item.total.toFixed(2)}</td>
            <td class="text-right">₹${taxableValue.toFixed(2)}</td>
            ${
              isSameState
                ? `
            <td class="text-center">${
              item.taxRate ? (item.taxRate / 2).toFixed(2) : "0.00"
            }%<br>₹${cgst.toFixed(2)}</td>
            <td class="text-center">${
              item.taxRate ? (item.taxRate / 2).toFixed(2) : "0.00"
            }%<br>₹${sgst.toFixed(2)}</td>
            `
                : `
            <td class="text-center">${item.taxRate || 0}%<br>₹${igst.toFixed(
                    2
                  )}</td>
            `
            }
            <td class="text-right"><strong>₹${(item.total + itemTax).toFixed(
              2
            )}</strong></td>
          </tr>
          `;
          })
          .join("")}
      </tbody>
    </table>
    
    <div class="totals-section">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>₹${data.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping Charges:</span>
        <span>₹${data.shipping.toFixed(2)}</span>
      </div>
      ${
        settings.showTaxBreakdown
          ? `
      <div class="tax-breakdown">
        <h4>Tax Summary:</h4>
        ${
          isSameState
            ? `
        <div class="total-row">
          <span>CGST:</span>
          <span>₹${(data.cgst || 0).toFixed(2)}</span>
        </div>
        <div class="total-row">
          <span>SGST:</span>
          <span>₹${(data.sgst || 0).toFixed(2)}</span>
        </div>
        `
            : `
        <div class="total-row">
          <span>IGST:</span>
          <span>₹${(data.igst || 0).toFixed(2)}</span>
        </div>
        `
        }
        <div class="total-row">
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
        Amount Chargeable (in words): <strong>INR ${this.amountInWords(
          data.total
        )}</strong>
      </div>
    </div>
    
    ${
      data.bankName
        ? `
    <div class="bank-details">
      <h4>Bank Details:</h4>
      <p><strong>${data.bankName}</strong></p>
      ${data.bankAccount ? `<p>A/C No.: ${data.bankAccount}</p>` : ""}
      ${data.bankIfsc ? `<p>IFSC Code: ${data.bankIfsc}</p>` : ""}
      ${data.bankBranch ? `<p>Branch: ${data.bankBranch}</p>` : ""}
    </div>
    `
        : ""
    }
    
    <div class="terms">
      <strong>Terms & Conditions:</strong><br>
      1. Subject to local jurisdiction only.<br>
      2. Once order is placed or invoice generated, no changes are permitted.<br>
      3. Goods once sold will not be taken back or exchanged.
    </div>
    
    <div class="signature-section">
      <div class="signature-box">
        <p style="border-top: 1px solid #000; padding-top: 5px; margin-top: 40px;">Receiver's Signature</p>
      </div>
      <div class="signature-box">
        <p style="border-top: 1px solid #000; padding-top: 5px; margin-top: 40px;">For ${
          data.storeName || "Store"
        }</p>
        <p style="margin-top: 10px;">Authorised Signatory</p>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment Method: ${data.paymentMethod}</p>
      <p>${settings.footerText}</p>
      <p style="margin-top: 10px;">This is a Computer Generated Invoice</p>
    </div>
  </div>
</body>
</html>
    `;
  }

  private getFormat2Template(
    data: InvoiceData,
    customization: InvoiceCustomization | null
  ): string {
    const settings = customization || {
      headerColor: "#28a745",
      accentColor: "#0c9349",
      fontFamily: "Segoe UI, Tahoma, Geneva, Verdana, sans-serif",
      showLogo: true,
      showStoreAddress: true,
      footerText: "Thank you for your purchase! We appreciate your business.",
      showTaxBreakdown: true,
      headerText: "INVOICE",
    };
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
    }; padding: 30px; font-size: 13px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 40px; box-shadow: 0 0 20px rgba(0,0,0,0.1); }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${
      settings.headerColor
    }; padding-bottom: 20px; margin-bottom: 30px; }
    .header-left h1 { font-size: 32px; color: ${
      settings.headerColor
    }; margin-bottom: 5px; }
    .header-left p { color: #666; font-size: 14px; }
    .header-right { text-align: right; }
    .invoice-number { font-size: 18px; font-weight: bold; color: #333; }
    .invoice-date { color: #666; margin-top: 5px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
    .info-box { background: #f8f9fa; padding: 15px; border-radius: 5px; }
    .info-box h3 { font-size: 14px; color: #28a745; margin-bottom: 10px; text-transform: uppercase; }
    .info-box p { margin: 5px 0; color: #333; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table thead { background: ${settings.accentColor}; color: white; }
    table th, table td { padding: 12px; text-align: left; }
    table th { font-weight: 600; }
    table tbody tr:nth-child(even) { background: #f8f9fa; }
    table tbody tr:hover { background: #e9ecef; }
    .text-right { text-align: right; }
    .totals-box { background: #f8f9fa; padding: 20px; border-radius: 5px; margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #dee2e6; }
    .total-row.final { border-top: 2px solid ${
      settings.accentColor
    }; border-bottom: none; font-weight: bold; font-size: 18px; color: ${
      settings.accentColor
    }; margin-top: 10px; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 2px solid #dee2e6; text-align: center; color: #666; }
    .payment-badge { display: inline-block; background: ${
      settings.accentColor
    }; color: white; padding: 5px 15px; border-radius: 20px; font-size: 12px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <div class="header-left">
        ${
          settings.showLogo && data.storeLogo
            ? `<img src="${data.storeLogo}" alt="${
                data.storeName || "Store"
              }" style="max-width: 180px; max-height: 70px; margin-bottom: 10px; background: white; padding: 10px; border-radius: 6px;" />`
            : ""
        }
        <h1>${settings.headerText}</h1>
        <p>${data.storeName || "Store Name"}</p>
        ${
          settings.showStoreAddress && data.storeAddress
            ? `<p style="font-size: 12px;">${data.storeAddress}</p>`
            : ""
        }
      </div>
      <div class="header-right">
        <div class="invoice-number">Invoice #${
          data.orderNumber || data.orderId
        }</div>
        <div class="invoice-date">Date: ${this.formatDate(data.date)}</div>
      </div>
    </div>
    
    <div class="info-grid">
      <div class="info-box">
        <h3>Bill To</h3>
        <p><strong>${data.customer.name}</strong></p>
        ${data.customer.phone ? `<p>📞 ${data.customer.phone}</p>` : ""}
        ${data.customer.email ? `<p>✉️ ${data.customer.email}</p>` : ""}
        ${data.customer.address ? `<p>📍 ${data.customer.address}</p>` : ""}
        ${
          data.customer.city
            ? `<p>${data.customer.city}, ${data.customer.state || ""} ${
                data.customer.pin || ""
              }</p>`
            : ""
        }
      </div>
      ${
        settings.showStoreAddress && data.storeAddress
          ? `
      <div class="info-box">
        <h3>Store Information</h3>
        <p><strong>${data.storeName || "Store"}</strong></p>
        <p>${data.storeAddress}</p>
        ${data.storePhone ? `<p>📞 ${data.storePhone}</p>` : ""}
        ${data.storeEmail ? `<p>✉️ ${data.storeEmail}</p>` : ""}
      </div>
      `
          : ""
      }
    </div>
    
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Product Name</th>
          <th>SKU</th>
          <th>Size</th>
          <th class="text-right">Quantity</th>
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
            <td>${item.sku || "-"}</td>
            <td>${item.size || "-"}</td>
            <td class="text-right">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>₹${item.total.toFixed(
              2
            )}</strong></td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
    
    <div class="totals-box">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>₹${data.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping Charges:</span>
        <span>₹${data.shipping.toFixed(2)}</span>
      </div>
      ${
        settings.showTaxBreakdown
          ? `
      <div class="total-row">
        <span>Tax (GST):</span>
        <span>₹${data.tax.toFixed(2)}</span>
      </div>
      `
          : ""
      }
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>₹${data.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <div class="payment-badge">Paid via ${data.paymentMethod}</div>
      <p style="margin-top: 20px;">${settings.footerText}</p>
      <p style="font-size: 11px; margin-top: 10px;">This is a computer-generated invoice. No signature required.</p>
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
      showTaxBreakdown: true,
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
        settings.showTaxBreakdown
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
