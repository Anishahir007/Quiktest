import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  Firestore,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  doc,
  getDoc,
  deleteDoc,
  updateDoc,
} from '@angular/fire/firestore';
import { InvoiceService, InvoiceData } from '../../../pos-manufacture/services/invoice.service';
import { AuthService } from '../../../../services/auth.service';
import { normalizeStoreUserRole } from '../../../payment-approvals/payment-approvals-role.guard';
import { getGstRate } from '../../../../utils/gst-slab.util';
import { variantStockKey } from '../../../products-manufacture/product-color-variant.util';
import { DynamicTableComponent } from '../../../dynamic-table/dynamic-table.component';

export interface DraftPendingBreakdownRow {
  productName: string;
  sku: string;
  lineLabel: string;
  remaining: number;
  canShipNow: number;
  short: number;
  unitLabel: string;
}

@Component({
  selector: 'app-draft-orders',
  standalone: true,
  imports: [CommonModule, RouterModule, DynamicTableComponent],
  templateUrl: './draft-orders.component.html',
  styleUrls: ['./draft-orders.component.css'],
})
export class DraftOrdersComponent implements OnInit {
  storeId = '';
  drafts: Array<{
    id: string;
    orderNumber: string;
    salesOrderNumber: number | null;
    customerName: string;
    total: number;
    paidAmount: number;
    balance: number;
    paymentStatus: string;
    createdAt: any;
    itemCount: number;
    /** Total qty still short on stock (sets or pcs — see unit per line in breakdown). */
    pendingQtyShort: number;
    stockPendingLines: number;
    stockReadyLines: number;
    /** Σ remaining qty (sets/pcs per line) for open lines — “kul”. */
    remainTotalQty: number;
    /** Σ stock cap for set lines (dispatchable sets now). */
    dispatchNowSets: number;
    /** Σ stock cap for piece lines (dispatchable pcs now). */
    dispatchNowPcs: number;
    pendingBreakdown: DraftPendingBreakdownRow[];
    /** True when some line still has qty to ship but on-hand stock is below that (partial / no dispatch). */
    pendingStock: boolean;
    /** True when stock is currently short at order location. */
    pendingStockLive: boolean;
    /** True when order had pending stock earlier but stock is now available. */
    pendingStockRecovered: boolean;
  }> = [];
  loading = true;
  deletingId: string | null = null;
  downloadingId: string | null = null;
  currentUserRoleResolved = '';
  kpiFilter: 'all' | 'pendingStock' = 'all';
  allDraftTableRows: any[] = [];
  draftTableRows: any[] = [];

  pendingBreakdownVisible = false;
  pendingBreakdownTitle = '';
  pendingBreakdownRows: DraftPendingBreakdownRow[] = [];

  readonly draftTableColumns: Array<{ field: string; label: string; sortable?: boolean }> = [
    { field: 'soNumber', label: 'SO #', sortable: true },
    { field: 'orderNumber', label: 'Order #', sortable: true },
    { field: 'customerName', label: 'Customer', sortable: true },
    { field: 'itemCount', label: 'Items', sortable: true },
    { field: 'pendingBakiCell', label: 'Pending', sortable: true },
    { field: 'readyDispatchCell', label: 'Dispatch now', sortable: true },
    { field: 'stockStatus', label: 'Stock', sortable: true },
    { field: 'totalDisplay', label: 'Total', sortable: false },
    { field: 'paidDisplay', label: 'Paid', sortable: false },
    { field: 'balanceDisplay', label: 'Balance', sortable: false },
    { field: 'dateDisplay', label: 'Date', sortable: false },
  ];

  readonly defaultDraftTableColumns: string[] = [
    'soNumber',
    'orderNumber',
    'customerName',
    'itemCount',
    'pendingBakiCell',
    'readyDispatchCell',
    'stockStatus',
    'totalDisplay',
    'paidDisplay',
    'balanceDisplay',
    'dateDisplay',
  ];

  readonly draftTableFilters: Array<{ field: string; label: string; type: 'dateRange' }> = [
    { field: 'createdAt', label: 'Created date', type: 'dateRange' },
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private invoiceService: InvoiceService,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot?.paramMap?.get('slug');
    if (!slug) {
      this.loading = false;
      return;
    }
    this.storeId = slug;
    await this.loadCurrentUserRoleContext();
    this.loadDrafts();
  }

  /** All store users can resume/delete draft orders from this page. */
  get canManageDraftOrders(): boolean {
    return true;
  }

  get pendingStockDraftCount(): number {
    return this.drafts.filter((d) => d.pendingStock).length;
  }

