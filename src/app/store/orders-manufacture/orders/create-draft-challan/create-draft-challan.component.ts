import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
} from '@angular/fire/firestore';
import { ChallanInvoiceService } from '../../services/challan-invoice.service';
import {
  aggregateSizesFromColorVariants,
  totalInventoryFromColorVariants,
  variantStockKey,
} from '../../../products-manufacture/product-color-variant.util';
import {
  CrmTransportMasterRow,
  fetchTransportMastersForStore,
} from '../../../crm-manufacture/crm-transport-masters.util';

type ChallanLine = {
  productId: string;
  variantId?: string;
  name: string;
  sku: string;
  hsn?: string;
  color: string;
  size: string;
  /** Set line: size keys from order (XS…6XL), same source as tax invoice. */
  isSet: boolean;
  selectedSizes: string[];
  orderedQty: number;
  alreadyDispatchedQty: number;
  scannedQty: number;
  /** Max units/sets scannable for this line: min(order remaining, current stock). */
  maxDispatchableByStock: number;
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
export class CreateDraftChallanComponent implements OnInit, OnDestroy {
  @ViewChild('barcodeVideo') barcodeVideo!: ElementRef<HTMLVideoElement>;
  @ViewChild('scanField') scanField!: ElementRef<HTMLInputElement>;

  storeId = '';
  draftId = '';
  editChallanId = '';
  loading = true;
  creating = false;
  draft: any = null;
  challanNoPreview = 'GT/01';
  parcelCount = 1;
  scanInput = '';
  scanMessage = '';
  pendingScanRaw = '';
  pendingScanCandidates: number[] = [];
  selectedPendingScanIdx = -1;
  lines: ChallanLine[] = [];
  createdChallan: any = null;
  /** CRM customer (`stores/.../customers/{id}`) — transport + GST same as POS / view-order. */
  private challanCustomer: any | null = null;
  transportMastersList: CrmTransportMasterRow[] = [];
  selectedTransportMasterId = '';
  transporterName = '';
  transporterGstNo = '';
  lrNo = '';
  private productColorById: Record<string, string> = {};
  private productHsnById: Record<string, string> = {};
  /** Full product docs for stock caps (same location rules as inventory deduction). */
  private productById: Record<string, any> = {};
  private editChallanDoc: any | null = null;
  /** Cache for peekNextChallanNo — cleared after every successful createChallan. */
  private cachedChallanNo: string | null = null;

  // Camera barcode / QR scan (native BarcodeDetector + html5-qrcode fallback for Safari / iPhone)
  showBarcodeScanner = false;
  useHtml5Scanner = false;
  barcodeScanError = '';
  barcodeScannerUnsupported = false;
  private barcodeScanHandled = false;
  private barcodeStream: MediaStream | null = null;
  private barcodeDetector: any = null;
  private barcodeScanRaf: number | null = null;
  private html5QrCode: any = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private challanInvoice: ChallanInvoiceService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnDestroy(): void {
    void this.closeBarcodeScanner();
  }

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug') || '';
    const id = this.route.snapshot.paramMap.get('id') || '';
    if (!slug || !id) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    this.draftId = id;
    this.editChallanId = String(this.route.snapshot.queryParamMap.get('editChallanId') || '').trim();
    await this.load();
  }

  get isEditMode(): boolean {
    return !!this.editChallanId;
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
      await this.loadTransportMasters();
      this.initializeTransportDetails();
      await this.loadProductMetaForDraftItems();
      const dispatchedMap = await this.loadAlreadyDispatchedMap();
      this.lines = (Array.isArray(this.draft.items) ? this.draft.items : []).map((it: any) => {
        const productId = String(it?.productId || it?.id || '');
        const sku = String(it?.sku || '').trim();
        const color = this.itemColor(it);
        const size = this.itemSize(it);
        const orderedQty = Math.max(0, Number(it?.quantity || 0));
        const already = this.getAlreadyDispatchedQty(dispatchedMap, productId, sku, color, size);
        const setCfg = this.extractSetSizeConfig(it);
        const selectedSizes = setCfg.selectedSizes;
        return {
        productId,
        variantId: this.resolveVariantIdFromDraftItem(it),
        name: String(it?.name || 'Item'),
        sku,
        hsn: String(it?.hsn || this.productHsnById[productId] || '621142').trim() || '621142',
        color,
        size,
        isSet: !!it?.isSet,
        selectedSizes,
        orderedQty,
        alreadyDispatchedQty: Math.min(orderedQty, already),
        scannedQty: 0,
        maxDispatchableByStock: 0,
        sizeBreakupRunning: {},
        setSizeQtyPerSet: setCfg.setSizeQtyPerSet,
      };});
      for (const line of this.lines) {
        line.maxDispatchableByStock = this.computeMaxDispatchableByStock(line);
      }
      this.challanNoPreview = await this.peekNextChallanNo();
      if (this.isEditMode) {
        await this.loadChallanForEdit();
      }
    } catch (e) {
      console.error(e);
      this.draft = null;
      this.challanCustomer = null;
    } finally {
      this.loading = false;
    }
  }

  private challanLineKey(v: {
    productId?: string;
    variantId?: string;
    sku?: string;
    color?: string;
    size?: string;
  }): string {
    const n = (x: any) => String(x || '').trim().toLowerCase().replace(/\s+/g, '');
    return `${n(v.productId)}|${n(v.variantId)}|${n(v.sku)}|${n(v.color)}|${n(v.size)}`;
  }

  private challanLineFallbackKey(v: { productId?: string; sku?: string; color?: string; size?: string }): string {
    const n = (x: any) => String(x || '').trim().toLowerCase().replace(/\s+/g, '');
    return `${n(v.productId)}|${n(v.sku)}|${n(v.color)}|${n(v.size)}`;
  }

  private parseSizeBreakup(line: any): Record<string, number> {
    const src = line?.sizeBreakup;
    if (!src || typeof src !== 'object') return {};
    const out: Record<string, number> = {};
    for (const k of Object.keys(src)) {
      const nk = this.normSizeKey(k);
      const qty = Math.max(0, Number((src as any)[k] || 0));
      if (!nk || qty <= 0) continue;
      out[nk] = qty;
    }
    return out;
  }

  private buildSetSizeBreakupForQty(line: ChallanLine, qty: number): Record<string, number> {
    const out: Record<string, number> = {};
    const q = Math.max(0, Math.floor(Number(qty || 0)));
    if (q <= 0) return out;
    for (const s of line.selectedSizes) {
      const key = this.normSizeKey(s);
      const perSet = Math.max(1, Number(line.setSizeQtyPerSet?.[key] || 1));
      out[key] = q * perSet;
    }
    return out;
  }

  private applyEditQtyToLine(line: ChallanLine, qty: number): void {
    const q = Math.max(0, Math.floor(Number(qty || 0)));
    line.scannedQty = q;
    if (line.isSet && line.selectedSizes.length > 0) {
      line.sizeBreakupRunning = this.buildSetSizeBreakupForQty(line, q);
    } else {
      const sizeKey = this.normSizeKey(this.defaultSizeKeyForLine(line));
      line.sizeBreakupRunning = q > 0 && sizeKey ? { [sizeKey]: q } : {};
    }
  }

  setLineQtyByInput(line: ChallanLine, raw: any): void {
    const qty = Math.max(0, Math.floor(Number(raw || 0)));
    const cap = this.remainingQty(line);
    if (qty > cap) {
      alert(`Qty cannot exceed ${cap} for ${line.name}.`);
      return;
    }
    this.applyEditQtyToLine(line, qty);
  }

  increaseLineQty(line: ChallanLine): void {
    const cap = this.remainingQty(line);
    if (line.scannedQty >= cap) return;
    this.applyEditQtyToLine(line, line.scannedQty + 1);
  }

  decreaseLineQty(line: ChallanLine): void {
    if (line.scannedQty <= 0) return;
    this.applyEditQtyToLine(line, line.scannedQty - 1);
  }

  private async loadChallanForEdit(): Promise<void> {
    if (!this.isEditMode) return;
    try {
      const challanRef = doc(
        this.firestore,
        `stores/${this.storeId}/draftOrders/${this.draftId}/challans/${this.editChallanId}`
      );
      const snap = await getDoc(challanRef);
      if (!snap.exists()) {
        alert('Challan not found.');
        this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', this.draftId]);
        return;
      }
      this.editChallanDoc = { id: snap.id, ...(snap.data() as any) };
      this.challanNoPreview = String(this.editChallanDoc?.challanNumber || this.challanNoPreview);
      this.parcelCount = Math.max(1, Number(this.editChallanDoc?.parcelCount || 1));
      this.selectedTransportMasterId = String(this.editChallanDoc?.transportMasterId || '').trim();
      this.transporterName = String(this.editChallanDoc?.transporterName || '').trim();
      this.transporterGstNo = String(
        this.editChallanDoc?.transporterGstNo || this.editChallanDoc?.transportGstin || ''
      ).trim();
      this.lrNo = String(this.editChallanDoc?.lrNo || '').trim();

      const existingLines = Array.isArray(this.editChallanDoc?.lines) ? this.editChallanDoc.lines : [];
      const byStrict = new Map<string, any>();
      const byFallback = new Map<string, any>();
      for (const l of existingLines) {
        byStrict.set(this.challanLineKey(l), l);
        byFallback.set(this.challanLineFallbackKey(l), l);
      }
      for (const line of this.lines) {
        const strict = byStrict.get(this.challanLineKey(line));
        const fallback = byFallback.get(this.challanLineFallbackKey(line));
        const old = strict || fallback;
        const oldQty = Math.max(0, Number(old?.dispatchQty || old?.setCount || 0));
        line.alreadyDispatchedQty = Math.max(0, Number(line.alreadyDispatchedQty || 0) - oldQty);
        this.applyEditQtyToLine(line, oldQty);
        const oldBreakup = this.parseSizeBreakup(old);
        if (Object.keys(oldBreakup).length) line.sizeBreakupRunning = oldBreakup;
        const baseCap = this.computeMaxDispatchableByStock(line);
        line.maxDispatchableByStock = Math.min(this.remainingQty(line), baseCap + oldQty);
      }
      this.createdChallan = this.editChallanDoc;
    } catch (e) {
      console.error('loadChallanForEdit', e);
      alert('Unable to open challan edit.');
      this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', this.draftId]);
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

  private async loadTransportMasters(): Promise<void> {
    if (!this.storeId) {
      this.transportMastersList = [];
      return;
    }
    try {
      this.transportMastersList = await fetchTransportMastersForStore(this.firestore, this.storeId);
    } catch (e) {
      console.error('loadTransportMasters', e);
      this.transportMastersList = [];
    }
  }

  private initializeTransportDetails(): void {
    const draftTransportMasterId = String(this.draft?.transportMasterId || '').trim();
    const customerTransportMasterId = String(this.challanCustomer?.transportMasterId || '').trim();
    this.selectedTransportMasterId = draftTransportMasterId || customerTransportMasterId;

    this.transporterName = String(
      this.draft?.transporterName || this.challanCustomer?.transporterName || ''
    ).trim();
    this.transporterGstNo = String(
      this.draft?.transporterGstNo ||
        this.draft?.transportGstin ||
        this.challanCustomer?.transporterGstin ||
        ''
    ).trim();
    this.lrNo = String(this.draft?.lrNo || '').trim();

    if (this.selectedTransportMasterId) {
      this.onTransportMasterChange(this.selectedTransportMasterId);
    }
  }

  onTransportMasterChange(masterId: string): void {
    const id = String(masterId || '').trim();
    this.selectedTransportMasterId = id;
    if (!id) return;
    const m = this.transportMastersList.find((t) => t.id === id);
    if (!m) return;
    this.transporterName = String(m.name || '').trim();
    this.transporterGstNo = String(m.gstNumber || '').trim();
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
    const pid = String(it?.productId || it?.id || '').trim();
    if (pid && this.productColorById[pid]) return this.productColorById[pid];
    return '';
  }

  private async loadProductMetaForDraftItems(): Promise<void> {
    this.productColorById = {};
    this.productHsnById = {};
    this.productById = {};
    const items = Array.isArray(this.draft?.items) ? this.draft.items : [];
    const rawIds: string[] = items.map((it: any) => String(it?.productId || it?.id || '').trim());
    const ids: string[] = Array.from(new Set(rawIds.filter((x: string) => x.length > 0)));
    if (!ids.length) return;
    await Promise.all(
      ids.map(async (pid: string) => {
        try {
          const ps = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${pid}`));
          if (!ps.exists()) return;
          const pd: any = ps.data() || {};
          this.productById[pid] = pd;
          const color = String(pd?.color || '').trim();
          const hsn = String(pd?.hsn || pd?.hsnCode || '').trim();
          if (color) this.productColorById[pid] = color;
          if (hsn) this.productHsnById[pid] = hsn;
        } catch {
          // no-op
        }
      })
    );
  }

  /** Real color-variant id from draft line (avoids storing `cvset:…` as variantId). */
  private resolveVariantIdFromDraftItem(it: any): string {
    const so = String(it?.selectedOptionId || '').trim();
    let m = so.match(/^cvset:([^:]+):/);
    if (m?.[1]) return m[1].trim();
    m = so.match(/^cv:([^:]+):/);
    if (m?.[1]) return m[1].trim();
    const direct = String(it?.variantId || '').trim();
    if (direct && !direct.includes(':')) return direct;
    return '';
  }

  private draftStockLocationId(): string {
    return String(this.draft?.location?.id || 'primary').trim() || 'primary';
  }

  private findVariantForChallanLine(product: any, line: ChallanLine): any | null {
    if (!product?.useColorVariants || !Array.isArray(product.colorVariants)) return null;
    const vid = String(line.variantId || '').trim();
    if (vid) {
      const v = product.colorVariants.find((x: any) => String(x?.id || '') === vid);
      if (v) return v;
    }
    const cn = this.normalize(line.color);
    if (cn) {
      const v = product.colorVariants.find(
        (x: any) => this.normalize(String(x?.color || x?.colorName || x?.name || '')) === cn
      );
      if (v) return v;
    }
    return product.colorVariants[0] || null;
  }

  private readSizeInventoryPrimaryVariant(variant: any, sizeNorm: string): number {
    const rows = Array.isArray(variant?.sizes) ? variant.sizes : [];
    const row = rows.find((s: any) => this.normalizeSizeLabel(String(s?.label || '')) === sizeNorm);
    return Math.max(0, Number(row?.inventory || 0));
  }

  private readSizeInventoryPrimaryPlain(product: any, sizeNorm: string): number {
    const rows = Array.isArray(product?.sizes) ? product.sizes : [];
    const row = rows.find((s: any) => this.normalizeSizeLabel(String(s?.label || '')) === sizeNorm);
    return Math.max(0, Number(row?.inventory || 0));
  }

  private readBranchStock(product: any, locId: string, variantId: string, sizeNorm: string): number {
    const branch =
      product?.locationStock && typeof product.locationStock === 'object'
        ? product.locationStock[locId] || {}
        : {};
    const key = variantId ? variantStockKey(variantId, sizeNorm) : sizeNorm;
    return Math.max(0, Number(branch[key] || 0));
  }

  /** On-hand qty for one size on this line (respects draft warehouse / primary). */
  private inventoryForLineSize(product: any, line: ChallanLine, sizeNorm: string): number {
    const locId = this.draftStockLocationId();
    const isMain = locId === 'primary';
    if (product?.useColorVariants && Array.isArray(product.colorVariants)) {
      const v = this.findVariantForChallanLine(product, line);
      const vid = v ? String(v.id || '') : '';
      if (isMain) {
        if (!v) return 0;
        return this.readSizeInventoryPrimaryVariant(v, sizeNorm);
      }
      return this.readBranchStock(product, locId, vid, sizeNorm);
    }
    if (isMain) {
      return this.readSizeInventoryPrimaryPlain(product, sizeNorm);
    }
    return this.readBranchStock(product, locId, '', sizeNorm);
  }

  /**
   * How many units (non-set) or sets (set line) can still be dispatched for this line,
   * capped by order remaining and live stock.
   */
  private computeMaxDispatchableByStock(line: ChallanLine): number {
    const remaining = this.remainingQty(line);
    if (remaining <= 0) return 0;
    const product = this.productById[line.productId];
    if (!product) return 0;

    if (line.isSet && line.selectedSizes.length > 0) {
      let maxSets = Number.POSITIVE_INFINITY;
      for (const s of line.selectedSizes) {
        const nk = this.normSizeKey(s);
        const need = Math.max(1, Number(line.setSizeQtyPerSet?.[nk] || 1));
        const inv = this.inventoryForLineSize(product, line, this.normalizeSizeLabel(nk));
        const can = Math.floor(inv / need);
        maxSets = Math.min(maxSets, can);
      }
      if (!Number.isFinite(maxSets)) maxSets = 0;
      return Math.min(remaining, Math.max(0, maxSets));
    }

    const sizeKey = this.normalizeSizeLabel(this.defaultSizeKeyForLine(line));
    if (!sizeKey) return 0;
    const inv = this.inventoryForLineSize(product, line, sizeKey);
    return Math.min(remaining, inv);
  }

  /** True if this line still has order qty left but no stock to ship. */
  lineHasStockBlock(line: ChallanLine): boolean {
    return this.remainingQty(line) > 0 && line.maxDispatchableByStock <= 0;
  }

  get anyStockBlocked(): boolean {
    return this.lines.some((l) => this.lineHasStockBlock(l));
  }

  /** Sum of max dispatchable across lines (stock-capped). */
  get dispatchableByStockTotal(): number {
    return this.lines.reduce((s, l) => s + l.maxDispatchableByStock, 0);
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
    const candidates = this.lines
      .map((l, idx) => ({ l, idx }))
      .filter((x) => this.scannableRemaining(x.l) > 0 && this.lineMatchesScan(x.l, raw))
      .map((x) => x.idx);

    if (candidates.length === 0) {
      this.clearPendingScanSelection();
      this.scanMessage = `Item not allowed in this order or already fully scanned for this challan: ${raw}`;
      return;
    }

    if (candidates.length === 1) {
      this.clearPendingScanSelection();
      this.applyScanToLine(candidates[0], raw);
      return;
    }

    // Prefer exact color token if scanner sends "SKU-COLOR" / "SKU/COLOR" / with spaces.
    const preferred = this.pickCandidateByColorToken(candidates, raw);
    if (preferred !== null) {
      this.clearPendingScanSelection();
      this.applyScanToLine(preferred, raw);
      return;
    }

    // Ambiguous scan: ask user which order line to consume.
    this.pendingScanRaw = raw;
    this.pendingScanCandidates = candidates;
    this.selectedPendingScanIdx = candidates[0] ?? -1;
    this.scanMessage = `Multiple order lines matched scan "${raw}". Please choose color/line below, then click "Apply Selected".`;
  }

  applySelectedPendingScan(): void {
    if (!this.pendingScanRaw || this.selectedPendingScanIdx < 0) return;
    const idx = this.selectedPendingScanIdx;
    if (!this.pendingScanCandidates.includes(idx)) return;
    this.applyScanToLine(idx, this.pendingScanRaw);
    this.clearPendingScanSelection();
  }

  cancelPendingScan(): void {
    const raw = this.pendingScanRaw;
    this.clearPendingScanSelection();
    if (raw) this.scanMessage = `Scan cancelled: ${raw}`;
  }

  pendingCandidateLabel(idx: number): string {
    const line = this.lines[idx];
    if (!line) return 'Unknown line';
    const color = line.color || 'No Color';
    const size = this.lineSizeDisplay(line);
    return `${line.name} | ${line.sku || '—'} | ${color} | ${size} | Can scan ${this.scannableRemaining(line)} / cap ${line.maxDispatchableByStock}`;
  }

  private clearPendingScanSelection(): void {
    this.pendingScanRaw = '';
    this.pendingScanCandidates = [];
    this.selectedPendingScanIdx = -1;
  }

  private pickCandidateByColorToken(candidates: number[], raw: string): number | null {
    const scannedNorm = this.normalize(raw).replace(/[^a-z0-9]/g, '');
    for (const idx of candidates) {
      const line = this.lines[idx];
      const colorNorm = this.normalize(line?.color || '').replace(/[^a-z0-9]/g, '');
      if (colorNorm && scannedNorm.includes(colorNorm)) return idx;
    }
    return null;
  }

  private applyScanToLine(idx: number, raw: string): void {
    const line = this.lines[idx];
    if (!line) return;
    const cap = line.maxDispatchableByStock;
    if (line.scannedQty >= cap) {
      this.scanMessage =
        cap <= 0
          ? `No stock to dispatch for this line: ${line.name}`
          : `Max scannable for this line is ${cap} (stock / order cap).`;
      return;
    }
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
  public remainingQty(line: ChallanLine): number {
    return Math.max(0, Number(line.orderedQty || 0) - Number(line.alreadyDispatchedQty || 0));
  }

  /** How many more units/sets can be scanned (capped by stock and order remaining). */
  scannableRemaining(line: ChallanLine): number {
    return Math.max(0, Number(line.maxDispatchableByStock || 0) - Number(line.scannedQty || 0));
  }

  private lineKey(productId: string, sku: string, color: string, size: string): string {
    const n = (v: string) =>
      String(v || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '');
    return `${n(productId)}|${n(sku)}|${n(color)}|${n(size)}`;
  }

  private addQtyToMap(map: Map<string, number>, key: string, qty: number): void {
    map.set(key, Math.max(0, Number(map.get(key) || 0)) + Math.max(0, Number(qty || 0)));
  }

  private getAlreadyDispatchedQty(
    map: Map<string, number>,
    productId: string,
    sku: string,
    color: string,
    size: string
  ): number {
    const strict = Math.max(0, Number(map.get(this.lineKey(productId, sku, color, size)) || 0));
    if (strict > 0) return strict;

    // Important: never spill one color's dispatched qty into another color line.
    // Fallbacks are allowed only when current line itself has no color/size identity.
    const colorNorm = String(color || '').trim();
    const sizeNorm = String(size || '').trim();

    if (!colorNorm) {
      const bySkuSize = Math.max(0, Number(map.get(this.lineKey(productId, sku, '', size)) || 0));
      if (bySkuSize > 0) return bySkuSize;
    }
    if (!colorNorm && !sizeNorm) {
      const bySkuOnly = Math.max(0, Number(map.get(this.lineKey(productId, sku, '', '')) || 0));
      if (bySkuOnly > 0) return bySkuOnly;
    }
    return 0;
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
          const productId = String(l?.productId || '');
          const sku = String(l?.sku || '');
          const color = String(l?.color || '');
          const size = String(l?.size || '');
          const qty = Math.max(0, Number(l?.dispatchQty || 0));
          this.addQtyToMap(map, this.lineKey(productId, sku, color, size), qty);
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

  private normalizeSizeLabel(v: string): string {
    return String(v || '').trim().toUpperCase();
  }

  private decrementSizeInventory(rows: any[], sizeLabel: string, qty: number): void {
    if (!Array.isArray(rows) || !sizeLabel || qty <= 0) return;
    const want = this.normalizeSizeLabel(sizeLabel);
    const row = rows.find((r: any) => this.normalizeSizeLabel(String(r?.label || '')) === want);
    if (!row) return;
    const current = Number(row.inventory || 0);
    row.inventory = Math.max(0, current - qty);
  }

  private adjustSizeInventory(rows: any[], sizeLabel: string, deltaQty: number): void {
    if (!Array.isArray(rows) || !sizeLabel || !Number.isFinite(deltaQty) || deltaQty === 0) return;
    const want = this.normalizeSizeLabel(sizeLabel);
    const row = rows.find((r: any) => this.normalizeSizeLabel(String(r?.label || '')) === want);
    if (!row) return;
    const current = Number(row.inventory || 0);
    row.inventory = Math.max(0, current + deltaQty);
  }

  private buildSizeDeductionMap(line: ChallanLine): Record<string, number> {
    const explicit = line.sizeBreakupRunning || {};
    const keys = Object.keys(explicit);
    if (keys.length > 0) {
      const out: Record<string, number> = {};
      for (const k of keys) {
        const nk = this.normalizeSizeLabel(k);
        const q = Math.max(0, Number(explicit[k] || 0));
        if (!nk || q <= 0) continue;
        out[nk] = (out[nk] || 0) + q;
      }
      return out;
    }

    const fallback: Record<string, number> = {};
    if (line.isSet && line.selectedSizes.length) {
      for (const s of line.selectedSizes) {
        const nk = this.normalizeSizeLabel(s);
        if (!nk) continue;
        fallback[nk] = (fallback[nk] || 0) + Math.max(0, Number(line.scannedQty || 0));
      }
    } else {
      const sizeKey = this.normalizeSizeLabel(line.size || line.selectedSizes?.[0] || '');
      if (sizeKey) fallback[sizeKey] = Math.max(0, Number(line.scannedQty || 0));
    }
    return fallback;
  }

  private buildInventoryDeductionByProduct(
    lines: ChallanLine[]
  ): Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }> {
    const byProduct = new Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }>();
    for (const l of lines) {
      const productId = String(l.productId || '').trim();
      if (!productId) continue;
      const bucket = byProduct.get(productId) || { variantSizeQty: {}, plainSizeQty: {} };
      const sizeDeduction = this.buildSizeDeductionMap(l);
      const variantId = String(l.variantId || '').trim();
      for (const sizeLabel of Object.keys(sizeDeduction)) {
        const qty = Math.max(0, Number(sizeDeduction[sizeLabel] || 0));
        if (qty <= 0) continue;
        const normSize = this.normalizeSizeLabel(sizeLabel);
        if (!normSize) continue;
        if (variantId) {
          const k = `${variantId}||${normSize}`;
          bucket.variantSizeQty[k] = (bucket.variantSizeQty[k] || 0) + qty;
        } else {
          bucket.plainSizeQty[normSize] = (bucket.plainSizeQty[normSize] || 0) + qty;
        }
      }
      byProduct.set(productId, bucket);
    }
    return byProduct;
  }

  private buildInventoryMapFromStoredLines(
    lines: any[]
  ): Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }> {
    const byProduct = new Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }>();
    for (const l of Array.isArray(lines) ? lines : []) {
      const productId = String(l?.productId || '').trim();
      if (!productId) continue;
      const bucket = byProduct.get(productId) || { variantSizeQty: {}, plainSizeQty: {} };
      const variantId = String(l?.variantId || '').trim();
      const sizeBreakup =
        l?.sizeBreakup && typeof l.sizeBreakup === 'object' ? (l.sizeBreakup as Record<string, any>) : {};
      const keys = Object.keys(sizeBreakup);
      if (keys.length > 0) {
        for (const k of keys) {
          const sizeLabel = this.normalizeSizeLabel(k);
          const qty = Math.max(0, Number(sizeBreakup[k] || 0));
          if (!sizeLabel || qty <= 0) continue;
          if (variantId) {
            const dk = `${variantId}||${sizeLabel}`;
            bucket.variantSizeQty[dk] = (bucket.variantSizeQty[dk] || 0) + qty;
          } else {
            bucket.plainSizeQty[sizeLabel] = (bucket.plainSizeQty[sizeLabel] || 0) + qty;
          }
        }
      } else {
        const qty = Math.max(0, Number(l?.dispatchQty || l?.setCount || 0));
        const sizeLabel = this.normalizeSizeLabel(
          String(l?.size || (Array.isArray(l?.selectedSetSizes) ? l.selectedSetSizes[0] : '') || '')
        );
        if (qty > 0 && sizeLabel) {
          if (variantId) {
            const dk = `${variantId}||${sizeLabel}`;
            bucket.variantSizeQty[dk] = (bucket.variantSizeQty[dk] || 0) + qty;
          } else {
            bucket.plainSizeQty[sizeLabel] = (bucket.plainSizeQty[sizeLabel] || 0) + qty;
          }
        }
      }
      byProduct.set(productId, bucket);
    }
    return byProduct;
  }

  private buildInventoryDeltaByProduct(
    oldMap: Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }>,
    newMap: Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }>
  ): Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }> {
    const out = new Map<string, { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }>();
    const productIds = new Set<string>([...oldMap.keys(), ...newMap.keys()]);
    for (const pid of productIds) {
      const oldBucket = oldMap.get(pid) || { variantSizeQty: {}, plainSizeQty: {} };
      const newBucket = newMap.get(pid) || { variantSizeQty: {}, plainSizeQty: {} };
      const merged: { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> } = {
        variantSizeQty: {},
        plainSizeQty: {},
      };
      const vk = new Set<string>([
        ...Object.keys(oldBucket.variantSizeQty),
        ...Object.keys(newBucket.variantSizeQty),
      ]);
      for (const k of vk) {
        const delta = Number(newBucket.variantSizeQty[k] || 0) - Number(oldBucket.variantSizeQty[k] || 0);
        if (delta !== 0) merged.variantSizeQty[k] = delta;
      }
      const pk = new Set<string>([
        ...Object.keys(oldBucket.plainSizeQty),
        ...Object.keys(newBucket.plainSizeQty),
      ]);
      for (const k of pk) {
        const delta = Number(newBucket.plainSizeQty[k] || 0) - Number(oldBucket.plainSizeQty[k] || 0);
        if (delta !== 0) merged.plainSizeQty[k] = delta;
      }
      if (Object.keys(merged.variantSizeQty).length || Object.keys(merged.plainSizeQty).length) {
        out.set(pid, merged);
      }
    }
    return out;
  }

  private applyInventoryDeductionForChallan(
    t: any,
    productId: string,
    product: any,
    deduction: { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }
  ): void {
    const locId = String(this.draft?.location?.id || 'primary').trim() || 'primary';
    const isMain = locId === 'primary';
    const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);

    if (product?.useColorVariants && Array.isArray(product?.colorVariants)) {
      if (isMain) {
        const colorVariants = (product.colorVariants as any[]).map((v: any) => ({
          ...v,
          sizes: Array.isArray(v?.sizes) ? v.sizes.map((s: any) => ({ ...s })) : [],
        }));
        for (const key of Object.keys(deduction.variantSizeQty)) {
          const [variantId, sizeLabel] = key.split('||');
          const qty = Math.max(0, Number(deduction.variantSizeQty[key] || 0));
          if (!variantId || !sizeLabel || qty <= 0) continue;
          const v = colorVariants.find((x: any) => String(x?.id || '') === variantId);
          if (v && Array.isArray(v.sizes)) {
            this.decrementSizeInventory(v.sizes, sizeLabel, qty);
          }
        }
        const sizes = aggregateSizesFromColorVariants(colorVariants as any);
        const totalInventory = totalInventoryFromColorVariants(colorVariants as any);
        t.update(productRef, { colorVariants, sizes, totalInventory });
      } else {
        const locationStock: Record<string, Record<string, number>> =
          product?.locationStock && typeof product.locationStock === 'object'
            ? { ...product.locationStock }
            : {};
        const branch = { ...(locationStock[locId] || {}) };
        for (const key of Object.keys(deduction.variantSizeQty)) {
          const [variantId, sizeLabel] = key.split('||');
          const qty = Math.max(0, Number(deduction.variantSizeQty[key] || 0));
          if (!sizeLabel || qty <= 0) continue;
          const stockKey = variantId ? variantStockKey(variantId, sizeLabel) : sizeLabel;
          const current = Math.max(0, Number(branch[stockKey] || 0) || 0);
          branch[stockKey] = Math.max(0, current - qty);
        }
        locationStock[locId] = branch;
        t.update(productRef, { locationStock });
      }
    } else {
      if (isMain) {
        const sizes = Array.isArray(product?.sizes) ? product.sizes.map((s: any) => ({ ...s })) : [];
        for (const sizeLabel of Object.keys(deduction.plainSizeQty)) {
          const qty = Math.max(0, Number(deduction.plainSizeQty[sizeLabel] || 0));
          if (qty <= 0) continue;
          this.decrementSizeInventory(sizes, sizeLabel, qty);
        }
        const totalInventory = sizes.reduce((sum: number, s: any) => sum + (Number(s?.inventory) || 0), 0);
        t.update(productRef, { sizes, totalInventory });
      } else {
        const locationStock: Record<string, Record<string, number>> =
          product?.locationStock && typeof product.locationStock === 'object'
            ? { ...product.locationStock }
            : {};
        const branch = { ...(locationStock[locId] || {}) };
        for (const sizeLabel of Object.keys(deduction.plainSizeQty)) {
          const qty = Math.max(0, Number(deduction.plainSizeQty[sizeLabel] || 0));
          if (qty <= 0) continue;
          const current = Math.max(0, Number(branch[sizeLabel] || 0) || 0);
          branch[sizeLabel] = Math.max(0, current - qty);
        }
        locationStock[locId] = branch;
        t.update(productRef, { locationStock });
      }
    }
  }

  private applyInventoryDeltaForChallan(
    t: any,
    productId: string,
    product: any,
    delta: { variantSizeQty: Record<string, number>; plainSizeQty: Record<string, number> }
  ): void {
    const locId = String(this.draft?.location?.id || 'primary').trim() || 'primary';
    const isMain = locId === 'primary';
    const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
    if (product?.useColorVariants && Array.isArray(product?.colorVariants)) {
      if (isMain) {
        const colorVariants = (product.colorVariants as any[]).map((v: any) => ({
          ...v,
          sizes: Array.isArray(v?.sizes) ? v.sizes.map((s: any) => ({ ...s })) : [],
        }));
        for (const key of Object.keys(delta.variantSizeQty || {})) {
          const [variantId, sizeLabel] = key.split('||');
          const qtyDelta = -Number(delta.variantSizeQty[key] || 0);
          if (!variantId || !sizeLabel || qtyDelta === 0) continue;
          const v = colorVariants.find((x: any) => String(x?.id || '') === variantId);
          if (v && Array.isArray(v.sizes)) this.adjustSizeInventory(v.sizes, sizeLabel, qtyDelta);
        }
        const sizes = aggregateSizesFromColorVariants(colorVariants as any);
        const totalInventory = totalInventoryFromColorVariants(colorVariants as any);
        t.update(productRef, { colorVariants, sizes, totalInventory });
      } else {
        const locationStock: Record<string, Record<string, number>> =
          product?.locationStock && typeof product.locationStock === 'object'
            ? { ...product.locationStock }
            : {};
        const branch = { ...(locationStock[locId] || {}) };
        for (const key of Object.keys(delta.variantSizeQty || {})) {
          const [variantId, sizeLabel] = key.split('||');
          const qtyDelta = -Number(delta.variantSizeQty[key] || 0);
          if (!sizeLabel || qtyDelta === 0) continue;
          const stockKey = variantId ? variantStockKey(variantId, sizeLabel) : sizeLabel;
          const current = Math.max(0, Number(branch[stockKey] || 0) || 0);
          branch[stockKey] = Math.max(0, current + qtyDelta);
        }
        locationStock[locId] = branch;
        t.update(productRef, { locationStock });
      }
    } else {
      if (isMain) {
        const sizes = Array.isArray(product?.sizes) ? product.sizes.map((s: any) => ({ ...s })) : [];
        for (const sizeLabel of Object.keys(delta.plainSizeQty || {})) {
          const qtyDelta = -Number(delta.plainSizeQty[sizeLabel] || 0);
          if (qtyDelta === 0) continue;
          this.adjustSizeInventory(sizes, sizeLabel, qtyDelta);
        }
        const totalInventory = sizes.reduce((sum: number, s: any) => sum + (Number(s?.inventory) || 0), 0);
        t.update(productRef, { sizes, totalInventory });
      } else {
        const locationStock: Record<string, Record<string, number>> =
          product?.locationStock && typeof product.locationStock === 'object'
            ? { ...product.locationStock }
            : {};
        const branch = { ...(locationStock[locId] || {}) };
        for (const sizeLabel of Object.keys(delta.plainSizeQty || {})) {
          const qtyDelta = -Number(delta.plainSizeQty[sizeLabel] || 0);
          if (qtyDelta === 0) continue;
          const current = Math.max(0, Number(branch[sizeLabel] || 0) || 0);
          branch[sizeLabel] = Math.max(0, current + qtyDelta);
        }
        locationStock[locId] = branch;
        t.update(productRef, { locationStock });
      }
    }
  }

  async createChallan(): Promise<void> {
    if (!this.draft || this.creating) return;
    if (this.isEditMode) {
      await this.updateChallan();
      return;
    }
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
    const overOrder = lines.find((l) => l.scannedQty > this.remainingQty(l));
    if (overOrder) {
      alert(`Scanned qty exceeds order remaining for item: ${overOrder.name}`);
      return;
    }
    const overStock = lines.find((l) => l.scannedQty > l.maxDispatchableByStock);
    if (overStock) {
      alert(`Scanned qty exceeds available stock for item: ${overStock.name}`);
      return;
    }
    this.creating = true;
    try {
      const challanNumber = await this.allocateChallanNo();
      const createdAt = Timestamp.now();
      const payload = {
        challanNumber,
        draftId: this.draftId,
        orderNumber: String(this.draft.orderNumber || this.draftId),
        salesOrderNumber: this.draft.salesOrderNumber || null,
        customerName: `${this.draft.firstName || ''} ${this.draft.lastName || ''}`.trim() || '—',
        createdAt,
        parcelCount: Number(this.parcelCount),
        transportMasterId: String(this.selectedTransportMasterId || '').trim(),
        transporterName: String(this.transporterName || '').trim(),
        transporterGstNo: String(this.transporterGstNo || '').trim(),
        transportGstin: String(this.transporterGstNo || '').trim(),
        lrNo: String(this.lrNo || '').trim(),
        totalScannedQty: lines.reduce((s, l) => s + l.scannedQty, 0),
        totalOrderedQty: this.orderedTotal,
        lines: lines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId || '',
          name: l.name,
          sku: l.sku,
          hsn: l.hsn || '621142',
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
      const challanRef = doc(collection(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}/challans`));
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);
      const inventoryByProduct = this.buildInventoryDeductionByProduct(lines);

      await runTransaction(this.firestore, async (t) => {
        // Transaction rule: do all reads first.
        const draftSnap = await t.get(draftRef);
        const draftData: any = draftSnap.exists() ? draftSnap.data() : {};
        const prev = Array.isArray(draftData?.challans) ? draftData.challans : [];

        const productReads: Array<{ productId: string; data: any }> = [];
        for (const [productId] of inventoryByProduct) {
          const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
          const productSnap = await t.get(productRef);
          if (productSnap.exists()) {
            productReads.push({ productId, data: productSnap.data() as any });
          }
        }

        // Writes only after all reads complete.
        t.set(challanRef, payload);
        t.update(draftRef, {
          challans: [
            ...prev,
            {
              id: challanRef.id,
              challanNumber,
              createdAt,
              parcelCount: Number(this.parcelCount),
              totalScannedQty: payload.totalScannedQty,
            },
          ],
          transportMasterId: payload.transportMasterId,
          transporterName: payload.transporterName,
          transporterGstNo: payload.transporterGstNo,
          transportGstin: payload.transportGstin,
          lrNo: payload.lrNo,
          updatedAt: Timestamp.now(),
        } as any);

        for (const row of productReads) {
          const deduction = inventoryByProduct.get(row.productId);
          if (!deduction) continue;
          this.applyInventoryDeductionForChallan(t, row.productId, row.data, deduction);
        }
      });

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

  private async updateChallan(): Promise<void> {
    if (!this.isEditMode || !this.editChallanDoc) return;
    if (await this.isChallanDispatchedInTaxInvoice()) {
      alert('This challan is already dispatched in tax invoice, so edit is blocked.');
      return;
    }
    if (!Number.isFinite(this.parcelCount) || this.parcelCount <= 0) {
      alert('Please enter valid parcel count.');
      return;
    }
    const lines = this.lines.filter((l) => l.scannedQty > 0);
    const overOrder = lines.find((l) => l.scannedQty > this.remainingQty(l));
    if (overOrder) {
      alert(`Qty exceeds order limit for item: ${overOrder.name}`);
      return;
    }
    const overStock = lines.find((l) => l.scannedQty > l.maxDispatchableByStock);
    if (overStock) {
      alert(`Qty exceeds stock limit for item: ${overStock.name}`);
      return;
    }
    this.creating = true;
    try {
      const now = Timestamp.now();
      const payload = {
        challanNumber: String(this.editChallanDoc?.challanNumber || ''),
        draftId: this.draftId,
        orderNumber: String(this.draft.orderNumber || this.draftId),
        salesOrderNumber: this.draft.salesOrderNumber || null,
        customerName: `${this.draft.firstName || ''} ${this.draft.lastName || ''}`.trim() || '—',
        createdAt: this.editChallanDoc?.createdAt || now,
        parcelCount: Number(this.parcelCount),
        transportMasterId: String(this.selectedTransportMasterId || '').trim(),
        transporterName: String(this.transporterName || '').trim(),
        transporterGstNo: String(this.transporterGstNo || '').trim(),
        transportGstin: String(this.transporterGstNo || '').trim(),
        lrNo: String(this.lrNo || '').trim(),
        totalScannedQty: lines.reduce((s, l) => s + l.scannedQty, 0),
        totalOrderedQty: this.orderedTotal,
        updatedAt: now,
        lines: lines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId || '',
          name: l.name,
          sku: l.sku,
          hsn: l.hsn || '621142',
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

      const oldMap = this.buildInventoryMapFromStoredLines(this.editChallanDoc?.lines || []);
      const newMap = this.buildInventoryDeductionByProduct(lines);
      const deltaByProduct = this.buildInventoryDeltaByProduct(oldMap, newMap);
      const challanRef = doc(
        this.firestore,
        `stores/${this.storeId}/draftOrders/${this.draftId}/challans/${this.editChallanId}`
      );
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${this.draftId}`);

      await runTransaction(this.firestore, async (t) => {
        const draftSnap = await t.get(draftRef);
        const draftData: any = draftSnap.exists() ? draftSnap.data() : {};
        const challanSummary = Array.isArray(draftData?.challans) ? draftData.challans : [];
        const updatedSummary = challanSummary.map((c: any) =>
          String(c?.id || '').trim() === this.editChallanId
            ? {
                ...c,
                parcelCount: payload.parcelCount,
                totalScannedQty: payload.totalScannedQty,
                updatedAt: now,
              }
            : c
        );

        const productReads: Array<{ productId: string; data: any }> = [];
        for (const [productId] of deltaByProduct) {
          const productRef = doc(this.firestore, `stores/${this.storeId}/products/${productId}`);
          const productSnap = await t.get(productRef);
          if (productSnap.exists()) {
            productReads.push({ productId, data: productSnap.data() as any });
          }
        }

        t.update(challanRef, payload as any);
        t.update(draftRef, {
          challans: updatedSummary,
          transportMasterId: payload.transportMasterId,
          transporterName: payload.transporterName,
          transporterGstNo: payload.transporterGstNo,
          transportGstin: payload.transportGstin,
          lrNo: payload.lrNo,
          updatedAt: now,
        } as any);

        for (const row of productReads) {
          const delta = deltaByProduct.get(row.productId);
          if (!delta) continue;
          this.applyInventoryDeltaForChallan(t, row.productId, row.data, delta);
        }
      });
      this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', this.draftId]);
    } catch (e) {
      console.error('updateChallan', e);
      alert('Failed to update challan.');
    } finally {
      this.creating = false;
    }
  }

  private async isChallanDispatchedInTaxInvoice(): Promise<boolean> {
    const convertedOrderId = String(this.draft?.convertedOrderId || '').trim();
    if (!convertedOrderId || !this.editChallanId) return false;
    try {
      const orderRef = doc(this.firestore, `stores/${this.storeId}/orders/${convertedOrderId}`);
      const snap = await getDoc(orderRef);
      if (!snap.exists()) return false;
      const orderData: any = snap.data() || {};
      const dispatches = Array.isArray(orderData?.dispatches) ? orderData.dispatches : [];
      return dispatches.some((d: any) => String(d?.sourceChallanId || '').trim() === this.editChallanId);
    } catch (e) {
      console.error('isChallanDispatchedInTaxInvoice', e);
      return true;
    }
  }

  downloadSlip(): void {
    if (!this.createdChallan) return;
    const c = {
      ...this.createdChallan,
      lines: Array.isArray(this.createdChallan?.lines)
        ? this.createdChallan.lines.map((l: any) => ({
            ...l,
            color: String(l?.color || '').trim() || this.itemColor(l)
          }))
        : []
    };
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

  openBarcodeScanner(): void {
    this.showBarcodeScanner = true;
    this.barcodeScanError = '';
    this.barcodeScannerUnsupported = false;
    this.barcodeScanHandled = false;
    this.useHtml5Scanner = false;
    setTimeout(() => void this.beginBarcodeScanning(), 200);
  }

  closeBarcodeScanner(): void {
    void this.stopAllBarcodeScanning();
    this.showBarcodeScanner = false;
    this.barcodeScanError = '';
    this.useHtml5Scanner = false;
    setTimeout(() => this.scanField?.nativeElement?.focus(), 100);
  }

  private async beginBarcodeScanning(): Promise<void> {
    if (!this.showBarcodeScanner) return;
    const win = window as any;
    const hasNative = typeof win.BarcodeDetector === 'function';
    if (hasNative) {
      await this.tryNativeBarcodeScanner();
    } else {
      this.useHtml5Scanner = true;
      this.cdr.detectChanges();
      setTimeout(() => void this.tryHtml5BarcodeScanner(), 0);
    }
  }

  private async getVideoStreamPreferRear(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera not supported in this browser');
    }
    const attempts: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'environment' } } },
      { video: { facingMode: 'environment' } },
      { video: { facingMode: { ideal: 'user' } } },
      { video: { facingMode: 'user' } },
      { video: true },
    ];
    let lastErr: any = null;
    for (const c of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(c);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Could not open camera');
  }

  private async tryNativeBarcodeScanner(): Promise<void> {
    const win = window as any;
    const video = this.barcodeVideo?.nativeElement;
    if (!video) {
      this.fallbackToHtml5AfterNativeFail();
      return;
    }
    try {
      this.barcodeDetector = new win.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar', 'qr_code'],
      });
      this.barcodeStream = await this.getVideoStreamPreferRear();
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = this.barcodeStream;
      await video.play();
      this.detectBarcodeLoop(video);
    } catch (e: any) {
      console.error('Native barcode camera error', e);
      this.stopNativeBarcodeCameraOnly();
      this.fallbackToHtml5AfterNativeFail();
    }
  }

  private fallbackToHtml5AfterNativeFail(): void {
    if (!this.showBarcodeScanner) return;
    this.useHtml5Scanner = true;
    this.cdr.detectChanges();
    setTimeout(() => void this.tryHtml5BarcodeScanner(), 0);
  }

  private detectBarcodeLoop(video: HTMLVideoElement): void {
    if (!this.showBarcodeScanner || !this.barcodeDetector || !video.srcObject) return;
    this.barcodeDetector
      .detect(video)
      .then((codes: any[]) => {
        if (codes && codes.length > 0 && codes[0].rawValue) {
          void this.onBarcodeScannedFromCamera(codes[0].rawValue);
          return;
        }
        this.barcodeScanRaf = requestAnimationFrame(() => this.detectBarcodeLoop(video));
      })
      .catch(() => {
        this.barcodeScanRaf = requestAnimationFrame(() => this.detectBarcodeLoop(video));
      });
  }

  private async tryHtml5BarcodeScanner(): Promise<void> {
    if (!this.showBarcodeScanner || this.barcodeScanHandled) return;
    const el = document.getElementById('challan-barcode-reader');
    if (!el) {
      this.barcodeScanError = 'Scanner not ready — close and tap the scan icon again.';
      return;
    }
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      const formats = [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODABAR,
      ];
      await this.stopHtml5ScannerOnly();
      this.html5QrCode = new Html5Qrcode('challan-barcode-reader', {
        verbose: false,
        formatsToSupport: formats,
        useBarCodeDetectorIfSupported: true,
      });
      const config = { fps: 10, qrbox: { width: 280, height: 200 } };
      const onOk = (text: string) => {
        void this.onBarcodeScannedFromCamera(text);
      };
      const onFail = () => {};
      try {
        await this.html5QrCode.start({ facingMode: 'environment' }, config, onOk, onFail);
      } catch {
        try {
          await this.html5QrCode.start({ facingMode: 'user' }, config, onOk, onFail);
        } catch {
          const cams = await Html5Qrcode.getCameras();
          if (!cams?.length) throw new Error('No camera found');
          await this.html5QrCode.start(cams[0].id, config, onOk, onFail);
        }
      }
    } catch (e: any) {
      console.error('Html5Qrcode error', e);
      this.barcodeScanError =
        e?.message ||
        'Camera scan failed. Use a USB scanner in the field above, or ensure HTTPS and camera permission.';
      this.barcodeScannerUnsupported = true;
      await this.stopHtml5ScannerOnly();
    }
  }

  private async onBarcodeScannedFromCamera(code: string): Promise<void> {
    const raw = String(code || '').trim();
    if (!raw || this.barcodeScanHandled) return;
    this.barcodeScanHandled = true;
    this.playScanBeep();
    await this.stopAllBarcodeScanning();
    this.showBarcodeScanner = false;
    this.cdr.detectChanges();
    this.scanInput = raw;
    this.onScanEnter();
    setTimeout(() => this.scanField?.nativeElement?.focus(), 100);
  }

  private playScanBeep(): void {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 2400;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.1);
    } catch {
      /* ignore */
    }
  }

  private stopNativeBarcodeCameraOnly(): void {
    if (this.barcodeScanRaf != null) {
      cancelAnimationFrame(this.barcodeScanRaf);
      this.barcodeScanRaf = null;
    }
    this.barcodeDetector = null;
    if (this.barcodeStream) {
      this.barcodeStream.getTracks().forEach((t) => t.stop());
      this.barcodeStream = null;
    }
    const video = this.barcodeVideo?.nativeElement;
    if (video && video.srcObject) {
      video.srcObject = null;
    }
  }

  private async stopHtml5ScannerOnly(): Promise<void> {
    if (!this.html5QrCode) return;
    try {
      await this.html5QrCode.stop();
    } catch {
      /* not scanning */
    }
    try {
      this.html5QrCode.clear();
    } catch {
      /* ignore */
    }
    this.html5QrCode = null;
  }

  private async stopAllBarcodeScanning(): Promise<void> {
    this.stopNativeBarcodeCameraOnly();
    await this.stopHtml5ScannerOnly();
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

