import { Injectable } from '@angular/core';

export type PackingSlipPrintContext = {
  companyName?: string;
  companyAddress?: string;
  gstin?: string;
  contact?: string;
  email?: string;
  customerName?: string;
  orderNumber?: string;
  challanDateText?: string;
  billTo: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    pin?: string;
    gstin?: string;
    phone?: string;
  };
  shipTo: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    pin?: string;
    gstin?: string;
    phone?: string;
  };
  transportName?: string;
  transportGstin?: string;
  bookingCity?: string;
  haste?: string;
  agentName?: string;
  remark?: string;
};

@Injectable({ providedIn: 'root' })
export class ChallanInvoiceService {
  /**
   * Same transport / receiver GST rules as manufacturer POS + view-order (`customer.transporterName`, `customer.gstNumber` for transporter GST).
   * `crmCustomer` = doc from `stores/{storeId}/customers/{draft.customerId}` (null if missing).
   */
  buildPackingSlipContextFromDraft(p: {
    draft: any;
    challan: any;
    draftId: string;
    challanDateText: string;
    crmCustomer: any | null;
  }): PackingSlipPrintContext {
    const d: any = p.draft || {};
    const cust: any = p.crmCustomer || null;
    const c: any = p.challan || {};

    const customerName =
      String(c.customerName || '').trim() ||
      `${d.firstName || ''} ${d.lastName || ''}`.trim() ||
      `${cust?.firstName || ''} ${cust?.lastName || ''}`.trim();

    const hasTransporterOnCustomer = !!(
      String(cust?.transporterName || '').trim() || String(cust?.transportMasterId || '').trim()
    );

    const fromBilling = String(d?.billingAddress?.gstin || d?.billTo?.gstin || '').trim();
    let receiverGst = fromBilling;
    if (!receiverGst && cust) {
      const explicit = String(cust.customerGstNumber || cust.gstin || '').trim();
      if (explicit) receiverGst = explicit;
      else if (!hasTransporterOnCustomer) receiverGst = String(cust.gstNumber || '').trim();
    }

    const transportName =
      String(d.transporterName || '').trim() || String(cust?.transporterName || '').trim();
    let transportGstin = String(d.transporterGstNo || d.transportGstin || '').trim();
    if (!transportGstin && hasTransporterOnCustomer) {
      transportGstin = String(cust?.gstNumber || '').trim();
    }

    const billing = d.billingAddress || {};
    const useBilling = !!(
      billing &&
      (String(billing.address || '').trim() || String(billing.firstName || '').trim())
    );

    const billFirst = useBilling
      ? String(billing.firstName || cust?.firstName || d.firstName || '').trim()
      : String(cust?.firstName || d.firstName || '').trim();
    const billLast = useBilling
      ? String(billing.lastName || cust?.lastName || d.lastName || '').trim()
      : String(cust?.lastName || d.lastName || '').trim();
    const billNm = (`${billFirst} ${billLast}`.trim() || String(d.billTo?.name || '').trim() || customerName).trim();

    const shipFirst = String(cust?.firstName || d.firstName || '').trim();
    const shipLast = String(cust?.lastName || d.lastName || '').trim();
    const shipNm = (
      `${shipFirst} ${shipLast}`.trim() ||
      String(d.shipTo?.name || d.shippingName || '').trim() ||
      customerName
    ).trim();

    return {
      companyName: d.storeName || d.store?.name || '',
      companyAddress: d.storeAddress || d.store?.address || '',
      gstin: d.storeGstin || d.store?.gstin || '',
      contact: d.storePhone || d.store?.phone || '',
      email: d.storeEmail || d.store?.email || '',
      customerName,
      orderNumber: c.orderNumber || d.orderNumber || p.draftId,
      challanDateText: p.challanDateText,
      billTo: {
        name: d.billTo?.name || billNm,
        address: useBilling
          ? String(billing.address || '').trim() || d.billTo?.address
          : d.billTo?.address || [d.address, d.address2].filter(Boolean).join(', '),
        city: useBilling ? String(billing.city || '').trim() || d.billTo?.city : d.billTo?.city || d.city,
        state: useBilling ? String(billing.state || '').trim() || d.billTo?.state : d.billTo?.state || d.state,
        pin: useBilling ? String(billing.pin || '').trim() || d.billTo?.pin : d.billTo?.pin || d.pin,
        gstin: useBilling
          ? String(billing.gstin || '').trim() || receiverGst
          : String(d.billTo?.gstin || '').trim() || receiverGst,
        phone: useBilling
          ? String(billing.phone || '').trim() || d.billTo?.phone
          : d.billTo?.phone || d.phone || d.mobile,
      },
      shipTo: {
        name: d.shipTo?.name || d.shippingName || shipNm,
        address:
          d.shipTo?.address ||
          [d.shippingAddress, d.shippingAddress2].filter(Boolean).join(', ') ||
          [cust?.address, cust?.apartment].filter(Boolean).join(', ') ||
          [d.address, d.address2].filter(Boolean).join(', '),
        city: d.shipTo?.city || d.shippingCity || cust?.city || d.city,
        state: d.shipTo?.state || d.shippingState || cust?.state || d.state,
        pin: d.shipTo?.pin || d.shippingPin || cust?.pin || d.pin,
        gstin: String(d.shipTo?.gstin || d.shippingGstin || '').trim() || receiverGst,
        phone: d.shipTo?.phone || d.shippingPhone || cust?.phone || d.phone,
      },
      transportName,
      transportGstin,
      bookingCity: String(d.bookingCity || '').trim(),
      haste: String(d.haste || '').trim() || shipNm || customerName,
      agentName: String(d.agentName || '').trim(),
      remark: String(d.remark || '').trim(),
    };
  }