  /** Sum of qty still blocked by stock across all drafts (mixed sets/pcs — see popup per order). */
  get kpiPendingQtyShortTotal(): number {
    return this.drafts.reduce((s, d) => s + (Number(d.pendingQtyShort) || 0), 0);
  }

  get kpiTotalItemLines(): number {
    return this.drafts.reduce((s, d) => s + (Number(d.itemCount) || 0), 0);
  }

  get kpiSumOrderTotal(): number {
    return this.drafts.reduce((s, d) => s + (Number(d.total) || 0), 0);
  }

  get kpiSumPaid(): number {
    return this.drafts.reduce((s, d) => s + (Number(d.paidAmount) || 0), 0);
  }

  get kpiSumBalance(): number {
    return this.drafts.reduce((s, d) => s + (Number(d.balance) || 0), 0);
  }

  setKpiFilter(filter: 'all' | 'pendingStock'): void {
    this.kpiFilter = filter;
    this.applyKpiFilter();
  }

  /** Stable rows for `app-dynamic-table` so pagination does not reset on each CD cycle. */
  private rebuildDraftTableRows(): void {
    this.allDraftTableRows = this.drafts.map((d) => {
      const qShort = Number(d.pendingQtyShort) || 0;
      const dSets = Number(d.dispatchNowSets) || 0;
      const dPcs = Number(d.dispatchNowPcs) || 0;
      return {
        ...d,
        soNumber: d.salesOrderNumber != null ? String(d.salesOrderNumber) : '—',
        pendingBakiQty: qShort,
        pendingBakiLabel: qShort > 0 ? this.formatDraftQty(qShort) : '—',
        pendingHint:
          qShort > 0
            ? `Short: ${this.formatDraftQty(qShort)} · Total left to ship: ${this.formatDraftQty(Number(d.remainTotalQty) || 0)} (click for line detail)`
            : '',
        dispatchNowSort: dSets + dPcs,
        readyDispatchCell: this.formatReadyDispatchTotals(dSets, dPcs),
        stockStatus: d.pendingStockLive ? 'Pending stock' : d.pendingStockRecovered ? 'Stock available' : 'OK',
        totalDisplay: this.formatDraftMoney(d.total),
        paidDisplay: this.formatDraftMoney(d.paidAmount),
        balanceDisplay: this.formatDraftMoney(d.balance),
        dateDisplay: this.formatDate(d.createdAt),
        rowHighlightClass: d.pendingStockLive ? 'table-warning' : d.pendingStockRecovered ? 'table-success' : '',
      };
    });
    this.applyKpiFilter();
  }

  /** Integer sets/pcs counts in table labels. */
  private formatDraftQty(n: number): string {
    const v = Math.max(0, Math.round(Number(n) || 0));
    return String(v);
  }

  /** Total dispatchable qty at branch now: all set lines + all piece lines (stock cap sum). */
  private formatReadyDispatchTotals(sets: number, pcs: number): string {
    const s = Math.max(0, Math.round(Number(sets) || 0));
    const p = Math.max(0, Math.round(Number(pcs) || 0));
    if (s <= 0 && p <= 0) return '—';
    const parts: string[] = [];
    if (s > 0) parts.push(`${s} sets`);
    if (p > 0) parts.push(`${p} pcs`);
    return parts.join(' · ');
  }

  openPendingBreakdown(row: any): void {
    const id = String(row?.id || '').trim();
    const draft = this.drafts.find((x) => x.id === id);
    const rows = draft?.pendingBreakdown?.length ? draft.pendingBreakdown : [];
    if (!rows.length) return;
    const so = row?.salesOrderNumber != null ? `#${row.salesOrderNumber}` : row?.orderNumber || id;
    this.pendingBreakdownTitle = `Pending stock — SO ${so}`;
    this.pendingBreakdownRows = rows;
    this.pendingBreakdownVisible = true;
  }

  closePendingBreakdown(): void {
    this.pendingBreakdownVisible = false;
    this.pendingBreakdownRows = [];
    this.pendingBreakdownTitle = '';
  }

  private applyKpiFilter(): void {
    if (this.kpiFilter === 'pendingStock') {
      this.draftTableRows = this.allDraftTableRows.filter((r) => !!r.pendingStock);
      return;
    }
    this.draftTableRows = [...this.allDraftTableRows];
  }

  /** Row / built-in “Edit” in Actions menu → draft detail (same as Orders list pattern). */
  get draftTableRowRouteBase(): string {
    return `stores/${this.storeId}/orders/view-draft`;
  }

