import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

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
  tax: number;
  total: number;
  paymentMethod: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
}

@Injectable({ providedIn: 'root' })
export class InvoiceService {
  
  async downloadInvoice(data: InvoiceData, format: 'format1' | 'format2' | 'format3'): Promise<void> {
    const template = this.getInvoiceTemplate(data, format);
    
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
      await new Promise(resolve => setTimeout(resolve, 100));

      // Convert HTML to canvas
      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      // Create PDF
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      // Add image to PDF
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');

      // Download PDF
      const fileName = `Invoice-${data.orderNumber || data.orderId}-${new Date().getTime()}.pdf`;
      pdf.save(fileName);

      // Clean up
      document.body.removeChild(tempDiv);
    } catch (error) {
      console.error('Error generating PDF:', error);
      // Fallback to print if PDF generation fails
      this.printInvoice(data, format);
      document.body.removeChild(tempDiv);
    }
  }

  printInvoice(data: InvoiceData, format: 'format1' | 'format2' | 'format3'): void {
    const template = this.getInvoiceTemplate(data, format);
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

  private getInvoiceTemplate(data: InvoiceData, format: string): string {
    switch (format) {
      case 'format1':
        return this.getFormat1Template(data);
      case 'format2':
        return this.getFormat2Template(data);
      case 'format3':
        return this.getFormat3Template(data);
      default:
        return this.getFormat1Template(data);
    }
  }

  private getFormat1Template(data: InvoiceData): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; }
    .invoice-container { max-width: 800px; margin: 0 auto; background: white; }
    .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 20px; margin-bottom: 20px; }
    .header h1 { font-size: 24px; margin-bottom: 10px; }
    .header p { color: #666; }
    .info-section { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .info-box { flex: 1; }
    .info-box h3 { font-size: 14px; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
    .info-box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table th, table td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
    table th { background: #f5f5f5; font-weight: bold; }
    .text-right { text-align: right; }
    .totals { margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 8px 0; }
    .total-row.final { border-top: 2px solid #333; font-weight: bold; font-size: 16px; margin-top: 10px; }
    .footer { margin-top: 30px; text-align: center; color: #666; font-size: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <h1>INVOICE</h1>
      <p>${data.storeName || 'Store'}</p>
      <p>Invoice #: ${data.orderNumber || data.orderId}</p>
      <p>Date: ${this.formatDate(data.date)}</p>
    </div>
    
    <div class="info-section">
      <div class="info-box">
        <h3>Bill To:</h3>
        <p><strong>${data.customer.name}</strong></p>
        ${data.customer.phone ? `<p>Phone: ${data.customer.phone}</p>` : ''}
        ${data.customer.email ? `<p>Email: ${data.customer.email}</p>` : ''}
        ${data.customer.address ? `<p>${data.customer.address}</p>` : ''}
        ${data.customer.city ? `<p>${data.customer.city}, ${data.customer.state || ''} ${data.customer.pin || ''}</p>` : ''}
      </div>
      ${data.storeAddress ? `
      <div class="info-box">
        <h3>From:</h3>
        <p><strong>${data.storeName || 'Store'}</strong></p>
        <p>${data.storeAddress}</p>
        ${data.storePhone ? `<p>Phone: ${data.storePhone}</p>` : ''}
        ${data.storeEmail ? `<p>Email: ${data.storeEmail}</p>` : ''}
      </div>
      ` : ''}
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
        ${data.items.map(item => `
          <tr>
            <td>${item.name}</td>
            <td>${item.sku || '-'}</td>
            <td>${item.size || '-'}</td>
            <td class="text-right">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right">₹${item.total.toFixed(2)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    
    <div class="totals">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>₹${data.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>₹${data.shipping.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Tax:</span>
        <span>₹${data.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>Total:</span>
        <span>₹${data.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment Method: ${data.paymentMethod}</p>
      <p>Thank you for your business!</p>
    </div>
  </div>
</body>
</html>
    `;
  }

  private getFormat2Template(data: InvoiceData): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 30px; font-size: 13px; background: #f5f5f5; }
    .invoice-container { max-width: 900px; margin: 0 auto; background: white; padding: 40px; box-shadow: 0 0 20px rgba(0,0,0,0.1); }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #28a745; padding-bottom: 20px; margin-bottom: 30px; }
    .header-left h1 { font-size: 32px; color: #28a745; margin-bottom: 5px; }
    .header-left p { color: #666; font-size: 14px; }
    .header-right { text-align: right; }
    .invoice-number { font-size: 18px; font-weight: bold; color: #333; }
    .invoice-date { color: #666; margin-top: 5px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
    .info-box { background: #f8f9fa; padding: 15px; border-radius: 5px; }
    .info-box h3 { font-size: 14px; color: #28a745; margin-bottom: 10px; text-transform: uppercase; }
    .info-box p { margin: 5px 0; color: #333; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    table thead { background: #28a745; color: white; }
    table th, table td { padding: 12px; text-align: left; }
    table th { font-weight: 600; }
    table tbody tr:nth-child(even) { background: #f8f9fa; }
    table tbody tr:hover { background: #e9ecef; }
    .text-right { text-align: right; }
    .totals-box { background: #f8f9fa; padding: 20px; border-radius: 5px; margin-top: 20px; }
    .total-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #dee2e6; }
    .total-row.final { border-top: 2px solid #28a745; border-bottom: none; font-weight: bold; font-size: 18px; color: #28a745; margin-top: 10px; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 2px solid #dee2e6; text-align: center; color: #666; }
    .payment-badge { display: inline-block; background: #28a745; color: white; padding: 5px 15px; border-radius: 20px; font-size: 12px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <div class="header-left">
        <h1>INVOICE</h1>
        <p>${data.storeName || 'Store Name'}</p>
        ${data.storeAddress ? `<p style="font-size: 12px;">${data.storeAddress}</p>` : ''}
      </div>
      <div class="header-right">
        <div class="invoice-number">Invoice #${data.orderNumber || data.orderId}</div>
        <div class="invoice-date">Date: ${this.formatDate(data.date)}</div>
      </div>
    </div>
    
    <div class="info-grid">
      <div class="info-box">
        <h3>Bill To</h3>
        <p><strong>${data.customer.name}</strong></p>
        ${data.customer.phone ? `<p>📞 ${data.customer.phone}</p>` : ''}
        ${data.customer.email ? `<p>✉️ ${data.customer.email}</p>` : ''}
        ${data.customer.address ? `<p>📍 ${data.customer.address}</p>` : ''}
        ${data.customer.city ? `<p>${data.customer.city}, ${data.customer.state || ''} ${data.customer.pin || ''}</p>` : ''}
      </div>
      ${data.storeAddress ? `
      <div class="info-box">
        <h3>Store Information</h3>
        <p><strong>${data.storeName || 'Store'}</strong></p>
        <p>${data.storeAddress}</p>
        ${data.storePhone ? `<p>📞 ${data.storePhone}</p>` : ''}
        ${data.storeEmail ? `<p>✉️ ${data.storeEmail}</p>` : ''}
      </div>
      ` : ''}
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
        ${data.items.map((item, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${item.name}</td>
            <td>${item.sku || '-'}</td>
            <td>${item.size || '-'}</td>
            <td class="text-right">${item.quantity}</td>
            <td class="text-right">₹${item.unitPrice.toFixed(2)}</td>
            <td class="text-right"><strong>₹${item.total.toFixed(2)}</strong></td>
          </tr>
        `).join('')}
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
      <div class="total-row">
        <span>Tax (GST):</span>
        <span>₹${data.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>Grand Total:</span>
        <span>₹${data.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <div class="payment-badge">Paid via ${data.paymentMethod}</div>
      <p style="margin-top: 20px;">Thank you for your purchase! We appreciate your business.</p>
      <p style="font-size: 11px; margin-top: 10px;">This is a computer-generated invoice. No signature required.</p>
    </div>
  </div>
</body>
</html>
    `;
  }

  private getFormat3Template(data: InvoiceData): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${data.orderNumber || data.orderId}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Courier New', monospace; padding: 15px; font-size: 11px; }
    .invoice-container { max-width: 300px; margin: 0 auto; }
    .header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px; }
    .header h1 { font-size: 16px; margin-bottom: 5px; }
    .header p { font-size: 9px; }
    .info { margin-bottom: 10px; }
    .info p { margin: 2px 0; font-size: 10px; }
    .divider { border-top: 1px dashed #000; margin: 10px 0; }
    table { width: 100%; font-size: 10px; }
    table td { padding: 3px 0; }
    .item-row { border-bottom: 1px dotted #ccc; }
    .text-right { text-align: right; }
    .totals { margin-top: 10px; }
    .total-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 10px; }
    .total-row.final { border-top: 1px solid #000; font-weight: bold; margin-top: 5px; padding-top: 5px; }
    .footer { margin-top: 15px; text-align: center; font-size: 9px; border-top: 1px dashed #000; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="invoice-container">
    <div class="header">
      <h1>${data.storeName || 'STORE'}</h1>
      <p>INVOICE</p>
      <p>#${data.orderNumber || data.orderId}</p>
      <p>${this.formatDate(data.date)}</p>
    </div>
    
    <div class="info">
      <p><strong>Customer:</strong> ${data.customer.name}</p>
      ${data.customer.phone ? `<p>Phone: ${data.customer.phone}</p>` : ''}
      ${data.customer.address ? `<p>${data.customer.address}</p>` : ''}
      ${data.customer.city ? `<p>${data.customer.city}, ${data.customer.state || ''}</p>` : ''}
    </div>
    
    <div class="divider"></div>
    
    <table>
      <tbody>
        ${data.items.map(item => `
          <tr class="item-row">
            <td>
              ${item.name}<br>
              <small>${item.sku || ''} ${item.size ? '| Size: ' + item.size : ''}</small>
            </td>
            <td class="text-right">
              ${item.quantity} x ₹${item.unitPrice.toFixed(2)}<br>
              <strong>₹${item.total.toFixed(2)}</strong>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    
    <div class="divider"></div>
    
    <div class="totals">
      <div class="total-row">
        <span>Subtotal:</span>
        <span>₹${data.subtotal.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Shipping:</span>
        <span>₹${data.shipping.toFixed(2)}</span>
      </div>
      <div class="total-row">
        <span>Tax:</span>
        <span>₹${data.tax.toFixed(2)}</span>
      </div>
      <div class="total-row final">
        <span>TOTAL:</span>
        <span>₹${data.total.toFixed(2)}</span>
      </div>
    </div>
    
    <div class="footer">
      <p>Payment: ${data.paymentMethod}</p>
      <p>Thank You!</p>
    </div>
  </div>
</body>
</html>
    `;
  }

  private formatDate(date: Date): string {
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }
}

