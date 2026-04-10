import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { InvoiceData } from './invoice.service';

@Injectable({ providedIn: 'root' })
export class PoSalesInvoiceService {
  async downloadPoSalesInvoice(data: InvoiceData): Promise<void> {
    const template = this.getTemplate(data);
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.style.width = '210mm';
    tempDiv.style.padding = '8px';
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
        backgroundColor: '#ffffff'
      });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, '', 'FAST');
      const fileName = `PO-Sales-Order-${data.orderNumber || data.orderId}-${Date.now()}.pdf`;
      pdf.save(fileName);
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  private normalizeSize(v: any): string {
    return String(v || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }

  private sizeOrderFromItem(item: any): string[] {
    if (!item?.isSet) return [];
    if (Array.isArray(item?.sizeQuantities) && item.sizeQuantities.length) {
      const out: string[] = item.sizeQuantities
        .map((sq: any) => this.normalizeSize(sq?.label ?? sq?.size ?? sq?.name))
        .filter(Boolean);
      return [...new Set<string>(out)];
    }
    const raw: any[] = Array.isArray(item?.selectedSetSizes)
      ? item.selectedSetSizes
      : Array.isArray(item?.sizes)
      ? item.sizes
      : [];
    const normalized: string[] = raw.map((s: any) => this.normalizeSize(s)).filter(Boolean);
    return [...new Set<string>(normalized)];
  }

  private buildSizeMapForItem(item: any): Record<string, number> {
    const out: Record<string, number> = {};
    if (!item?.isSet) return out;
    const qty = Number(item?.quantity || 0);
    const sq = Array.isArray(item?.sizeQuantities) ? item.sizeQuantities : [];
    if (sq.length) {
      for (const row of sq) {
        const key = this.normalizeSize(row?.label ?? row?.size ?? row?.name);
        const val = Number(row?.qty ?? row?.quantity ?? 0);
        if (key && val > 0) out[key] = (out[key] || 0) + val;
      }
      return out;
    }
    const sizes = this.sizeOrderFromItem(item);
    for (const s of sizes) out[s] = (out[s] || 0) + qty;
    return out;
  }

  private getTemplate(data: InvoiceData): string {
    const rowSizeMaps = data.items.map((item: any) => this.buildSizeMapForItem(item));
    const allSizeKeys = Array.from(new Set(rowSizeMaps.flatMap((m) => Object.keys(m))));
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const item of data.items) {
      for (const k of this.sizeOrderFromItem(item)) {
        if (allSizeKeys.includes(k) && !seen.has(k)) {
          seen.add(k);
          ordered.push(k);
        }
      }
    }
    ordered.push(...allSizeKeys.filter((k) => !seen.has(k)).sort((a, b) => a.localeCompare(b)));
    const sizeCols = ordered.length ? ordered : ['SIZE'];

    const rows = data.items
      .map((item: any, i: number) => {
        const sizeMap = rowSizeMaps[i] || {};
        const totalPcs = Object.values(sizeMap).reduce((s, n) => s + Number(n || 0), 0) || Number(item?.quantity || 0);
        const rate = totalPcs > 0 ? Number(item?.total || 0) / totalPcs : Number(item?.unitPrice || 0);
        return `
          <tr>
            <td class="c">${i + 1}</td>
            <td>${String(item?.sku || '-')}</td>
            <td>${String(item?.color || '-')}</td>
            <td class="c">${String(item?.hsn || '621142')}</td>
            ${sizeCols.map((s) => `<td class="c">${sizeMap[s] ?? ''}</td>`).join('')}
            <td class="c">${totalPcs}</td>
            <td class="r">${rate.toFixed(2)}</td>
            <td class="r">${Number(item?.total || 0).toFixed(2)}</td>
          </tr>
        `;
      })
      .join('');

    const grandPcs = data.items.reduce((s, item: any, i: number) => {
      const m = rowSizeMaps[i] || {};
      const rowPcs = Object.values(m).reduce((x, n) => x + Number(n || 0), 0) || Number(item?.quantity || 0);
      return s + rowPcs;
    }, 0);

    return `
<div class="po-sales-root">
  <style>
    .po-sales-root, .po-sales-root * { box-sizing: border-box; }
    .po-sales-root { margin: 0; font-family: Arial, sans-serif; font-size: 10px; color: #111; }
    .po-sales-root .sheet { border: 1px solid #111; width: 100%; }
    .po-sales-root .head { display: grid; grid-template-columns: 2fr 1fr; border-bottom: 1px solid #111; min-height: 90px; }
    .po-sales-root .left, .po-sales-root .right { padding: 6px 8px; }
    .po-sales-root .title { text-align: center; border-top: 1px solid #111; border-bottom: 1px solid #111; padding: 6px; font-size: 24px; font-weight: 700; letter-spacing: .8px; }
    .po-sales-root .meta { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .po-sales-root .meta > div { padding: 6px 8px; min-height: 72px; }
    .po-sales-root .meta > div:first-child { border-right: 1px solid #111; }
    .po-sales-root .kv { display: grid; grid-template-columns: 95px 1fr; margin-bottom: 3px; }
    .po-sales-root .party-wrap { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #111; }
    .po-sales-root .party { min-height: 90px; padding: 6px 8px; }
    .po-sales-root .party:first-child { border-right: 1px solid #111; }
    .po-sales-root .party h4 { margin: 0 0 4px; text-align: center; font-size: 11px; border-bottom: 1px solid #111; padding-bottom: 2px; }
    .po-sales-root table { width: 100%; border-collapse: collapse; }
    .po-sales-root th, .po-sales-root td { border: 1px solid #111; padding: 3px; }
    .po-sales-root th { background: #f4f4f4; font-weight: 700; }
    .po-sales-root .c { text-align: center; }
    .po-sales-root .r { text-align: right; }
  </style>
  <div class="sheet">
    <div class="head">
      <div class="left">
        <div style="font-size:20px;font-weight:800;text-transform:uppercase;">${data.storeName || 'COMPANY NAME'}</div>
        <div>${data.storeAddress || '-'}</div>
        <div>Contact: ${data.storePhone || '-'} ${data.storeEmail ? `, ${data.storeEmail}` : ''}</div>
        <div><strong>GSTIN : ${data.storeGstin || '-'}</strong></div>
      </div>
      <div class="right c">
        ${data.storeLogo ? `<img src="${data.storeLogo}" alt="logo" style="max-width:140px;max-height:70px;" />` : '<strong>LOGO</strong>'}
      </div>
    </div>

    <div class="title">PO SALES ORDER</div>

    <div class="meta">
      <div>
        <div class="kv"><strong>Invoice No</strong><span>: ${data.orderNumber || data.orderId}</span></div>
        <div class="kv"><strong>Date</strong><span>: ${new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(data.date)}</span></div>
        <div class="kv"><strong>E-Way Bill No</strong><span>: -</span></div>
      </div>
      <div>
        <div class="kv"><strong>Transport</strong><span>: ${data.customer.transporterName || '-'}</span></div>
        <div class="kv"><strong>Trans. Gst No</strong><span>: ${data.customer.transporterGstin || '-'}</span></div>
        <div class="kv"><strong>Place of Supply</strong><span>: ${data.customer.billTo?.state || data.customer.state || '-'}</span></div>
        <div class="kv"><strong>Agent</strong><span>: ${(data.customer as any)?.agentName || '-'}</span></div>
      </div>
    </div>

    <div class="party-wrap">
      <div class="party">
        <h4>Details Of Receiver (Billed to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${data.customer.billTo?.name || data.customer.name || '-'}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${data.customer.billTo?.address || data.customer.address || '-'}</span></div>
        <div class="kv"><strong>City</strong><span>: ${(data.customer.billTo?.city || data.customer.city || '-')}, ${(data.customer.billTo?.state || data.customer.state || '-')}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${data.customer.billTo?.pin || data.customer.pin || '-'}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${data.customer.billTo?.gstin || data.customer.gstin || '-'}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${data.customer.billTo?.phone || data.customer.phone || '-'}</span></div>
      </div>
      <div class="party">
        <h4>Details Of Consignee (Shipped to)</h4>
        <div class="kv"><strong>Name</strong><span>: ${data.customer.shipTo?.name || data.customer.name || '-'}</span></div>
        <div class="kv"><strong>Address</strong><span>: ${data.customer.shipTo?.address || data.customer.address || '-'}</span></div>
        <div class="kv"><strong>City</strong><span>: ${(data.customer.shipTo?.city || data.customer.city || '-')}, ${(data.customer.shipTo?.state || data.customer.state || '-')}</span></div>
        <div class="kv"><strong>PIN</strong><span>: ${data.customer.shipTo?.pin || data.customer.pin || '-'}</span></div>
        <div class="kv"><strong>GSTIN No</strong><span>: ${data.customer.shipTo?.gstin || data.customer.gstin || '-'}</span></div>
        <div class="kv"><strong>Mob.</strong><span>: ${data.customer.shipTo?.phone || data.customer.phone || '-'}</span></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c">SR NO</th>
          <th>DESCRIPTION</th>
          <th>COLOR</th>
          <th class="c">HSN CODE</th>
          ${sizeCols.map((s) => `<th class="c">${s}</th>`).join('')}
          <th class="c">TOTAL PCS</th>
          <th class="r">RATE</th>
          <th class="r">GROSS AMT</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
        <tr>
          <td colspan="${4 + sizeCols.length}" class="r"><strong>TOTAL</strong></td>
          <td class="c"><strong>${grandPcs}</strong></td>
          <td></td>
          <td class="r"><strong>${Number(data.total || 0).toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>
  </div>
</div>
    `;
  }
}
