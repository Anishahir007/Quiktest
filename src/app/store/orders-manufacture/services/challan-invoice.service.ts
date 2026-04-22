import { Injectable } from '@angular/core';

export type PackingSlipPrintContext = {
  companyName?: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyPin?: string;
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
  private firstNonEmpty(...values: any[]): string {
    for (const v of values) {
      const s = String(v ?? '').trim();
      if (s) return s;
    }
    return '';
  }

  private composeAddress(...parts: Array<any>): string {
    return parts
      .map((p) => String(p || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  private composeCityStatePin(city: any, state: any, pin: any): string {
    const cityState = [String(city || '').trim(), String(state || '').trim()].filter(Boolean).join(' ');
    const p = String(pin || '').trim();
    return [cityState, p ? `PIN-${p}` : ''].filter(Boolean).join(', ');
  }

  private formatStickerDate(v: any): string {
    try {
      const d = v?.toDate?.() ?? new Date(v || Date.now());
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return new Date().toLocaleDateString('en-IN');
    }
  }

  private addressBlock(name: string, address: string, city: string, state: string, pin: string, phone: string): string {
    const parts = [
      String(name || '').trim(),
      String(address || '').trim(),
      [String(city || '').trim(), String(state || '').trim()].filter(Boolean).join(' '),
      String(pin || '').trim() ? `PIN-${String(pin || '').trim()}` : '',
      String(phone || '').trim() ? `MOB NO :${String(phone || '').trim()}` : '',
    ].filter(Boolean);
    return parts.join('\n');
  }

  private buildBarcodeSvg(seed: string): string {
    const src = String(seed || '').trim() || 'STICKER';
    const chars = src.split('');
    const bars: string[] = [];
    let x = 8;
    for (let i = 0; i < chars.length; i++) {
      const code = chars[i].charCodeAt(0);
      const pattern = (code % 7) + 2; // 2..8
      for (let j = 0; j < pattern; j++) {
        const w = ((code + j) % 3) + 1; // 1..3
        const h = 72 - ((i + j) % 4) * 4;
        bars.push(`<rect x="${x}" y="${84 - h}" width="${w}" height="${h}" fill="#111"/>`);
        x += w + 1;
      }
      x += 2;
    }
    const width = Math.max(240, x + 8);
    return `<svg viewBox="0 0 ${width} 84" width="100%" height="84" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
      <rect x="0" y="0" width="${width}" height="84" fill="#fff"/>
      ${bars.join('')}
    </svg>`;
  }

  buildPacketStickerHtml(p: {
    challanNumber: string;
    caseNo: string;
    date: any;
    ctx: PackingSlipPrintContext;
    copies?: number;
  }): string {
    const challanNo = this.esc(String(p?.challanNumber || '').trim() || '-');
    const caseNo = this.esc(String(p?.caseNo || '').trim() || '1*1');
    const dateText = this.esc(this.formatStickerDate(p?.date));
    const ctx = p?.ctx || ({} as PackingSlipPrintContext);

    const bill = ctx.billTo || {};
    const ship = ctx.shipTo || {};
    const companyName = this.esc(String(ctx.companyName || '').trim() || 'MOHILYA COUTURE PRIVATE LIMITED');
    const companyAddressRaw = String(ctx.companyAddress || '').trim();
    const companyCityStatePin = this.composeCityStatePin(
      ctx.companyCity || '',
      ctx.companyState || '',
      ctx.companyPin || ''
    );
    const companyAddress = this.esc(this.composeAddress(companyAddressRaw, companyCityStatePin));
    const companyGstin = this.esc(String(ctx.gstin || '').trim());
    const consigneeGstin = this.esc(String(ship.gstin || bill.gstin || '').trim() || '-');
    const city = this.esc(String(ship.city || bill.city || '').trim().toUpperCase() || '-');
    const party = this.esc(String(ctx.customerName || bill.name || ship.name || '').trim() || '-');

    const consigneeAddress = this.composeAddress(
      String(ship.address || '').trim(),
      this.composeCityStatePin(ship.city || '', ship.state || '', ship.pin || '')
    );
    const consigneeBlock = this.esc(
      this.addressBlock(
        String(ship.name || ctx.customerName || '').trim(),
        consigneeAddress,
        '',
        '',
        '',
        String(ship.phone || '').trim()
      )
    ).replace(/\n/g, '<br/>');

    const consignorBlock = this.esc(
      this.addressBlock(
        String(ctx.companyName || '').trim(),
        String(ctx.companyAddress || '').trim(),
        '',
        '',
        '',
        String(ctx.contact || '').trim()
      )
    ).replace(/\n/g, '<br/>');

    const barcodeSeed = `${challanNo}-${party}`.replace(/[^A-Za-z0-9-]/g, '').toUpperCase() || challanNo;
    const barcodeSvg = this.buildBarcodeSvg(barcodeSeed);

    const copies = Math.max(1, Number(p?.copies || 1));
    const singleSheet = `<div class="sheet">
        <div class="title">Packet Sticker</div>
        <table class="grid">
          <tr>
            <td class="label">
              <div>Consignee</div>
              <div class="label-gap"></div>
              <div>GSTIN</div>
            </td>
            <td class="address">
              <div class="addr-main">${consigneeBlock}</div>
              <div class="gst-line">${consigneeGstin}</div>
            </td>
            <td class="meta-label">City<br/>Dest GSTIN<br/>Case No</td>
            <td class="meta-value">${city}<br/>${consigneeGstin}<br/>${caseNo}</td>
          </tr>
          <tr>
            <td class="label">
              <div>Consignor</div>
              <div class="label-gap small"></div>
              <div>GSTIN</div>
              <div>CIN</div>
            </td>
            <td class="address">
              <div class="addr-main">${consignorBlock}</div>
              <div class="gst-line">${companyGstin || '-'}</div>
            </td>
            <td class="meta-label">Date<br/>Invoice I<br/>LR Type<br/>Weight<br/>Party</td>
            <td class="meta-value">${dateText}<br/>${challanNo}<br/>-<br/>-<br/>${party}</td>
          </tr>
        </table>
        <div class="bottom-grid">
          <div class="bottom-left"></div>
          <div class="barcode-wrap">
            <div class="barcode">${barcodeSvg}</div>
            <div class="barcode-text">${this.esc(barcodeSeed)}</div>
            <div class="small">&nbsp;</div>
          </div>
        </div>
      </div>`;
    const sheets = Array.from({ length: copies }, () => singleSheet).join('');

    return `<!doctype html><html><head><meta charset="utf-8"><title>Packet Sticker ${challanNo}</title>
    <style>
      @page { size: A4 landscape; margin: 8mm; }
      body { margin:0; font-family: Arial, sans-serif; }
      .sheet { border:1px solid #555; min-height:188mm; padding:8px 10px; }
      .sheet { page-break-after: always; }
      .sheet:last-child { page-break-after: auto; }
      .title { font-size:20px; font-weight:700; margin:0 0 8px; }
      .grid { width:100%; border-collapse:collapse; table-layout:fixed; }
      .grid td { border:1px solid #666; vertical-align:top; padding:8px; font-size:16px; }
      .label { width:110px; font-weight:700; }
      .label-gap { height:26px; }
      .label-gap.small { height:16px; }
      .value-strong { font-size:34px; font-weight:800; letter-spacing:1px; }
      .value-head { font-size:36px; font-weight:800; letter-spacing:1px; }
      .address { font-size:18px; line-height:1.22; font-weight:700; white-space:pre-line; }
      .addr-main { min-height:0; }
      .gst-line { margin-top:2px; }
      .meta-label { width:130px; font-size:38px; font-weight:700; line-height:1.2; }
      .meta-value { font-size:44px; font-weight:800; line-height:1.2; }
      .bottom-grid { margin-top:8px; border-top:1px solid #666; display:grid; grid-template-columns:58% 42%; min-height:140px; }
      .bottom-left { border-right:1px solid #666; }
      .barcode-wrap { padding:10px 10px 0; text-align:center; }
      .barcode { height:76px; border:1px solid #444; background:#fff; max-width:420px; margin:0 auto; }
      .barcode svg { display:block; width:100%; height:74px; }
      .barcode-text { margin-top:6px; font-size:18px; font-weight:700; letter-spacing:1px; }
      .small { font-size:14px; }
    </style></head><body>
      ${sheets}
    </body></html>`;
  }

  printPacketSticker(html: string): void {
    this.printPackingSlip(html);
  }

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
      companyName:
        d.storeName ||
        d.location?.name ||
        d.store?.name ||
        d.storeProfile?.brandName ||
        d.storeProfile?.companyName ||
        '',
      companyAddress:
        d.storeAddress ||
        d.location?.address ||
        d.store?.address ||
        d.storeProfile?.address ||
        '',
      companyCity:
        d.location?.city ||
        d.store?.city ||
        d.storeProfile?.city ||
        '',
      companyState:
        d.location?.state ||
        d.store?.state ||
        d.storeProfile?.state ||
        '',
      companyPin:
        d.location?.pin ||
        d.store?.pin ||
        d.storeProfile?.pin ||
        '',
      gstin:
        d.storeGstin ||
        d.store?.gstin ||
        d.location?.gstin ||
        d.storeProfile?.gstNo ||
        d.storeProfile?.gstin ||
        d.gstin ||
        '',
      contact: this.firstNonEmpty(
        d.storePhone,
        d.store?.phone,
        d.store?.contactNo,
        d.store?.contact,
        d.storeProfile?.contactNo,
        d.storeProfile?.phone,
        d.storeProfile?.mobile,
        d.storeProfile?.contact,
        d.storeInfo?.phone,
        d.storeInfo?.contactNo,
        d.location?.phone,
        d.location?.contactNo
      ),
      email: this.firstNonEmpty(
        d.storeEmail,
        d.store?.email,
        d.store?.eMail,
        d.store?.emailId,
        d.storeProfile?.email,
        d.storeProfile?.eMail,
        d.storeProfile?.emailId,
        d.storeInfo?.email,
        d.storeInfo?.eMail,
        d.storeInfo?.emailId,
        d.location?.email,
        d.location?.eMail
      ),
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

