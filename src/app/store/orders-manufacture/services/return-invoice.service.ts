import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
export interface ReturnInvoiceData {
  returnId: string;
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
  returnItems: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    reason: string;
    total: number;
  }>;
  returnSubtotal: number;
  returnTax: { cgst: number; sgst: number; igst: number; total: number };
  returnTotal: number;
  refundMethod: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
}

export interface CreditNoteData {
  creditNoteId: string;
  returnId: string;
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
    quantity: number;
    unitPrice: number;
    total: number;
  }>;
  subtotal: number;
  tax: { cgst: number; sgst: number; igst: number; total: number };
  total: number;
  reason?: string;
  notes?: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
}

export interface DebitNoteData {
  debitNoteId: string;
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
  amount: number;
  reason?: string;
  notes?: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
}

@Injectable({ providedIn: 'root' })
export class ReturnInvoiceService {
  
  async downloadReturnInvoice(data: ReturnInvoiceData): Promise<void> {
    const template = this.getReturnInvoiceTemplate(data);
    await this.renderPdf(template, `return-invoice-${data.returnId}.pdf`);
  }

  async downloadCreditNote(data: CreditNoteData): Promise<void> {
    const template = this.getCreditNoteTemplate(data);
    await this.renderPdf(template, `credit-note-${data.creditNoteId}.pdf`);
  }

  async downloadDebitNote(data: DebitNoteData): Promise<void> {
    const template = this.getDebitNoteTemplate(data);
    await this.renderPdf(template, `debit-note-${data.debitNoteId}.pdf`);
  }

