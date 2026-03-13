import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface StockTransferDeliveryNoteItem {
  description: string;
  hsn?: string;
  size?: string;
  quantity: number;
  rate: number;
  unit?: string;
  discountPercent?: number;
  amount: number;
}

export interface StockTransferDeliveryNoteData {
  /** Main store (head) info */
  storeName: string;
  storeAddress?: string;
  storeGstin?: string;
  storeContact?: string;
  storeStateName?: string;
  storeStateCode?: string;

  /** From / To location names + addresses */
  fromLocationName: string;
  fromAddress?: string;
  toLocationName: string;
  toAddress?: string;
  toStateName?: string;
  toStateCode?: string;
  toCity?: string;
  toPinCode?: string;
  toPhone?: string;
  toEmail?: string;
  toGstin?: string;
  placeOfSupply?: string;

  /** Header fields (right side meta table) */
  deliveryNoteNo: string;
  eWayBillNo?: string;
  dispatchDocNo: string;
  referenceNo?: string;
  dispatchedThrough?: string;
  destination?: string;
  lrNo?: string;
  vehicleNo?: string;

  printedAt: Date;

  /** Line items + totals */
  items: StockTransferDeliveryNoteItem[];
  totalQty: number;
  subTotal: number;
  cgstPercent: number;
  sgstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  roundOff: number;
  grandTotal: number;
}