  private esc(v: any): string {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private normalizeSizeKey(v: any): string {
    return String(v || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }

  /**
   * Column order: `selectedSetSizes` from the order line (same as tax invoice), then any keys only in `sizeBreakup`.
   */
  private resolveSizeColumns(lines: any[]): string[] {
    const preferred = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', 'FREE'];
    const order: string[] = [];
    const seen = new Set<string>();
    const add = (k: string) => {
      const x = this.normalizeSizeKey(k);
      if (!x || seen.has(x)) return;
      seen.add(x);
      order.push(x);
    };

    for (const l of lines || []) {
      for (const k of Array.isArray(l?.selectedSetSizes) ? l.selectedSetSizes : []) add(k);
    }
    for (const l of lines || []) {
      const sb = l?.sizeBreakup;
      if (sb && typeof sb === 'object') {
        for (const k of Object.keys(sb)) add(k);
      }
    }

    if (order.length === 0) {
      for (const l of lines || []) {
        const label = String(l?.size || '')
          .toUpperCase()
          .replace(/\s+/g, '');
        for (const p of [...preferred].sort((a, b) => b.length - a.length)) {
          if (label.includes(p)) add(p);
        }
      }
    }

    if (order.length === 0) return ['M', 'L', 'XL', '2XL'];
    return order;
  }

  private extractSizeBreakup(line: any, allCols: string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const c of allCols) out[c] = 0;

    const raw = line?.sizeBreakup;
    if (raw && typeof raw === 'object') {
      let sum = 0;
      for (const k of Object.keys(raw)) {
        const key = this.normalizeSizeKey(k);
        if (!key || !(key in out)) continue;
        const q = Math.max(0, Number(raw[k] || 0));
        out[key] = q;
        sum += q;
      }
      if (sum > 0) return out;
    }

    const dq = Math.max(0, Number(line?.dispatchQty || 0));
    if (dq <= 0 || allCols.length === 0) return out;

    const label = String(line?.size || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const sortedCols = [...allCols].sort((a, b) => b.replace(/\s+/g, '').length - a.replace(/\s+/g, '').length);
    for (const col of sortedCols) {
      const c = col.replace(/\s+/g, '');
      if (c && label.includes(c)) {
        out[col] = dq;
        return out;
      }
    }
    out[allCols[0]] = dq;
    return out;
  }

  private lineTotalPcs(line: any, allCols: string[]): number {
    const sizes = this.extractSizeBreakup(line, allCols);
    const sizeSum = allCols.reduce((s, c) => s + Number(sizes[c] || 0), 0);
    if (sizeSum > 0) return sizeSum;
    return Math.max(0, Number(line?.dispatchQty || 0));
  }

  buildPackingSlipHtml(challan: any, ctx: PackingSlipPrintContext): string {
    const lines = Array.isArray(challan?.lines) ? challan.lines : [];
    const rowsPerPage = 14;
    const chunks: any[][] = [];
    for (let i = 0; i < lines.length; i += rowsPerPage) chunks.push(lines.slice(i, i + rowsPerPage));
    if (chunks.length === 0) chunks.push([]);

    const allSizeCols = this.resolveSizeColumns(lines);
    const totalPcs = lines.reduce((s: number, l: any) => s + this.lineTotalPcs(l, allSizeCols), 0);
    const totalSets = lines.reduce((s: number, l: any) => s + Number(l?.setCount || 1), 0);
    const company = this.esc(ctx.companyName || 'MOHILYA COUTURE PRIVATE LIMITED');
    const addr = this.esc(ctx.companyAddress || '');
    const gst = this.esc(ctx.gstin || '');
    const contact = this.esc(ctx.contact || '');
    const email = this.esc(ctx.email || '');
    const orderNo = this.esc(ctx.orderNumber || '');
    const challanNo = this.esc(challan?.challanNumber || '');
    const challanDate = this.esc(ctx.challanDateText || new Date().toLocaleDateString('en-IN'));

    const billTo = ctx.billTo || {};
    const shipTo = ctx.shipTo || {};
    const billName = this.esc(billTo.name || ctx.customerName || '-');
    const billAddress = this.esc(billTo.address || '-');
    const billCityLine = this.esc(
      [billTo.city || '', billTo.state || '', billTo.pin || ''].filter(Boolean).join(', ') || '-'
    );
    const billGstinPhone = this.esc(
      (billTo.gstin ? `GSTIN: ${billTo.gstin}` : '') ||
      (billTo.phone ? `Mob: ${billTo.phone}` : '') ||
      '-'
    );
    const shipHasteFallback = String(shipTo.name || billTo.name || ctx.customerName || '').trim();

    const pages = chunks
      .map((chunk, pageIdx) => {
        const bodyRows = chunk
          .map((l: any, i: number) => {
            const sr = pageIdx * rowsPerPage + i + 1;
            const sizes = this.extractSizeBreakup(l, allSizeCols);
            const linePcs = allSizeCols.reduce((s, k) => s + Number(sizes[k] || 0), 0) || Number(l?.dispatchQty || 0);
            const sizeCells = allSizeCols.map((s) => `<td>${sizes[s] || ''}</td>`).join('');
            const sku = this.esc(String(l?.sku || '').trim());
            const desc = sku || '-';
            return `<tr>
              <td>${sr}</td>
              <td>${desc}</td>
              <td>${this.esc(l?.color || '-')}</td>
              <td>${this.esc(String(l?.hsn || '621142'))}</td>
              ${sizeCells}
              <td class="num">${Number(l?.setCount || 1)}</td>
              <td class="num">${linePcs}</td>
            </tr>`;
          })
          .join('');
        const totalColSpan = 4 + allSizeCols.length;
        const totalRow =
          pageIdx === chunks.length - 1
            ? `<tr class="total-row"><td colspan="${totalColSpan}">TOTAL</td><td class="num">${totalSets}</td><td class="num">${totalPcs}</td></tr>`
            : '';
        const sizeHead = allSizeCols.map((s) => `<th>${this.esc(s)}</th>`).join('');

        return `<section class="page">
          <div class="head">
            <div>
              <h1>${company}</h1>
              <div class="sub">${addr}</div>
            </div>
            <div class="right">
              <div><b>GSTIN :</b> ${gst || '-'}</div>
              <div><b>Contact :</b> ${contact || '-'}</div>
              <div><b>E-Mail :</b> ${email || '-'}</div>
            </div>
          </div>
          <div class="title">PACKING SLIP</div>
          <div class="party-wrap">
            <div class="party-col">
              <div><b>Name</b> : ${billName}</div>
              <div><b>Address</b> : ${billAddress}</div>
              <div><b>City</b> : ${billCityLine}</div>
              <div><b>GSTIN / Mob.</b> : ${billGstinPhone}</div>
            </div>
            <div class="party-col">
              <div><b>Packing Slip No.</b> : ${challanNo || '-'}</div>
              <div><b>Order No</b> : ${orderNo || '-'}</div>
              <div><b>Date</b> : ${challanDate}</div>
              <div><b>TRANSPORT</b> : ${this.esc(ctx.transportName || '-') }</div>
              <div><b>Trans. GST No</b> : ${this.esc(ctx.transportGstin || '-') }</div>
              <div><b>Booking City</b> : ${this.esc(ctx.bookingCity || '-') }</div>
              <div><b>HASTE</b> : ${this.esc(ctx.haste || shipHasteFallback || '-') }</div>
              <div><b>Agent</b> : ${this.esc(ctx.agentName || '-') }</div>
              <div><b>Remark</b> : ${this.esc(ctx.remark || '-') }</div>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>SR. NO</th><th>DESCRIPTION OF GOODS</th><th>COLOR</th><th>HSN CODE</th>
                ${sizeHead}<th>NO OF SET</th><th>TOTAL PCS</th>
              </tr>
            </thead>
            <tbody>${bodyRows}${totalRow}</tbody>
          </table>
          <div class="foot">
            <span>Receiver's Signature</span>
            <span>For, ${company}</span>
          </div>
        </section>`;
      })
      .join('');

    return `<!doctype html><html><head><meta charset="utf-8"><title>${challanNo || 'Packing Slip'}</title>
    <style>
      @page { size:A4; margin:10mm; }
      body { font-family: Arial, sans-serif; margin:0; }
      .page { page-break-after: always; border:1px solid #444; padding:8px; margin:0 0 8px 0; }
      .page:last-child { page-break-after:auto; }
      .head { display:flex; justify-content:space-between; gap:16px; border-bottom:1px solid #444; padding-bottom:6px; }
      h1 { margin:0; font-size:21px; letter-spacing:.35px; }
      .sub { font-size:12px; margin-top:2px; white-space:pre-line; }
      .right { font-size:12px; text-align:right; }
      .title { text-align:center; font-weight:700; margin:6px 0; font-size:16px; border-bottom:1px solid #444; padding-bottom:4px; }
      .party-wrap { display:grid; grid-template-columns:1fr 1fr; gap:12px; font-size:12px; margin:0 0 8px; }
      .party-col > div { margin:1px 0; }
      table { width:100%; border-collapse: collapse; font-size:11px; }
      th, td { border:1px solid #444; padding:4px 5px; text-align:center; }
      th:nth-child(2), td:nth-child(2), th:nth-child(3), td:nth-child(3), th:nth-child(4), td:nth-child(4) { text-align:left; }
      th { background:#f3f4f6; }
      .num { text-align:right !important; }
      .total-row td { font-weight:700; background:#fafafa; }
      .foot { margin-top:18px; display:flex; justify-content:space-between; font-size:12px; font-weight:600; }
    </style></head><body>${pages}</body></html>`;
  }

  printPackingSlip(html: string): void {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }
}