  private getReturnInvoiceTemplate(data: ReturnInvoiceData): string {
    return `
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <!-- Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${data.storeName || 'Store'}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${data.storeAddress || ''}<br />
              Phone: ${data.storePhone || 'N/A'} · Email: ${data.storeEmail || 'N/A'}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #dc3545;">RETURN INVOICE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Return #: ${data.returnId}<br />
              Order #: ${data.orderId}<br />
              Date: ${data.date.toLocaleDateString('en-IN')}
            </div>
          </div>
        </div>

        <!-- Customer Info -->
        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Bill To:</h4>
          <div style="font-size: 13px; color: #555;">
            ${data.customer.name}<br />
            ${data.customer.address || ''}<br />
            ${data.customer.city || ''}, ${data.customer.state || ''} - ${data.customer.pin || ''}<br />
            Phone: ${data.customer.phone || 'N/A'}<br />
            Email: ${data.customer.email || 'N/A'}
          </div>
        </div>

        <!-- Return Items Table -->
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
          <thead>
            <tr style="background: #f8f9fa; border-bottom: 2px solid #dee2e6;">
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Item</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: center; font-weight: 600;">Qty</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Reason</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Unit Price</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${data.returnItems.map((item, index) => `
              <tr style="${index % 2 === 0 ? 'background: #f8f9fa;' : ''}">
                <td style="border: 1px solid #dee2e6; padding: 10px;">${item.name}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: center;">${item.quantity}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px;">${this.getReasonLabel(item.reason)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">₹${item.unitPrice.toFixed(2)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">₹${item.total.toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <!-- Return Summary -->
        <div style="margin-left: auto; width: 300px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Return Subtotal:</span>
            <span>₹${data.returnSubtotal.toFixed(2)}</span>
          </div>
          ${data.returnTax.cgst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>CGST:</span>
            <span>₹${data.returnTax.cgst.toFixed(2)}</span>
          </div>
          ` : ''}
          ${data.returnTax.sgst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>SGST:</span>
            <span>₹${data.returnTax.sgst.toFixed(2)}</span>
          </div>
          ` : ''}
          ${data.returnTax.igst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>IGST:</span>
            <span>₹${data.returnTax.igst.toFixed(2)}</span>
          </div>
          ` : ''}
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Total Tax:</span>
            <span>₹${data.returnTax.total.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333; margin-top: 8px;">
            <span style="font-weight: 600; font-size: 15px;">Return Total:</span>
            <span style="font-weight: 600; font-size: 15px; color: #dc3545;">₹${data.returnTotal.toFixed(2)}</span>
          </div>
        </div>

        <!-- Refund Method -->
        <div style="margin-top: 24px; padding: 16px; background: #fff3cd; border: 1px solid #ffc107; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600; margin-bottom: 4px;">Refund Method:</div>
          <div style="font-size: 14px; font-weight: 600; color: #333;">${this.getRefundMethodLabel(data.refundMethod)}</div>
        </div>

        <!-- Footer -->
        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This is a computer-generated return invoice.</div>
          <div style="margin-top: 8px;">Thank you for your business!</div>
        </div>
      </div>
    `;
  }

  private getCreditNoteTemplate(data: CreditNoteData): string {
    return `
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${data.storeName || 'Store'}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${data.storeAddress || ''}<br />
              Phone: ${data.storePhone || 'N/A'} · Email: ${data.storeEmail || 'N/A'}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #0d6efd;">CREDIT NOTE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Credit Note #: ${data.creditNoteId}<br />
              Return #: ${data.returnId}<br />
              Order #: ${data.orderNumber || data.orderId}<br />
              Date: ${data.date.toLocaleDateString('en-IN')}
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Issued To:</h4>
          <div style="font-size: 13px; color: #555;">
            ${data.customer.name}<br />
            ${data.customer.address || ''}<br />
            ${data.customer.city || ''}, ${data.customer.state || ''} - ${data.customer.pin || ''}<br />
            Phone: ${data.customer.phone || 'N/A'}<br />
            Email: ${data.customer.email || 'N/A'}
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
          <thead>
            <tr style="background: #f8f9fa; border-bottom: 2px solid #dee2e6;">
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: left; font-weight: 600;">Item</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: center; font-weight: 600;">Qty</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Unit Price</th>
              <th style="border: 1px solid #dee2e6; padding: 12px; text-align: right; font-weight: 600;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((item, index) => `
              <tr style="${index % 2 === 0 ? 'background: #f8f9fa;' : ''}">
                <td style="border: 1px solid #dee2e6; padding: 10px;">${item.name}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: center;">${item.quantity}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">₹${item.unitPrice.toFixed(2)}</td>
                <td style="border: 1px solid #dee2e6; padding: 10px; text-align: right;">₹${item.total.toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="margin-left: auto; width: 300px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Subtotal:</span>
            <span>₹${data.subtotal.toFixed(2)}</span>
          </div>
          ${data.tax.cgst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>CGST:</span>
            <span>₹${data.tax.cgst.toFixed(2)}</span>
          </div>` : ''}
          ${data.tax.sgst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>SGST:</span>
            <span>₹${data.tax.sgst.toFixed(2)}</span>
          </div>` : ''}
          ${data.tax.igst > 0 ? `
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>IGST:</span>
            <span>₹${data.tax.igst.toFixed(2)}</span>
          </div>` : ''}
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #dee2e6;">
            <span>Total Tax:</span>
            <span>₹${data.tax.total.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333; margin-top: 8px;">
            <span style="font-weight: 600; font-size: 15px;">Credit Value:</span>
            <span style="font-weight: 600; font-size: 15px; color: #0d6efd;">₹${data.total.toFixed(2)}</span>
          </div>
        </div>

        <div style="margin-top: 16px; padding: 16px; background: #e7f1ff; border: 1px solid #b6d4fe; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600;">Reason:</div>
          <div style="font-size: 13px; color: #333;">${data.reason || 'Order return credit.'}</div>
          ${data.notes ? `<div style="font-size: 12px; color: #666; margin-top: 8px;">${data.notes}</div>` : ''}
        </div>

        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This credit note can be redeemed against future purchases.</div>
          <div style="margin-top: 8px;">Thank you!</div>
        </div>
      </div>
    `;
  }

  private getDebitNoteTemplate(data: DebitNoteData): string {
    return `
      <div style="max-width: 800px; margin: 0 auto; padding: 24px; font-family: Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 16px;">
          <div>
            <h2 style="margin: 0; font-size: 24px; color: #333;">${data.storeName || 'Store'}</h2>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              ${data.storeAddress || ''}<br />
              Phone: ${data.storePhone || 'N/A'} · Email: ${data.storeEmail || 'N/A'}
            </div>
          </div>
          <div style="text-align: right;">
            <h3 style="margin: 0; font-size: 28px; color: #dc3545;">DEBIT NOTE</h3>
            <div style="font-size: 12px; color: #666; margin-top: 8px;">
              Debit Note #: ${data.debitNoteId}<br />
              Order #: ${data.orderNumber || data.orderId}<br />
              Date: ${data.date.toLocaleDateString('en-IN')}
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #333;">Customer:</h4>
          <div style="font-size: 13px; color: #555;">
            ${data.customer.name}<br />
            ${data.customer.address || ''}<br />
            ${data.customer.city || ''}, ${data.customer.state || ''} - ${data.customer.pin || ''}<br />
            Phone: ${data.customer.phone || 'N/A'}<br />
            Email: ${data.customer.email || 'N/A'}
          </div>
        </div>

        <div style="margin-left: auto; width: 320px; font-size: 13px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 2px solid #333; border-bottom: 2px solid #333;">
            <span style="font-weight: 600; font-size: 15px;">Debit Amount:</span>
            <span style="font-weight: 600; font-size: 15px; color: #dc3545;">₹${Number(data.amount || 0).toFixed(2)}</span>
          </div>
        </div>

        <div style="margin-top: 16px; padding: 16px; background: #fff5f5; border: 1px solid #fecaca; border-radius: 4px;">
          <div style="font-size: 13px; font-weight: 600;">Reason:</div>
          <div style="font-size: 13px; color: #333;">${data.reason || 'Amount due against tax invoice.'}</div>
          ${data.notes ? `<div style="font-size: 12px; color: #666; margin-top: 8px;">${data.notes}</div>` : ''}
        </div>

        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #dee2e6; text-align: center; font-size: 11px; color: #999;">
          <div>This is a system-generated debit note.</div>
          <div style="margin-top: 8px;">Please settle the due amount as per terms.</div>
        </div>
      </div>
    `;
  }

  private async renderPdf(template: string, filename: string): Promise<void> {
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm';
    tempDiv.style.padding = '20px';
    tempDiv.style.backgroundColor = 'white';
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      await new Promise(resolve => setTimeout(resolve, 500));

      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');
      pdf.save(filename);
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  private getReasonLabel(reason: string): string {
    const reasonMap: { [key: string]: string } = {
      'defective': 'Defective Product',
      'wrong-item': 'Wrong Item Received',
      'damaged': 'Damaged During Shipping',
      'not-as-described': 'Not As Described',
      'size-issue': 'Size Issue',
      'color-issue': 'Color Issue',
      'quality-issue': 'Quality Issue',
      'customer-request': 'Customer Request',
      'other': 'Other'
    };
    return reasonMap[reason] || reason;
  }

  private getRefundMethodLabel(method: string): string {
    const methodMap: { [key: string]: string } = {
      'cash': 'Cash',
      'card': 'Card',
      'upi': 'UPI',
      'wallet': 'Wallet',
      'credit-note': 'Credit Note'
    };
    return methodMap[method] || method;
  }
}