  get draftCustomActions(): Array<{
    label: string;
    icon?: string;
    click?: (row: any) => void;
    class?: string;
    visible?: (row: any) => boolean;
  }> {
    return [
      {
        label: 'Edit in POS',
        icon: 'bi bi-pencil me-1',
        click: (row: any) => this.editInPos(row.id),
        visible: () => this.canManageDraftOrders,
      },
      {
        label: 'Download PO',
        icon: 'bi bi-download me-1',
        click: (row: any) => this.downloadDraftInvoice(row.id),
      },
      {
        label: 'Delete',
        icon: 'bi bi-trash me-1',
        class: 'text-danger',
        click: (row: any) => this.deleteDraft(row.id),
        visible: () => this.canDeleteDraft,
      },
    ];
  }

  private formatDraftMoney(n: number | null | undefined): string {
    const v = Number(n) || 0;
    return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** Delete draft remains accounts roles only. */
  get canDeleteDraft(): boolean {
    const r = this.currentUserRoleResolved;
    return (
      r === 'admin' ||
      r === 'store admin' ||
      r === 'account manager' ||
      r === 'accounts manager' ||
      r === 'account executive' ||
      r === 'accounts executive' ||
      r === 'accounts'
    );
  }

  private async loadCurrentUserRoleContext(): Promise<void> {
    this.currentUserRoleResolved = '';
    try {
      const uid = await this.authService.getCurrentUserId();
      let resolved = await this.authService.getCurrentUserRole();
      if (uid && this.storeId) {
        const storeUserRef = doc(this.firestore, `stores/${this.storeId}/users/${uid}`);
        const storeUserSnap = await getDoc(storeUserRef);
        if (storeUserSnap.exists()) {
          const d: any = storeUserSnap.data();
          resolved = String(d?.roleProfileName || d?.role || resolved || '');
        }
      }
      this.currentUserRoleResolved = normalizeStoreUserRole(resolved);
    } catch {
      this.currentUserRoleResolved = '';
    }
  }

  async loadDrafts(): Promise<void> {
    if (!this.storeId) return;
    this.loading = true;
    try {
      const ref = collection(this.firestore, `stores/${this.storeId}/draftOrders`);
      const q = query(ref, orderBy('createdAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      const productById: Record<string, any> = {};
      const allPid = new Set<string>();
      for (const d of snap.docs) {
        const data = d.data() as any;
        const items = Array.isArray(data.items) ? data.items : [];
        for (const it of items) {
          const pid = String(it?.productId || it?.id || '').trim();
          if (pid) allPid.add(pid);
        }
      }
      await Promise.all(
        [...allPid].map(async (pid) => {
          try {
            const ps = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${pid}`));
            if (ps.exists()) productById[pid] = ps.data();
          } catch {
            /* skip */
          }
        })
      );
      const stickyUpdates: Array<Promise<void>> = [];
      this.drafts = await Promise.all(
        snap.docs.map(async (d) => {
          const data = d.data() as any;
          const first = (data.firstName || '').trim();
          const last = (data.lastName || '').trim();
          const customerName = [first, last].filter(Boolean).join(' ') || (data.phone || '—') || 'Guest';
          const items = Array.isArray(data.items) ? data.items : [];
          const total = Number(data.total) || 0;
          const paidFromEntries = Array.isArray(data.payments)
            ? data.payments.reduce((s: number, p: any) => s + Number(p?.amount || 0), 0)
            : 0;
          const paid = Number(data.paidAmount);
          const paidAmount = Math.max(Number.isFinite(paid) ? paid : 0, Number(paidFromEntries || 0));
          const bal = Number(data.balance);
          const balance = Number.isFinite(bal) ? bal : Math.max(0, total - paidAmount);
          const so = Number(data.salesOrderNumber);
          const analysis = await this.analyzeDraftStock(d.id, data, productById);
          const pendingStockLive = analysis.pendingStockLive;
          const pendingStockStickySaved = !!data.pendingStockSticky;
          const pendingStockLegacy = !!data.pendingStock;
          const pendingStock = pendingStockLive || pendingStockStickySaved || pendingStockLegacy;
          const pendingStockRecovered = pendingStock && !pendingStockLive;
          if (pendingStockLive && !pendingStockStickySaved) {
            stickyUpdates.push(
              updateDoc(doc(this.firestore, `stores/${this.storeId}/draftOrders/${d.id}`), {
                pendingStockSticky: true,
              }).catch(() => void 0)
            );
          }
          return {
            id: d.id,
            orderNumber: data.orderNumber || d.id.slice(0, 8),
            salesOrderNumber: Number.isFinite(so) && so > 0 ? so : null,
            customerName,
            total,
            paidAmount,
            balance,
            paymentStatus: String(data.paymentStatus || 'draft'),
            createdAt: data.createdAt,
            itemCount: items.length,
            pendingQtyShort: analysis.pendingQtyShort,
            stockPendingLines: analysis.pendingLines,
            stockReadyLines: analysis.readyLines,
            remainTotalQty: analysis.remainTotalQty,
            dispatchNowSets: analysis.dispatchNowSets,
            dispatchNowPcs: analysis.dispatchNowPcs,
            pendingBreakdown: analysis.breakdown,
            pendingStock,
            pendingStockLive,
            pendingStockRecovered,
          };
        })
      );
      if (stickyUpdates.length > 0) {
        await Promise.all(stickyUpdates);
      }
      this.rebuildDraftTableRows();
    } catch (e) {
      console.error(e);
      this.drafts = [];
      this.rebuildDraftTableRows();
    } finally {
      this.loading = false;
    }
  }

  /** Challan history aggregate — same key rules as create-draft-challan. */
  private async loadDraftDispatchedMap(draftId: string): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    try {
      const cref = collection(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}/challans`);
      const csnap = await getDocs(cref);
      for (const docc of csnap.docs) {
        const cdata: any = docc.data();
        const lines = Array.isArray(cdata?.lines) ? cdata.lines : [];
        for (const l of lines) {
          const productId = String(l?.productId || '');
          const sku = String(l?.sku || '');
          const color = String(l?.color || '');
          const size = String(l?.size || '');
          const qty = Math.max(0, Number(l?.dispatchQty || 0));
          const key = this.draftLineKey(productId, sku, color, size);
          map.set(key, Math.max(0, Number(map.get(key) || 0)) + qty);
        }
      }
    } catch (e) {
      console.error('loadDraftDispatchedMap', e);
    }
    return map;
  }

  private draftLineNorm(v: string): string {
    return String(v || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[|]/g, '-');
  }

  private draftLineKey(productId: string, sku: string, color: string, size: string): string {
    return `${this.draftLineNorm(productId)}|${this.draftLineNorm(sku)}|${this.draftLineNorm(color)}|${this.draftLineNorm(size)}`;
  }

  private getDraftDispatchedQty(
    map: Map<string, number>,
    productId: string,
    sku: string,
    color: string,
    size: string
  ): number {
    const strict = Math.max(0, Number(map.get(this.draftLineKey(productId, sku, color, size)) || 0));
    if (strict > 0) return strict;
    const colorNorm = String(color || '').trim();
    const sizeNorm = String(size || '').trim();
    if (!colorNorm) {
      const bySkuSize = Math.max(0, Number(map.get(this.draftLineKey(productId, sku, '', size)) || 0));
      if (bySkuSize > 0) return bySkuSize;
    }
    if (!colorNorm && !sizeNorm) {
      const bySkuOnly = Math.max(0, Number(map.get(this.draftLineKey(productId, sku, '', '')) || 0));
      if (bySkuOnly > 0) return bySkuOnly;
    }
    return 0;
  }

  private draftNormSizeLabel(v: string): string {
    return String(v || '').trim().toUpperCase();
  }

  private draftNormToken(v: string): string {
    return String(v || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '');
  }

  private draftItemSize(it: any): string {
    const selected = String(it?.selectedSize || '').trim();
    if (selected) return selected;
    const sizes = Array.isArray(it?.selectedSizes)
      ? it.selectedSizes.map((s: any) => String(s || '').trim()).filter(Boolean)
      : [];
    return sizes.length ? sizes.join(', ') : '';
  }

  private resolveVariantIdDraft(it: any): string {
    const so = String(it?.selectedOptionId || '').trim();
    let m = so.match(/^cvset:([^:]+):/);
    if (m?.[1]) return m[1].trim();
    m = so.match(/^cv:([^:]+):/);
    if (m?.[1]) return m[1].trim();
    const direct = String(it?.variantId || '').trim();
    if (direct && !direct.includes(':')) return direct;
    return '';
  }

  private extractSetCfgDraft(it: any): { selectedSizes: string[]; setSizeQtyPerSet: Record<string, number> } {
    const map: Record<string, number> = {};
    const add = (size: any, qty: any) => {
      const k = this.draftNormSizeLabel(String(size || ''));
      const q = Math.max(0, Number(qty ?? 0));
      if (!k || q <= 0) return;
      map[k] = q;
    };
    for (const s of Array.isArray(it?.selectedSizes) ? it.selectedSizes : []) add(s, 1);
    for (const s of Array.isArray(it?.selectedSetSizes) ? it.selectedSetSizes : []) add(s, 1);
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

  private findVariantDraft(product: any, variantId: string, color: string): any | null {
    if (!product?.useColorVariants || !Array.isArray(product.colorVariants)) return null;
    const vid = String(variantId || '').trim();
    if (vid) {
      const v = product.colorVariants.find((x: any) => String(x?.id || '') === vid);
      if (v) return v;
    }
    const cn = this.draftNormToken(color);
    if (cn) {
      const v = product.colorVariants.find(
        (x: any) => this.draftNormToken(String(x?.color || x?.colorName || x?.name || '')) === cn
      );
      if (v) return v;
    }
    return product.colorVariants[0] || null;
  }

  private readInvPrimaryVariant(variant: any, sizeNorm: string): number {
    const rows = Array.isArray(variant?.sizes) ? variant.sizes : [];
    const row = rows.find((s: any) => this.draftNormSizeLabel(String(s?.label || '')) === sizeNorm);
    return Math.max(0, Number(row?.inventory || 0));
  }

  private readInvPrimaryPlain(product: any, sizeNorm: string): number {
    const rows = Array.isArray(product?.sizes) ? product.sizes : [];
    const row = rows.find((s: any) => this.draftNormSizeLabel(String(s?.label || '')) === sizeNorm);
    return Math.max(0, Number(row?.inventory || 0));
  }

  private readInvBranch(product: any, locId: string, variantId: string, sizeNorm: string): number {
    const branch =
      product?.locationStock && typeof product.locationStock === 'object'
        ? product.locationStock[locId] || {}
        : {};
    const key = variantId ? variantStockKey(variantId, sizeNorm) : sizeNorm;
    return Math.max(0, Number(branch[key] || 0));
  }

  private draftInvForSize(
    product: any,
    locId: string,
    variantId: string,
    color: string,
    sizeNorm: string
  ): number {
    const isMain = locId === 'primary';
    if (product?.useColorVariants && Array.isArray(product.colorVariants)) {
      const v = this.findVariantDraft(product, variantId, color);
      const vid = v ? String(v.id || '') : '';
      if (isMain) {
        if (!v) return 0;
        return this.readInvPrimaryVariant(v, sizeNorm);
      }
      return this.readInvBranch(product, locId, vid, sizeNorm);
    }
    if (isMain) return this.readInvPrimaryPlain(product, sizeNorm);
    return this.readInvBranch(product, locId, '', sizeNorm);
  }

  private defaultSizeKeyDraft(it: any, selectedSizes: string[], sizeLabel: string): string {
    if (selectedSizes.length === 1) return this.draftNormSizeLabel(selectedSizes[0]);
    const label = this.draftNormToken(String(sizeLabel || '').replace(/·/g, ' '));
    const candidates = [...selectedSizes].sort((a, b) => b.length - a.length);
    for (const c of candidates) {
      if (label.includes(this.draftNormToken(c))) return this.draftNormSizeLabel(c);
    }
    return selectedSizes[0] ? this.draftNormSizeLabel(selectedSizes[0]) : '';
  }

  private stockCapForDraftItem(it: any, product: any | undefined, orderRemaining: number, locId: string): number {
    if (orderRemaining <= 0) return 0;
    if (!product) return 0;
    const isSet = !!it?.isSet;
    const { selectedSizes, setSizeQtyPerSet } = this.extractSetCfgDraft(it);
    const color = this.resolveDraftLineColor(it, product);
    const variantId = this.resolveVariantIdDraft(it);
    if (isSet && selectedSizes.length > 0) {
      let maxSets = Number.POSITIVE_INFINITY;
      for (const s of selectedSizes) {
        const nk = this.draftNormSizeLabel(s);
        const need = Math.max(1, Number(setSizeQtyPerSet?.[nk] || 1));
        const inv = this.draftInvForSize(product, locId, variantId, color, nk);
        const can = Math.floor(inv / need);
        maxSets = Math.min(maxSets, can);
      }
      if (!Number.isFinite(maxSets)) maxSets = 0;
      return Math.min(orderRemaining, Math.max(0, maxSets));
    }
    const sizeKey = this.defaultSizeKeyDraft(
      it,
      selectedSizes,
      this.draftItemSize(it)
    );
    if (!sizeKey) return 0;
    const inv = this.draftInvForSize(product, locId, variantId, color, sizeKey);
    return Math.min(orderRemaining, inv);
  }

  /**
   * Stock snapshot per draft: boolean flag, qty still short (sum), line counts, and per-product breakdown.
   * Units: sets for set lines, pieces for singles (see unitLabel).
   */
  private async analyzeDraftStock(
    draftId: string,
    data: any,
    productById: Record<string, any>
  ): Promise<{
    pendingStockLive: boolean;
    pendingLines: number;
    readyLines: number;
    pendingQtyShort: number;
    remainTotalQty: number;
    dispatchNowSets: number;
    dispatchNowPcs: number;
    breakdown: DraftPendingBreakdownRow[];
  }> {
    const dispatched = await this.loadDraftDispatchedMap(draftId);
    const locId = String(data?.location?.id || 'primary').trim() || 'primary';
    const items = Array.isArray(data?.items) ? data.items : [];
    let pendingStockLive = false;
    let pendingLines = 0;
    let readyLines = 0;
    let pendingQtyShort = 0;
    let remainTotalQty = 0;
    let dispatchNowSets = 0;
    let dispatchNowPcs = 0;
    const breakdown: DraftPendingBreakdownRow[] = [];

    for (const it of items) {
      const productId = String(it?.productId || it?.id || '').trim();
      const sku = String(it?.sku || '').trim();
      const color = this.resolveDraftLineColor(it, productById[productId]);
      const size = this.draftItemSize(it);
      const ordered = Math.max(0, Number(it?.quantity || 0));
      const already = this.getDraftDispatchedQty(dispatched, productId, sku, color, size);
      const remaining = Math.max(0, ordered - already);
      if (remaining <= 0) continue;

      const product = productById[productId];
      const cap = this.stockCapForDraftItem(it, product, remaining, locId);
      remainTotalQty += remaining;
      const lineLabel =
        size ||
        String(it?.selectedSize || '').trim() ||
        (Array.isArray(it?.selectedSizes) ? it.selectedSizes.filter(Boolean).join(', ') : '') ||
        '—';
      const setCfg = this.extractSetCfgDraft(it);
      const isSetLine = !!it?.isSet || setCfg.selectedSizes.length > 1;
      const unitLabel = isSetLine ? 'sets' : 'pcs';

      if (isSetLine) {
        dispatchNowSets += cap;
      } else {
        dispatchNowPcs += cap;
      }

      if (remaining > cap) {
        pendingStockLive = true;
        pendingLines++;
        const short = Math.max(0, remaining - cap);
        pendingQtyShort += short;
        breakdown.push({
          productName: String(it?.name || 'Product').trim() || '—',
          sku,
          lineLabel,
          remaining,
          canShipNow: cap,
          short,
          unitLabel,
        });
      } else {
        readyLines++;
      }
    }

    return {
      pendingStockLive,
      pendingLines,
      readyLines,
      pendingQtyShort,
      remainTotalQty,
      dispatchNowSets,
      dispatchNowPcs,
      breakdown,
    };
  }

  formatDate(createdAt: any): string {
    if (!createdAt) return '—';
    try {
      const date = createdAt?.toDate?.() ?? new Date(createdAt);
      return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '—';
    }
  }

  editInPos(draftId: string): void {
    if (!this.canManageDraftOrders) return;
    this.router.navigate(['/stores', this.storeId, 'pos'], { queryParams: { draftId, mode: 'edit' } });
  }

  openDraftView(draftId: string): void {
    if (!this.storeId || !draftId) return;
    this.router.navigate(['/stores', this.storeId, 'orders', 'view-draft', draftId]);
  }

  /**
   * GST vs non-GST invoice settings (`settings/invoices`) — same as POS / view-order.
   */
  private resolveDraftInvoiceFormat(raw: unknown): 'format1' | 'format3' {
    const s = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (s === 'format3' || s === 'non-gst' || s === 'nongst') return 'format3';
    return 'format1';
  }

  /** Leading segment of POS `selectedSize` / option label: `"black · Set S–L"` → `black`. */
  private colorFromDraftSelectedLabel(item: any): string {
    const label = String(item?.selectedSize || '').trim();
    if (!label) return '';
    const parts = label.split(/\s*·\s*/);
    const head = parts.length >= 2 ? parts[0].trim() : '';
    if (head && !/^set\b/i.test(head)) return head;
    return '';
  }

  /** Same rules as `pos-manufacture` `resolvePosInvoiceItemColor` (incl. `cvset:` set lines). */
  private resolveDraftLineColor(item: any, meta: any): string {
    const direct = String(item?.color || item?.colorName || '').trim();
    if (direct) return direct;

    const fromLabel = this.colorFromDraftSelectedLabel(item);
    if (fromLabel) return fromLabel;

    let vid = String(item?.variantId || '').trim();
    if (!vid && item?.selectedOptionId) {
      const so = String(item.selectedOptionId);
      let m = so.match(/^cvset:([^:]+):/);
      if (m) vid = m[1];
      if (!vid) {
        m = so.match(/^cv:([^:]+):/);
        if (m) vid = m[1];
      }
    }
    if (vid && meta?.useColorVariants && Array.isArray(meta.colorVariants)) {
      const v = meta.colorVariants.find((x: any) => String(x?.id) === vid);
      if (v) {
        return String(v.colorName || v.name || v.label || v.color || '').trim();
      }
    }
    if (meta && !meta.useColorVariants && String(meta.color || '').trim()) {
      return String(meta.color).trim();
    }
    return '';
  }

  /** Align draft lines with `mapOrderItemsToInvoicePayload` / POS invoice (color, set grid, GST rate). */
  private mapDraftItemsToInvoicePayload(
    rawItems: any[],
    productMap: Record<string, any>,
    format: 'format1' | 'format3'
  ): InvoiceData['items'] {
    return rawItems.map((item) => {
      const setSizes: string[] = Array.isArray(item.selectedSizes)
        ? item.selectedSizes.map((s: any) => String(s).trim()).filter(Boolean)
        : [];
      const isSetItem = !!item.isSet || setSizes.length > 1;
      let pieceCount = Number(item.pieceCount) || 1;
      if (pieceCount <= 1 && setSizes.length > 1) pieceCount = setSizes.length;
      const pid = String(item.productId || item.id || '').trim();
      const meta = productMap[pid];
      const basePrice = Number(meta?.price ?? item.unitPrice ?? 0) || 0;
      const taxRate = format === 'format1' ? getGstRate(basePrice, pieceCount) * 100 : 0;
      const color = this.resolveDraftLineColor(item, meta);
      const metaSku = String(meta?.sku || '').trim();
      const lineSizes = setSizes.length ? setSizes : undefined;
      return {
        name: item.name || 'Item',
        sku: String(item.sku || item.skuBase || item.article || '').trim() || metaSku || '',
        color,
        size: item.selectedSize || (setSizes.length ? setSizes.join(', ') : ''),
        sizes: lineSizes,
        selectedSetSizes: lineSizes,
        isSet: isSetItem,
        pieceCount,
        sizeQuantities: Array.isArray(item.sizeQuantities) ? item.sizeQuantities : undefined,
        hsn: item.hsn || '621142',
        quantity: Number(item.quantity) || 0,
        unitPrice: Number(item.unitPrice) || 0,
        total: Number(item.total) || 0,
        taxRate,
      };
    });
  }

  private buildDraftInvoiceCustomer(data: any, customerName: string): InvoiceData['customer'] {
    const shipName = customerName || 'Guest';
    const receiverGst = String(data.gstin || '').trim();
    const shipTo = {
      name: shipName,
      phone: String(data.phone || ''),
      email: String(data.email || ''),
      address: String(data.address || ''),
      city: String(data.city || ''),
      state: String(data.state || ''),
      pin: String(data.pin || ''),
      gstin: receiverGst,
    };
    const ba = data.billingAddress;
    const useBilling =
      ba &&
      typeof ba === 'object' &&
      (String(ba.firstName || '').trim() ||
        String(ba.lastName || '').trim() ||
        String(ba.address || '').trim() ||
        String(ba.gstin || '').trim());
    const billFirst = useBilling
      ? String(ba.firstName || data.firstName || '').trim()
      : String(data.firstName || '').trim();
    const billLast = useBilling
      ? String(ba.lastName || data.lastName || '').trim()
      : String(data.lastName || '').trim();
    const billName = (`${billFirst} ${billLast}`.trim() || shipName).toString().trim();
    const billTo = {
      name: billName,
      phone: String(useBilling ? ba.phone || data.phone || '' : data.phone || ''),
      email: String(useBilling ? ba.email || data.email || '' : data.email || ''),
      address: String(useBilling ? ba.address || data.address || '' : data.address || ''),
      city: String(useBilling ? ba.city || data.city || '' : data.city || ''),
      state: String(useBilling ? ba.state || data.state || '' : data.state || ''),
      pin: String(useBilling ? ba.pin || data.pin || '' : data.pin || ''),
      gstin: String(useBilling ? (ba.gstin || '').trim() || receiverGst : receiverGst),
    };
    const c: InvoiceData['customer'] = {
      name: shipTo.name,
      phone: shipTo.phone,
      email: shipTo.email,
      address: shipTo.address,
      city: shipTo.city,
      state: shipTo.state,
      pin: shipTo.pin,
      gstin: billTo.gstin,
      billTo,
      shipTo,
    };
    const agentName = String(data.agentName || '').trim();
    if (agentName) (c as any).agentName = agentName;
    return c;
  }

  async deleteDraft(draftId: string): Promise<void> {
    if (!this.canDeleteDraft) return;
    if (!this.storeId) return;
    this.deletingId = draftId;
    try {
      await deleteDoc(doc(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}`));
      this.drafts = this.drafts.filter((d) => d.id !== draftId);
      this.rebuildDraftTableRows();
    } catch (e) {
      console.error(e);
    } finally {
      this.deletingId = null;
    }
  }

  async downloadDraftInvoice(draftId: string): Promise<void> {
    if (!this.storeId) return;
    if (this.downloadingId === draftId) return;
    this.downloadingId = draftId;
    try {
      const draftRef = doc(this.firestore, `stores/${this.storeId}/draftOrders/${draftId}`);
      const draftSnap = await getDoc(draftRef);
      if (!draftSnap.exists()) {
        return;
      }
      const data = draftSnap.data() as any;
      const items = Array.isArray(data.items) ? data.items : [];
      const customerName = `${(data.firstName || '').trim()} ${(data.lastName || '').trim()}`.trim() || 'Guest';
      const tax = data.tax && typeof data.tax === 'object' ? data.tax : { cgst: 0, sgst: 0, igst: 0, total: data.tax ?? 0 };
      const orderNumber = data.orderNumber || draftId.slice(0, 8);
      const createdAt = data.createdAt?.toDate?.() ?? new Date(data.createdAt || Date.now());

      let storeProfile: any = null;
      let storeCustomisation: any = null;
      let storeDoc: any = null;
      try {
        const profileSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/profile`));
        if (profileSnap.exists()) storeProfile = profileSnap.data();
        const customSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/customisation`));
        if (customSnap.exists()) storeCustomisation = customSnap.data();
        const storeSnap = await getDoc(doc(this.firestore, `stores/${this.storeId}`));
        if (storeSnap.exists()) storeDoc = storeSnap.data();
      } catch (_) {}

      const productIds: string[] = [
        ...new Set<string>(
          items
            .map((i: any) => String(i?.productId || i?.id || '').trim())
            .filter((id: string): id is string => id.length > 0)
        ),
      ];
      const productMap: Record<string, any> = {};
      await Promise.all(
        productIds.map(async (pid: string) => {
          try {
            const ps = await getDoc(doc(this.firestore, `stores/${this.storeId}/products/${pid}`));
            if (ps.exists()) productMap[pid] = ps.data();
          } catch {
            /* skip */
          }
        })
      );

      const format = this.resolveDraftInvoiceFormat(data.invoiceFormat);
      const location = data.location || null;
      const invoiceItems = this.mapDraftItemsToInvoicePayload(items, productMap, format);

      const paid = Number(data.paidAmount) || 0;
      const bal = Number(data.balance);
      const totalNum = Number(data.total) || 0;
      const balanceNum = Number.isFinite(bal) ? bal : Math.max(0, totalNum - paid);
      const ps = String(data.paymentStatus || 'draft');
      const paymentLabel =
        ps === 'draft'
          ? 'Draft (unpaid)'
          : `Paid ₹${paid.toFixed(2)} · Balance ₹${balanceNum.toFixed(2)}`;

      const soNum = Number(data.salesOrderNumber);
      const invoiceData: InvoiceData = {
        orderId: draftId,
        orderNumber,
        ...(Number.isFinite(soNum) && soNum > 0 ? { salesOrderNumber: soNum } : {}),
        invoiceTitle: 'SALES ORDER',
        date: createdAt,
        customer: this.buildDraftInvoiceCustomer(data, customerName),
        items: invoiceItems,
        subtotal: Number(data.subtotal) || 0,
        shipping: Number(data.shipping) || 0,
        tax: Number(tax.total) || 0,
        discount: Number(data.discount) || 0,
        cgst: Number(tax.cgst) || 0,
        sgst: Number(tax.sgst) || 0,
        igst: Number(tax.igst) || 0,
        total: totalNum,
        paymentMethod: paymentLabel,
        storeName: location?.name || storeProfile?.brandName || storeCustomisation?.storeName || storeDoc?.name || 'Store',
        storeAddress: location?.address || storeProfile?.address || storeDoc?.address || '',
        storePhone: location?.phone || storeProfile?.contactNo || storeDoc?.contactNo || storeDoc?.phone || '',
        storeEmail: location?.email || storeProfile?.email || storeDoc?.email || '',
        storeLogo: storeCustomisation?.logo || '',
        storeGstin: location?.gstin || storeProfile?.gstNo || '',
        storeState: location?.state || storeProfile?.state || '',
        storeStateCode: storeProfile?.stateCode || '',
        bankName: storeProfile?.bankName || '',
        bankAccount: storeProfile?.bankAccount || '',
        bankIfsc: storeProfile?.bankIfsc || '',
        bankBranch: storeProfile?.bankBranch || '',
        pricingMode: (data.pricingMode || 'inclusive') as 'inclusive' | 'exclusive',
      };

      await this.invoiceService.downloadInvoice(invoiceData, format, this.storeId, 'manufacturer');
    } catch (e) {
      console.error(e);
    } finally {
      this.downloadingId = null;
    }
  }
}