@Injectable({ providedIn: 'root' })
export class StockTransferDeliveryNoteService {
  async downloadDeliveryNote(data: StockTransferDeliveryNoteData): Promise<void> {
    const template = this.buildTemplate(data);

    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm';
    tempDiv.style.padding = '10mm';
    tempDiv.style.backgroundColor = 'white';
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');

      const fileName = `Delivery-Note-${data.deliveryNoteNo || data.dispatchDocNo}-${Date.now()}.pdf`;
      pdf.save(fileName);
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  private buildTemplate(data: StockTransferDeliveryNoteData): string {
    const printedOn = this.formatPrintedOn(data.printedAt);

    const itemsHtml = data.items
      .map(
        (item, idx) => `
        <tr>
          <td class="cell-center">${idx + 1}</td>
          <td class="cell-left">
            ${item.description}${item.size ? ` (Size: ${item.size})` : ''}
          </td>
          <td class="cell-center">${item.hsn || ''}</td>
          <td class="cell-center">${item.quantity}</td>
          <td class="cell-center">${item.rate.toFixed(2)}</td>
          <td class="cell-center">${item.unit || 'Pcs'}</td>
          <td class="cell-center">${item.discountPercent ? item.discountPercent.toFixed(2) : ''}</td>
          <td class="cell-right">${item.amount.toFixed(2)}</td>
        </tr>`
      )
      .join('');

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Delivery Note - ${data.deliveryNoteNo}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 10px; color: #000; }
    .page { width: 190mm; margin: 0 auto; }
    .top-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2mm; }
    .store-block { font-size: 9px; line-height: 1.4; max-width: 120mm; }
    .store-title { font-weight: bold; text-transform: uppercase; font-size: 11px; }
    .printed-on { font-size: 9px; }
    .doc-title { text-align: center; font-weight: bold; margin: 1mm 0 2mm; }
    table.meta { width: 100%; border-collapse: collapse; margin-bottom: 2mm; }
    table.meta td { border: 1px solid #000; padding: 2px 4px; font-size: 8.5px; }
    table.meta td.label { width: 22%; font-weight: bold; }
    table.meta td.value { width: 28%; }
    .addr-row { display: flex; justify-content: space-between; margin: 2mm 0 3mm; }
    .addr-box { width: 49%; border: 1px solid #000; padding: 2mm; min-height: 26mm; font-size: 8.5px; }
    .addr-title { font-weight: bold; margin-bottom: 1mm; font-size: 9px; text-transform: uppercase; }
    .addr-name { font-weight: bold; margin-bottom: 0.5mm; }
    .addr-line { margin: 0; }
    .items-table { width: 100%; border-collapse: collapse; margin-top: 2mm; }
    .items-table th, .items-table td { border: 1px solid #000; padding: 3px 4px; font-size: 8.5px; }
    .items-table th { font-weight: bold; text-align: center; }
    .cell-center { text-align: center; }
    .cell-left { text-align: left; }
    .cell-right { text-align: right; }
    .summary-box { margin-top: 4mm; width: 40%; margin-left: auto; font-size: 8.5px; }
    .summary-row { display: flex; justify-content: space-between; padding: 2px 0; }
    .summary-row strong { font-weight: bold; }
    .footer-row { margin-top: 6mm; display: flex; justify-content: space-between; font-size: 9px; }
    .total-block { text-align: left; font-size: 9px; }
    .sign-block { text-align: right; font-size: 9px; }
  </style>
</head>
<body>
  <div class="page">
    <div class="top-row">
      <div class="store-block">
        <div class="store-title">${data.storeName}</div>
        ${data.storeAddress ? `<div class="addr-line">${data.storeAddress}</div>` : ''}
        ${
          data.storeStateName
            ? `<div class="addr-line">State Name : ${data.storeStateName}${
                data.storeStateCode ? `, Code : ${data.storeStateCode}` : ''
              }</div>`
            : ''
        }
        ${data.storeGstin ? `<div class="addr-line">GSTIN/UIN: ${data.storeGstin}</div>` : ''}
        ${data.storeContact ? `<div class="addr-line">${data.storeContact}</div>` : ''}
      </div>
      <div class="printed-on">Printed on ${printedOn}</div>
    </div>

    <div class="doc-title">DELIVERY NOTE</div>

    <table class="meta">
      <tr>
        <td class="label">Delivery Note No.</td>
        <td class="value">${data.deliveryNoteNo}</td>
        <td class="label">e-Way Bill No.</td>
        <td class="value">${data.eWayBillNo || ''}</td>
      </tr>
      <tr>
        <td class="label">Dispatch Doc No.</td>
        <td class="value">${data.dispatchDocNo}</td>
        <td class="label">Reference No.</td>
        <td class="value">${data.referenceNo || ''}</td>
      </tr>
      <tr>
        <td class="label">Dispatched Through</td>
        <td class="value">${data.dispatchedThrough || ''}</td>
        <td class="label">Destination</td>
        <td class="value">${data.destination || ''}</td>
      </tr>
      <tr>
        <td class="label">LR No.</td>
        <td class="value">${data.lrNo || ''}</td>
        <td class="label">Vehicle No.</td>
        <td class="value">${data.vehicleNo || ''}</td>
      </tr>
    </table>

    <div class="addr-row">
      <div class="addr-box">
        <div class="addr-title">Consignee (Ship to)</div>
        <div class="addr-name">${data.toLocationName}</div>
        ${
          data.toCity || data.toPinCode
            ? `<div class="addr-line">${[data.toCity, data.toPinCode].filter(Boolean).join(' - ')}</div>`
            : ''
        }
        ${data.toAddress ? `<div class="addr-line">${data.toAddress}</div>` : ''}
        ${data.toPhone ? `<div class="addr-line">MOBILE :- ${data.toPhone}</div>` : ''}
        ${data.toEmail ? `<div class="addr-line">E-MAIL :- ${data.toEmail}</div>` : ''}
        ${data.toGstin ? `<div class="addr-line">GSTIN/UIN : ${data.toGstin}</div>` : ''}
        ${
          data.toStateName
            ? `<div class="addr-line">State Name : ${data.toStateName}${
                data.toStateCode ? `, Code : ${data.toStateCode}` : ''
              }</div>`
            : ''
        }
      </div>
      <div class="addr-box">
        <div class="addr-title">Buyer (Bill to)</div>
        <div class="addr-name">${data.toLocationName}</div>
        ${
          data.toCity || data.toPinCode
            ? `<div class="addr-line">${[data.toCity, data.toPinCode].filter(Boolean).join(' - ')}</div>`
            : ''
        }
        ${data.toAddress ? `<div class="addr-line">${data.toAddress}</div>` : ''}
        ${data.toPhone ? `<div class="addr-line">MOBILE :- ${data.toPhone}</div>` : ''}
        ${data.toEmail ? `<div class="addr-line">E-MAIL :- ${data.toEmail}</div>` : ''}
        ${data.toGstin ? `<div class="addr-line">GSTIN/UIN : ${data.toGstin}</div>` : ''}
        ${
          data.toStateName
            ? `<div class="addr-line">State Name : ${data.toStateName}${
                data.toStateCode ? `, Code : ${data.toStateCode}` : ''
              }</div>`
            : ''
        }
        ${
          data.placeOfSupply
            ? `<div class="addr-line">Place of Supply : ${data.placeOfSupply}</div>`
            : ''
        }
      </div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th style="width: 6%;">Sl No.</th>
          <th>Description of Goods</th>
          <th style="width: 14%;">HSN/SAC</th>
          <th style="width: 10%;">Quantity</th>
          <th style="width: 10%;">Rate</th>
          <th style="width: 8%;">per</th>
          <th style="width: 8%;">Disc. %</th>
          <th style="width: 14%;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemsHtml}
        <tr>
          <td colspan="3" class="cell-right"><strong>Total</strong></td>
          <td class="cell-center"><strong>${data.totalQty}</strong></td>
          <td colspan="3"></td>
          <td class="cell-right"><strong>${data.subTotal.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="summary-box">
      <div class="summary-row">
        <span>C-GST ${data.cgstPercent.toFixed(1)}%</span>
        <span>${data.cgstAmount.toFixed(2)}</span>
      </div>
      <div class="summary-row">
        <span>S-GST ${data.sgstPercent.toFixed(1)}%</span>
        <span>${data.sgstAmount.toFixed(2)}</span>
      </div>
      <div class="summary-row">
        <span>Round Off</span>
        <span>${data.roundOff.toFixed(2)}</span>
      </div>
      <div class="summary-row">
        <strong>Total</strong>
        <strong>${data.grandTotal.toFixed(2)}</strong>
      </div>
    </div>

    <div class="footer-row">
      <div class="total-block">
        Total Quantity: ${data.totalQty}
      </div>
      <div class="sign-block">
        For ${data.storeName}<br/><br/><br/>
        Authorised Signatory
      </div>
    </div>
  </div>
</body>
</html>
    `;
  }

  private formatPrintedOn(d: Date): string {
    const datePart = d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
    const timePart = d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${datePart} at ${timePart}`;
  }
}

