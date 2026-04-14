import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  Timestamp,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  updateDoc,
} from '@angular/fire/firestore';
import { ChallanInvoiceService } from '../../services/challan-invoice.service';

type ChallanLine = {
  productId: string;
  name: string;
  sku: string;
  color: string;
  size: string;
  /** Set line: size keys from order (XS…6XL), same source as tax invoice. */
  isSet: boolean;
  selectedSizes: string[];
  orderedQty: number;
  alreadyDispatchedQty: number;
  scannedQty: number;
  /** Per-size counts for this challan; drives packing slip columns. */
  sizeBreakupRunning: Record<string, number>;
  /** For set items: quantity contribution of each size for one scanned set. */
  setSizeQtyPerSet: Record<string, number>;
};

@Component({
  selector: 'app-create-draft-challan',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './create-draft-challan.component.html',
  styleUrls: ['./create-draft-challan.component.css'],
})
export class CreateDraftChallanComponent implements OnInit {
  storeId = '';
  draftId = '';
  loading = true;
  creating = false;
  draft: any = null;
  challanNoPreview = 'GT/01';
  parcelCount = 1;
  scanInput = '';
  scanMessage = '';
  lines: ChallanLine[] = [];
  createdChallan: any = null;
  /** CRM customer (`stores/.../customers/{id}`) — transport + GST same as POS / view-order. */
  private challanCustomer: any | null = null;
  /** Cache for peekNextChallanNo — cleared after every successful createChallan. */
  private cachedChallanNo: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private challanInvoice: ChallanInvoiceService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug') || '';
    const id = this.route.snapshot.paramMap.get('id') || '';
    if (!slug || !id) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.draftId = id;
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      const snap = await getDoc(draftRef);
      if (!snap.exists()) {
        this.draft = null;
        this.challanCustomer = null;
        return;
      }
      this.draft = { id: snap.id, ...(snap.data() as any) };
      await this.loadChallanCustomerForDraft();
      const dispatchedMap = await this.loadAlreadyDispatchedMap();
      this.lines = (Array.isArray(this.draft.items) ? this.draft.items : []).map((it: any) => {
        const key = this.lineKey(
          String(it?.productId || it?.id || ''),
          String(it?.sku || '').trim(),
          this.itemColor(it),
          this.itemSize(it)
        );
        const orderedQty = Math.max(0, Number(it?.quantity || 0));
        const already = Math.max(0, Number(dispatchedMap.get(key) || 0));
        const setCfg = this.extractSetSizeConfig(it);
        const selectedSizes = setCfg.selectedSizes;
        return {
        productId: String(it?.productId || it?.id || ''),
        name: String(it?.name || 'Item'),
        sku: String(it?.sku || '').trim(),
        color: this.itemColor(it),
        size: this.itemSize(it),
        isSet: !!it?.isSet,
        selectedSizes,
        orderedQty,
        alreadyDispatchedQty: Math.min(orderedQty, already),
        scannedQty: 0,
        sizeBreakupRunning: {},
        setSizeQtyPerSet: setCfg.setSizeQtyPerSet,
      };});
      this.challanNoPreview = await this.peekNextChallanNo();
    } catch (e) {
      console.error(e);
      this.draft = null;
      this.challanCustomer = null;
    } finally {
      this.loading = false;
    }
  }

  private async loadChallanCustomerForDraft(): Promise<void> {
    this.challanCustomer = null;
    if (!this.storeId || !this.draft?.customerId) return;
    const cid = String(this.draft.customerId).trim();
    if (!cid) return;
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/customers/${cid}`));
      if (snap.exists()) this.challanCustomer = { id: snap.id, ...(snap.data() as any) };
    } catch (e) {
      console.error('loadChallanCustomerForDraft', e);
    }
  }

  private itemSize(it: any): string {
    const selected = String(it?.selectedSize || '').trim();
    if (selected) return selected;
    const sizes = Array.isArray(it?.selectedSizes)
      ? it.selectedSizes.map((s: any) => String(s || '').trim()).filter(Boolean)
      : [];
    return sizes.length ? sizes.join(', ') : '';
  }

  private itemColor(it: any): string {
    const direct = String(it?.color || it?.colorName || it?.selectedColor || '').trim();
    if (direct) return direct;
    const label = String(it?.selectedSize || '').trim();
    if (label.includes('·')) {
      const first = label.split('·')[0]?.trim();
      if (first && !/^set\b/i.test(first)) return first;
    }
    return '';
  }

  private extractSetSizeConfig(it: any): { selectedSizes: string[]; setSizeQtyPerSet: Record<string, number> } {
    const map: Record<string, number> = {};
    const add = (size: any, qty: any) => {
      const k = this.normSizeKey(String(size || ''));
      const q = Math.max(0, Number(qty ?? 0));
      if (!k || q <= 0) return;
      map[k] = q;
    };

    for (const s of Array.isArray(it?.selectedSizes) ? it.selectedSizes : []) {
      add(s, 1);
    }
    for (const s of Array.isArray(it?.selectedSetSizes) ? it.selectedSetSizes : []) {
      add(s, 1);
    }

    const sq = it?.sizeQuantities;
    if (Array.isArray(sq)) {
      for (const row of sq) {
        add(row?.size ?? row?.label ?? row?.name, row?.qty ?? row?.quantity ?? row?.count);
      }
    } else if (sq && typeof sq === 'object') {
      for (const k of Object.keys(sq)) add(k, (sq as any)[k]);
    }

    const selectedSizes = Object.keys(map);
    return { selectedSizes, setSizeQtyPerSet: map };
  }

  private normalize(v: string): string {
    return String(v || '')
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '')
      .replace(/[|]/g, '-');
  }

  private lineMatchesScan(line: ChallanLine, scanned: string): boolean {
    const s = this.normalize(scanned);
    const sku = this.normalize(line.sku);
    const size = this.normalize(line.size);
    if (!sku) return false;
    if (s === sku || s.startsWith(`${sku}-`) || s.startsWith(`${sku}/`)) return true;
    if (size && (s === `${sku}${size}` || s === `${sku}-${size}` || s === `${sku}/${size}`)) return true;
    return false;
  }

  /** Size key for packing slip / sizeBreakup — matches invoice normalisation. */
  private normSizeKey(v: string): string {
    return String(v || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }

  /** Parse scan suffix after SKU (e.g. ABGH-001/XL → XL) and match set sizes (longest token first). */
  private sizeKeyFromScan(line: ChallanLine, raw: string): string | null {
    const s = this.normalize(raw);
    const sku = this.normalize(line.sku);
    if (!sku || !s.startsWith(sku)) return null;
    let rest = s.slice(sku.length);
    if (rest.startsWith('-') || rest.startsWith('/')) rest = rest.slice(1);
    if (!rest) return null;
    const restNorm = rest;
    const candidates = [...line.selectedSizes].sort((a, b) => b.length - a.length);
    for (const c of candidates) {
      const cn = this.normalize(c);
      if (restNorm === cn || restNorm.endsWith(cn)) return this.normSizeKey(c);
    }
    return null;
  }

  /** When scan has no size suffix, infer from order line label (e.g. Set XS–6XL) without mistaking XL inside 6XL. */
  private inferSizeKeyFromLineLabel(line: ChallanLine): string | null {
    if (!line.selectedSizes.length) return null;
    const label = this.normalize(String(line.size || '').replace(/·/g, ' '));
    const candidates = [...line.selectedSizes].sort((a, b) => b.length - a.length);
    for (const c of candidates) {
      if (label.includes(this.normalize(c))) return this.normSizeKey(c);
    }
    return this.normSizeKey(line.selectedSizes[0]);
  }

  /** Single-size / non-set: one column from label or only selected size. */
  private defaultSizeKeyForLine(line: ChallanLine): string {
    if (line.selectedSizes.length === 1) return line.selectedSizes[0];
    const fromLabel = this.inferSizeKeyFromLineLabel(line);
    if (fromLabel) return fromLabel;
    const nk = this.normSizeKey(line.size);
    if (nk) return nk;
    return line.selectedSizes[0] || 'PCS';
  }

  onScanEnter(): void {
    const raw = this.scanInput.trim();
    if (!raw) return;
    this.scanInput = '';
    const idx = this.lines.findIndex((l) => this.scannableRemaining(l) > 0 && this.lineMatchesScan(l, raw));
    if (idx === -1) {
      this.scanMessage = `Item not allowed in this order or already fully scanned for this challan: ${raw}`;
      return;
    }
    const line = this.lines[idx];
    const cap = this.remainingQty(line);
    const parsedSizeFromScan = this.sizeKeyFromScan(line, raw);
    // For set products without an explicit size token in scan,
    // one scan means one full set -> increment every selected size once.
    if (line.isSet && !parsedSizeFromScan && line.selectedSizes.length > 1) {
      line.scannedQty += 1;
      for (const s of line.selectedSizes) {
        const k = this.normSizeKey(s);
        const perSetQty = Math.max(1, Number(line.setSizeQtyPerSet?.[k] || 1));
        line.sizeBreakupRunning[k] = (line.sizeBreakupRunning[k] || 0) + perSetQty;
      }
      this.scanMessage = `Scanned set: ${line.name} (${line.scannedQty} / ${cap} sets for this line)`;
      return;
    }
    let sizeKey =
      parsedSizeFromScan ||
      (line.isSet ? this.inferSizeKeyFromLineLabel(line) : null) ||
      (line.isSet && line.selectedSizes.length === 1 ? line.selectedSizes[0] : null) ||
      (!line.isSet ? this.defaultSizeKeyForLine(line) : null) ||
      line.selectedSizes[0] ||
      'PCS';
    sizeKey = this.normSizeKey(sizeKey);
    line.scannedQty += 1;
    line.sizeBreakupRunning[sizeKey] = (line.sizeBreakupRunning[sizeKey] || 0) + 1;
    this.scanMessage = `Scanned: ${line.name} · ${sizeKey} (${line.scannedQty} / ${cap} for this line)`;
  }

  /** Table / slip: show ordered size range like invoice (Set XS–6XL). */
  lineSizeDisplay(line: ChallanLine): string {
    if (line.isSet && line.selectedSizes.length > 1) {
      const a = line.selectedSizes[0];
      const b = line.selectedSizes[line.selectedSizes.length - 1];
      return `Set ${a}–${b}`;
    }
    if (line.isSet && line.selectedSizes.length === 1) return line.selectedSizes[0];
    return line.size || '—';
  }

  get scannedTotal(): number {
    return this.lines.reduce((s, l) => s + l.scannedQty, 0);
  }

  get orderedTotal(): number {
    return this.lines.reduce((s, l) => s + l.orderedQty, 0);
  }

  get dispatchedTotal(): number {
    return this.lines.reduce((s, l) => s + l.alreadyDispatchedQty, 0);
  }

  get remainingTotal(): number {
    return this.lines.reduce((s, l) => s + this.remainingQty(l), 0);
  }

  /** Qty still allowed on this order line (ordered minus prior challans). */
  remainingQty(line: ChallanLine): number {
    return Math.max(0, Number(line.orderedQty || 0) - Number(line.alreadyDispatchedQty || 0));
  }

  /** How many more units can be scanned on this line in the current challan (cannot exceed remainingQty). */
  scannableRemaining(line: ChallanLine): number {
    return Math.max(0, this.remainingQty(line) - Number(line.scannedQty || 0));
  }

  private lineKey(productId: string, sku: string, color: string, size: string): string {
    const n = (v: string) =>
      String(v || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '');
    return `${n(productId)}|${n(sku)}|${n(color)}|${n(size)}`;
  }

  private async loadAlreadyDispatchedMap(): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}/challans`);
      const snap = await getDocs(ref);
      for (const d of snap.docs) {
        const data: any = d.data();
        const lines = Array.isArray(data?.lines) ? data.lines : [];
        for (const l of lines) {
          const key = this.lineKey(
            String(l?.productId || ''),
            String(l?.sku || ''),
            String(l?.color || ''),
            String(l?.size || '')
          );
          const qty = Math.max(0, Number(l?.dispatchQty || 0));
          map.set(key, Math.max(0, Number(map.get(key) || 0)) + qty);
        }
      }
    } catch (e) {
      console.error('loadAlreadyDispatchedMap', e);
    }
    return map;
  }

  private async peekNextChallanNo(): Promise<string> {
    if (this.cachedChallanNo) return this.cachedChallanNo;
    const ref = doc(this.firestore, `stores/${this.storeId}/counters/salesChallan`);
    const snap = await getDoc(ref);
    const last = snap.exists() ? Number((snap.data() as any)?.last || 0) : 0;
    const next = (Number.isFinite(last) ? last : 0) + 1;
    this.cachedChallanNo = `GT/${String(next).padStart(2, '0')}`;
    return this.cachedChallanNo;
  }

  private async allocateChallanNo(): Promise<string> {
    const ref = doc(this.firestore, `stores/${this.storeId}/counters/salesChallan`);
    return runTransaction(this.firestore, async (t) => {
      const snap = await t.get(ref);
      const last = snap.exists() ? Number((snap.data() as any)?.last || 0) : 0;
      const next = (Number.isFinite(last) ? last : 0) + 1;
      t.set(ref, { last: next, updatedAt: Timestamp.now() }, { merge: true });
      return `GT/${String(next).padStart(2, '0')}`;
    });
  }

  async createChallan(): Promise<void> {
    if (!this.draft || this.creating) return;
    if (!Number.isFinite(this.parcelCount) || this.parcelCount <= 0) {
      alert('Please enter valid parcel count.');
      return;
    }
    if (this.remainingTotal <= 0) {
      alert('All order quantity is already dispatched. New challan cannot be created.');
      return;
    }
    const lines = this.lines.filter((l) => l.scannedQty > 0);
    if (lines.length === 0) {
      alert('Please scan products before creating challan.');
      return;
    }
    const over = lines.find((l) => l.scannedQty > this.remainingQty(l));
    if (over) {
      alert(`Scanned qty exceeds remaining for item: ${over.name}`);
      return;
    }
    this.creating = true;
    try {
      const challanNumber = await this.allocateChallanNo();
      const payload = {
        challanNumber,
        draftId: this.draftId,
        orderNumber: String(this.draft.orderNumber || this.draftId),
        salesOrderNumber: this.draft.salesOrderNumber || null,
        customerName: `${this.draft.firstName || ''} ${this.draft.lastName || ''}`.trim() || '—',
        createdAt: Timestamp.now(),
        parcelCount: Number(this.parcelCount),
        totalScannedQty: lines.reduce((s, l) => s + l.scannedQty, 0),
        totalOrderedQty: this.orderedTotal,
        lines: lines.map((l) => ({
          productId: l.productId,
          name: l.name,
          sku: l.sku,
          color: l.color,
          size: l.size,
          isSet: l.isSet,
          setCount: l.scannedQty,
          selectedSetSizes: l.selectedSizes,
          sizeBreakup: { ...l.sizeBreakupRunning },
          orderedQty: l.orderedQty,
          dispatchQty: l.scannedQty,
        })),
      };
      const challanRef = await addDoc(
        collection(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}/challans`),
        payload
      );

      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      const prev = Array.isArray(this.draft.challans) ? this.draft.challans : [];
      await updateDoc(draftRef, {
        challans: [
          ...prev,
          {
            id: challanRef.id,
            challanNumber,
            createdAt: Timestamp.now(),
            parcelCount: Number(this.parcelCount),
            totalScannedQty: this.scannedTotal,
          },
        ],
        updatedAt: Timestamp.now(),
      } as any);

      this.createdChallan = { id: challanRef.id, ...payload };
      this.cachedChallanNo = null; // invalidate so load() fetches the updated counter
      this.scanMessage = `Challan created: ${challanNumber}`;
      await this.load();
    } catch (e) {
      console.error(e);
      alert('Failed to create challan.');
    } finally {
      this.creating = false;
    }
  }

  downloadSlip(): void {
    if (!this.createdChallan) return;
    const c = this.createdChallan;
    const html = this.challanInvoice.buildPackingSlipHtml(
      c,
      this.buildChallanPrintContext(c, new Date().toLocaleDateString('en-IN'))
    );
    this.challanInvoice.printPackingSlip(html);
  }

  private buildChallanPrintContext(c: any, challanDateText: string) {
    return this.challanInvoice.buildPackingSlipContextFromDraft({
      draft: this.draft,
      challan: c,
      draftId: this.draftId,
      challanDateText,
      crmCustomer: this.challanCustomer,
    });
  }

  private esc(v: any): string {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildChallanPrintHtml(c: any): string {
    const lines = Array.isArray(c?.lines) ? c.lines : [];
    const rowsPerPage = 14;
    const chunks: any[][] = [];
    for (let i = 0; i < lines.length; i += rowsPerPage) chunks.push(lines.slice(i, i + rowsPerPage));
    if (chunks.length === 0) chunks.push([]);
    const totalPcs = lines.reduce((s: number, l: any) => s + Number(l?.dispatchQty || 0), 0);
    const company = this.esc(String(this.draft?.storeName || this.draft?.store?.name || 'MOHILYA COUTURE PRIVATE LIMITED'));
    const addr = this.esc(String(this.draft?.storeAddress || this.draft?.store?.address || ''));
    const gst = this.esc(String(this.draft?.storeGstin || this.draft?.gstin || ''));
    const contact = this.esc(String(this.draft?.storePhone || this.draft?.phone || ''));
    const customer = this.esc(c?.customerName || `${this.draft?.firstName || ''} ${this.draft?.lastName || ''}`.trim());
    const orderNo = this.esc(c?.orderNumber || this.draft?.orderNumber || this.draftId);
    const challanNo = this.esc(c?.challanNumber || '');
    const challanDate = this.esc(new Date().toLocaleDateString('en-IN'));

    const pages = chunks.map((chunk, pageIdx) => {
      const bodyRows = chunk.map((l: any, i: number) => {
        const sr = pageIdx * rowsPerPage + i + 1;
        return `<tr><td>${sr}</td><td>${this.esc(l?.name || '-')}</td><td>${this.esc(l?.color || '-')}</td><td>${this.esc(l?.sku || '-')}</td><td>${this.esc(l?.size || '-')}</td><td class="num">${Number(l?.dispatchQty || 0)}</td></tr>`;
      }).join('');
      const totalRow = pageIdx === chunks.length - 1
        ? `<tr class="total-row"><td colspan="5">TOTAL PCS</td><td class="num">${totalPcs}</td></tr>`
        : '';
      return `<section class="page">
        <div class="head">
          <div><h1>${company}</h1><div class="sub">${addr}</div></div>
          <div class="right"><div><b>GSTIN:</b> ${gst || '-'}</div><div><b>Contact:</b> ${contact || '-'}</div></div>
        </div>
        <div class="title">PACKING SLIP</div>
        <div class="meta">
          <div><b>Name:</b> ${customer || '-'}</div>
          <div><b>Packing Slip No:</b> ${challanNo}</div>
          <div><b>Order No:</b> ${orderNo}</div>
          <div><b>Date:</b> ${challanDate}</div>
        </div>
        <table><thead><tr><th>SR.</th><th>DESCRIPTION OF GOODS</th><th>COLOR</th><th>SKU</th><th>SIZE</th><th>TOTAL PCS</th></tr></thead><tbody>${bodyRows}${totalRow}</tbody></table>
        <div class="foot"><span>Receiver's Signature</span><span>For, ${company}</span></div>
      </section>`;
    }).join('');

    return `<!doctype html><html><head><meta charset="utf-8"><title>${challanNo || 'Sales Challan'}</title>
      <style>@page { size:A4; margin:10mm; } body{font-family:Arial,sans-serif;margin:0;} .page{page-break-after:always;border:1px solid #444;padding:8px;margin:0 0 8px 0;} .page:last-child{page-break-after:auto;}
      .head{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #444;padding-bottom:6px;} h1{margin:0;font-size:22px;letter-spacing:.4px;} .sub{font-size:12px;margin-top:2px;white-space:pre-line;}
      .right{font-size:12px;text-align:right;} .title{text-align:center;font-weight:700;margin:6px 0;font-size:16px;border-bottom:1px solid #444;padding-bottom:4px;}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;font-size:12px;margin:6px 0 8px;} table{width:100%;border-collapse:collapse;font-size:12px;}
      th,td{border:1px solid #444;padding:4px 5px;} th{background:#f3f4f6;text-align:center;} .num{text-align:right;} .total-row td{font-weight:700;background:#fafafa;}
      .foot{margin-top:18px;display:flex;justify-content:space-between;font-size:12px;font-weight:600;}</style></head><body>${pages}</body></html>`;
  }
}

