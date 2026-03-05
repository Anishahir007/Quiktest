import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface TaSheetDownloadData {
  taNumber: string;
  salesOrderNumber: string;
  creationDate: string;
  buyerEntity: string;
  overallOrderDeadline: string;
  masterDispatchDate: string;
  linkedStyles: Array<{ styleNo: string; sampleName: string; totalQty: number }>;
  procurementWorkflow: Array<{
    srNo: number;
    aggregateQuantity: number;
    reqSheetDate: string;
    approvedDate: string;
    poRaisedDate: string;
    poDeliveryDate: string;
  }>;
  productionCycle: Array<{
    stepName: string;
    active: boolean;
    batchStartDate: string;
    targetCompletionDate: string;
  }>;
  storeName?: string;
}

@Injectable({ providedIn: 'root' })
export class TaSheetDownloadService {
  async downloadTaSheet(data: TaSheetDownloadData): Promise<void> {
    const template = this.getTaSheetTemplate(data);

    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm';
    tempDiv.style.padding = '16px';
    tempDiv.style.backgroundColor = 'white';
    tempDiv.style.fontFamily = 'Arial, sans-serif';
    tempDiv.innerHTML = template;
    document.body.appendChild(tempDiv);

    try {
      await new Promise((resolve) => setTimeout(resolve, 150));

      const canvas = await html2canvas(tempDiv, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      let imgW = pageW;
      let imgH = (canvas.height * pageW) / canvas.width;
      if (imgH > pageH) {
        const scale = pageH / imgH;
        imgH = pageH;
        imgW = pageW * scale;
      }

      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, imgW, imgH, '', 'FAST');

      const fileName = `T&A-Sheet-${data.taNumber.replace(/\s+/g, '-')}-${new Date().getTime()}.pdf`;
      pdf.save(fileName);

      document.body.removeChild(tempDiv);
    } catch (error) {
      console.error('T&A PDF error:', error);
      if (document.body.contains(tempDiv)) document.body.removeChild(tempDiv);
      throw error;
    }
  }

  private formatDate(d: string): string {
    if (!d) return '—';
    const date = new Date(d);
    if (isNaN(date.getTime())) return d;
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  }

  private getTaSheetTemplate(data: TaSheetDownloadData): string {
    const fmt = (s: string) => (s ? this.formatDate(s) : '—');

    const stylesRows = data.linkedStyles
      .map(
        (s) => `
        <tr>
          <td>${s.styleNo || '—'}</td>
          <td>${s.sampleName || '—'}</td>
          <td class="text-right">${s.totalQty ?? 0}</td>
        </tr>`
      )
      .join('') || '<tr><td colspan="3" class="muted">No styles linked</td></tr>';

    const procRows = data.procurementWorkflow
      .map(
        (r) => `
        <tr>
          <td>${r.srNo}</td>
          <td class="text-right">${r.aggregateQuantity ?? ''}</td>
          <td>${fmt(r.reqSheetDate)}</td>
          <td>${fmt(r.approvedDate)}</td>
          <td>${fmt(r.poRaisedDate)}</td>
          <td>${fmt(r.poDeliveryDate)}</td>
        </tr>`
      )
      .join('') || '<tr><td colspan="6" class="muted">No entries</td></tr>';

    const cycleRows = data.productionCycle
      .map(
        (r) => `
        <tr>
          <td>${r.active ? 'Yes' : 'No'}</td>
          <td>${r.stepName || '—'}</td>
          <td>${r.active ? fmt(r.batchStartDate) : '—'}</td>
          <td>${r.active ? fmt(r.targetCompletionDate) : '—'}</td>
        </tr>`
      )
      .join('');

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>T&A Sheet - ${data.taNumber}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-size: 11px; color: #1e293b; }
    .container { max-width: 100%; }
    .header { border-bottom: 3px solid #02934d; padding-bottom: 12px; margin-bottom: 14px; }
    .title { font-size: 18px; font-weight: bold; color: #02934d; margin-bottom: 4px; }
    .subtitle { font-size: 9px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
    .meta { display: flex; flex-wrap: wrap; gap: 20px 32px; margin-top: 10px; }
    .meta-item { }
    .meta-label { font-size: 9px; color: #64748b; text-transform: uppercase; }
    .meta-value { font-weight: 600; color: #0f172a; }
    .section { margin-bottom: 14px; }
    .section-title { font-size: 10px; font-weight: bold; color: #475569; text-transform: uppercase; margin-bottom: 6px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th { background: #02934d; color: white; padding: 6px 8px; text-align: left; font-weight: 600; }
    td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) { background: #f8fafc; }
    .text-right { text-align: right; }
    .muted { color: #94a3b8; font-style: italic; }
    .footer { margin-top: 16px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 9px; color: #94a3b8; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="title">T&A MASTER SHEET (ORDER-WISE CRITICAL PATH)</div>
      <div class="subtitle">Time &amp; Action – Invoice / Export</div>
      <div class="meta">
        <div class="meta-item">
          <div class="meta-label">T&A Number</div>
          <div class="meta-value">${data.taNumber}</div>
        </div>
        <div class="meta-item">
          <div class="meta-label">Sales Order</div>
          <div class="meta-value">${data.salesOrderNumber}</div>
        </div>
        <div class="meta-item">
          <div class="meta-label">Creation Date</div>
          <div class="meta-value">${fmt(data.creationDate)}</div>
        </div>
        <div class="meta-item">
          <div class="meta-label">Buyer Entity</div>
          <div class="meta-value">${data.buyerEntity || '—'}</div>
        </div>
        <div class="meta-item">
          <div class="meta-label">Overall Order Deadline</div>
          <div class="meta-value">${fmt(data.overallOrderDeadline)}</div>
        </div>
        <div class="meta-item">
          <div class="meta-label">Master Dispatch Date</div>
          <div class="meta-value">${fmt(data.masterDispatchDate)}</div>
        </div>
        ${data.storeName ? `<div class=\"meta-item\"><div class=\"meta-label\">Store</div><div class=\"meta-value\">${data.storeName}</div></div>` : ''}
      </div>
    </div>

    <div class="section">
      <div class="section-title">Styles Linked to This Order T&A</div>
      <table>
        <thead><tr><th>Style No</th><th>Sample Name</th><th class="text-right">Total Qty</th></tr></thead>
        <tbody>${stylesRows}</tbody>
      </table>
    </div>

    <div class="section">
      <div class="section-title">Order-Level Procurement Workflow</div>
      <table>
        <thead>
          <tr>
            <th>Sr No</th>
            <th class="text-right">Aggregate Qty</th>
            <th>Req Sheet Date</th>
            <th>Approved Date</th>
            <th>PO Raised Date</th>
            <th>PO Delivery Date</th>
          </tr>
        </thead>
        <tbody>${procRows}</tbody>
      </table>
    </div>

    <div class="section">
      <div class="section-title">Standard Production Cycle (Order-Wise)</div>
      <table>
        <thead>
          <tr>
            <th>Active</th>
            <th>Process Stage</th>
            <th>Batch Start Date</th>
            <th>Target Completion Date</th>
          </tr>
        </thead>
        <tbody>${cycleRows}</tbody>
      </table>
    </div>

    <div class="footer">
      This is a computer-generated T&A Sheet. Generated on ${this.formatDate(new Date().toISOString())}.
    </div>
  </div>
</body>
</html>`;
  }
}
