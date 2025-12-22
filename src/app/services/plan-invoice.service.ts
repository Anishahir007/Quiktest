import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface PlanInvoiceData {
  invoiceNumber: string;
  date: Date;
  store: {
    name: string;
    slug: string;
    email: string;
    phone: string;
    address?: string;
    gstin?: string;
  };
  plan: {
    name: string;
    moduleType: string;
    period: number;
    basePrice: number;
    discountPercent?: number;
    discountAmount?: number;
    totalAmount: number;
    validityDate: Date;
  };
  adminInfo?: {
    name?: string;
    email?: string;
  };
}

@Injectable({
  providedIn: 'root'
})
export class PlanInvoiceService {

  async downloadInvoice(data: PlanInvoiceData): Promise<void> {
    const template = this.getInvoiceTemplate(data);

    // Create a temporary hidden div to render the invoice
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm'; // A4 width
    tempDiv.style.padding = '20px';
    tempDiv.style.backgroundColor = 'white';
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
        backgroundColor: '#ffffff',
      });

      // Create PDF
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      // Add image to PDF
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');

      // Download PDF
      const fileName = `Plan-Invoice-${data.invoiceNumber}-${new Date().getTime()}.pdf`;
      pdf.save(fileName);

      // Wait a bit to ensure download is triggered
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Clean up
      document.body.removeChild(tempDiv);
    } catch (error) {
      console.error('Error generating PDF:', error);
      // Fallback to print if PDF generation fails
      this.printInvoice(data);
      document.body.removeChild(tempDiv);
    }
  }

  async printInvoice(data: PlanInvoiceData): Promise<void> {
    const template = this.getInvoiceTemplate(data);
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow popups to print invoice');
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

  private getInvoiceTemplate(data: PlanInvoiceData): string {
    const formatDate = (date: Date): string => {
      return new Date(date).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    };

    const formatCurrency = (amount: number): string => {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0
      }).format(amount);
    };

    const periodText = data.plan.period === 0 
      ? 'Free Trial (No Time Limit)' 
      : `${data.plan.period} Year${data.plan.period > 1 ? 's' : ''}`;

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Plan Invoice - ${data.invoiceNumber}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Arial', sans-serif; padding: 15px; font-size: 11px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 30px; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
    .header-section { border-bottom: 3px solid #0c9349; padding-bottom: 20px; margin-bottom: 25px; }
    .company-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px; }
    .company-info { flex: 1; }
    .company-name { font-size: 24px; font-weight: bold; color: #0c9349; margin-bottom: 8px; }
    .company-details { font-size: 11px; color: #333; line-height: 1.6; }
    .invoice-title { text-align: center; font-size: 20px; font-weight: bold; color: #0c9349; margin: 15px 0; }
    .invoice-meta { display: flex; justify-content: space-between; margin-bottom: 15px; padding: 15px; background: #f9f9f9; border-radius: 5px; }
    .billing-section { display: grid; grid-template-columns: 1fr 1fr; gap: 25px; margin-bottom: 30px; }
    .billing-box { padding: 15px; border: 1px solid #ddd; border-radius: 5px; background: #fafafa; }
    .section-title { font-weight: bold; color: #0c9349; margin-bottom: 10px; font-size: 13px; border-bottom: 2px solid #0c9349; padding-bottom: 5px; }
    .plan-details { margin-top: 25px; }
    .plan-item { padding: 15px; background: #f9f9f9; border-left: 4px solid #0c9349; margin-bottom: 15px; border-radius: 5px; }
    .plan-name { font-size: 18px; font-weight: bold; color: #0c9349; margin-bottom: 10px; }
    .plan-info { font-size: 11px; color: #555; line-height: 1.8; }
    .totals-section { margin-top: 25px; display: flex; justify-content: flex-end; }
    .totals-table { width: 300px; border: 1px solid #ddd; border-radius: 5px; overflow: hidden; }
    .totals-table td { padding: 10px 15px; border-bottom: 1px solid #eee; }
    .totals-table tr:last-child td { border-bottom: none; }
    .grand-total { font-size: 16px; font-weight: bold; color: #0c9349; background: #f0f9f4; border-top: 3px solid #0c9349 !important; }
    .footer { margin-top: 40px; text-align: center; color: #666; font-size: 10px; border-top: 2px solid #eee; padding-top: 20px; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 15px; background: #0c9349; color: white; font-size: 10px; font-weight: bold; }
    .highlight { background: #fff9e6; padding: 2px 6px; border-radius: 3px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header-section">
      <div class="company-header">
        <div class="company-info">
          <div class="company-name">QUIKLOG</div>
          <div class="company-details">
            Plan Purchase Invoice<br>
            Email: support@quiklog.co<br>
            Website: www.quiklog.co
          </div>
        </div>
        <div class="text-right">
          <div class="invoice-title">SUBSCRIPTION PLAN INVOICE</div>
          <div class="invoice-meta">
            <div>
              <strong>Invoice No:</strong><br>
              <span style="font-size: 13px;">${data.invoiceNumber}</span>
            </div>
            <div style="margin-left: 20px;">
              <strong>Date:</strong><br>
              <span style="font-size: 13px;">${formatDate(data.date)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="billing-section">
      <div class="billing-box">
        <div class="section-title">Bill To</div>
        <div style="font-size: 12px; line-height: 1.8;">
          <strong>${data.store.name}</strong><br>
          ${data.store.slug ? `Store ID: ${data.store.slug}<br>` : ''}
          ${data.store.email ? `Email: ${data.store.email}<br>` : ''}
          ${data.store.phone ? `Phone: ${data.store.phone}<br>` : ''}
          ${data.store.address ? `${data.store.address}<br>` : ''}
          ${data.store.gstin ? `GSTIN: ${data.store.gstin}` : ''}
        </div>
      </div>
      <div class="billing-box">
        <div class="section-title">Plan Details</div>
        <div style="font-size: 12px; line-height: 1.8;">
          <strong>Plan Type:</strong> ${data.plan.name}<br>
          <strong>Module:</strong> ${data.plan.moduleType.charAt(0).toUpperCase() + data.plan.moduleType.slice(1)}<br>
          <strong>Period:</strong> ${periodText}<br>
          <strong>Valid Until:</strong> ${formatDate(data.plan.validityDate)}
        </div>
      </div>
    </div>

    <div class="plan-details">
      <div class="plan-item">
        <div class="plan-name">${data.plan.name} Plan - ${periodText}</div>
        <div class="plan-info">
          <table style="width: 100%; margin-top: 10px;">
            <tr>
              <td style="padding: 8px 0;">Base Price:</td>
              <td class="text-right" style="padding: 8px 0;">${formatCurrency(data.plan.basePrice)}</td>
            </tr>
            ${data.plan.period > 0 ? `
            <tr>
              <td style="padding: 8px 0;">Period (${periodText}):</td>
              <td class="text-right" style="padding: 8px 0;">${formatCurrency(data.plan.basePrice * data.plan.period)}</td>
            </tr>
            ` : ''}
            ${data.plan.discountPercent && data.plan.discountPercent > 0 ? `
            <tr>
              <td style="padding: 8px 0;">Discount (${data.plan.discountPercent}%):</td>
              <td class="text-right" style="padding: 8px 0; color: #28a745; font-weight: bold;">-${formatCurrency(data.plan.discountAmount || 0)}</td>
            </tr>
            ` : ''}
          </table>
        </div>
      </div>
    </div>

    <div class="totals-section">
      <table class="totals-table">
        <tr>
          <td><strong>Subtotal:</strong></td>
          <td class="text-right">${formatCurrency(data.plan.basePrice * (data.plan.period || 1))}</td>
        </tr>
        ${data.plan.discountPercent && data.plan.discountPercent > 0 ? `
        <tr>
          <td><strong>Discount:</strong></td>
          <td class="text-right" style="color: #28a745;">-${formatCurrency(data.plan.discountAmount || 0)}</td>
        </tr>
        ` : ''}
        <tr class="grand-total">
          <td><strong>Total Amount:</strong></td>
          <td class="text-right">${formatCurrency(data.plan.totalAmount)}</td>
        </tr>
      </table>
    </div>

    <div class="footer">
      <p><strong>Thank you for choosing Quiklog!</strong></p>
      <p style="margin-top: 10px;">
        This invoice is generated for the subscription plan purchase. 
        For any queries, please contact us at support@quiklog.co
      </p>
      <p style="margin-top: 15px; font-size: 9px; color: #999;">
        Invoice generated on ${formatDate(new Date())} | Quiklog Subscription Services
      </p>
    </div>
  </div>
</body>
</html>`;
  }

  generateInvoiceNumber(): string {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 1000);
    return `PLAN-${timestamp}-${random}`;
  }
}
