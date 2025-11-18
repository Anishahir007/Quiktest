import { Component, OnDestroy, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import {
  Firestore,
  doc,
  getDoc,
  setDoc,
  collection,
  collectionData
} from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { ToastService } from '../../../services/toast.service';

type StateCode = string;

@Component({
  selector: 'app-taxation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './taxation.component.html', // keep your existing HTML from previous step
  styleUrl: './taxation.component.css',
  encapsulation: ViewEncapsulation.None
})
export class TaxationComponent implements OnDestroy {
  storeId = '';
  loading = false;

  /** Categories fetched from `stores/{storeId}/category` */
  categories: string[] = [];
  private categoriesSub?: Subscription;

  /** ========= UI shape (arrays) kept for the template ========= */
  taxSettingsUI = {
    includeTaxInTotal: true,
    applyDefaultTax: false,
    defaultCGST: 0,
    defaultSGST: 0,
    defaultIGST: 0,
    storeState: '' as string | null,

    hsnCodes: [] as Array<{ code: string; description?: string; igst?: number }>,
    categoryTax: [] as Array<{ category: string; cgst: number; sgst: number; igst?: number }>,
    regionRules: [] as Array<{ region: string; cgst: number; sgst: number; igst?: number }>
  };

  // inputs
  newHsn = { code: '', description: '' };
  newCategoryTax = { category: '', cgst: 0, sgst: 0 };
  newRegionTax   = { region: '', cgst: 0, sgst: 0 };

  // normalized (maps) kept privately for fast lookups / compute
  private taxNorm = this.defaultSettings();

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) return;
    this.storeId = slug;

    await this.loadSettings();
    this.loadCategories(); // now listens to collection in real-time
    this.exposeGlobal();   // make compute functions & settings available globally
  }

  ngOnDestroy(): void {
    this.categoriesSub?.unsubscribe();
  }

  /** ========== Firestore I/O ========== */
  private path = () => `stores/${this.storeId}/settings/taxation`;

  private defaultSettings() {
    return {
      v: 1,
      includeTaxInTotal: true,
      applyDefaultTax: false,
      defaultCGST: 0,
      defaultSGST: 0,
      defaultIGST: 0,
      storeState: null as StateCode | null,
      hsnCodes: {} as Record<string, { code: string; description?: string; igst?: number }>,
      categoryTax: {} as Record<string, { categoryId: string; cgst: number; sgst: number; igst?: number }>,
      regionRules: {} as Record<StateCode, { state: StateCode; cgst: number; sgst: number; igst?: number }>
    };
  }

  private migrateIfNeeded(raw: any) {
    if (raw?.v === 1 && raw.hsnCodes && !Array.isArray(raw.hsnCodes)) {
      if (raw.defaultIGST == null) raw.defaultIGST = Number(raw.defaultCGST||0) + Number(raw.defaultSGST||0);
      return raw;
    }
    const s = this.defaultSettings();
    s.includeTaxInTotal = !!raw.includeTaxInTotal;
    s.applyDefaultTax   = !!raw.applyDefaultTax;
    s.defaultCGST = this.num(raw.defaultCGST);
    s.defaultSGST = this.num(raw.defaultSGST);
    s.defaultIGST = raw.defaultIGST != null ? this.num(raw.defaultIGST) : s.defaultCGST + s.defaultSGST;
    s.storeState  = (raw.storeState || raw.store_state || null) as StateCode | null;

    (raw.hsnCodes || []).forEach((h: any) => {
      if (h?.code) s.hsnCodes[h.code] = { code: String(h.code), description: h.description || '', igst: this.num(h.igst) };
    });
    (raw.categoryTax || []).forEach((c: any) => {
      if (c?.category) {
        const id = String(c.category);
        s.categoryTax[id] = { categoryId: id, cgst: this.num(c.cgst), sgst: this.num(c.sgst), igst: this.num(c.igst) || this.num(c.cgst) + this.num(c.sgst) };
      }
    });
    (raw.regionRules || []).forEach((r: any) => {
      if (r?.region) {
        const st = String(r.region).toUpperCase();
        s.regionRules[st] = { state: st, cgst: this.num(r.cgst), sgst: this.num(r.sgst), igst: this.num(r.igst) || this.num(r.cgst) + this.num(r.sgst) };
      }
    });
    return s;
  }

  private sanitize(s: ReturnType<typeof this.defaultSettings>) {
    const clamp = (n: number) => Math.max(0, Math.min(100, isFinite(n) ? +n : 0));
    const out = this.defaultSettings();
    out.v = 1;
    out.includeTaxInTotal = !!s.includeTaxInTotal;
    out.applyDefaultTax   = !!s.applyDefaultTax;
    out.defaultCGST = clamp(s.defaultCGST);
    out.defaultSGST = clamp(s.defaultSGST);
    out.defaultIGST = clamp(s.defaultIGST ?? (out.defaultCGST + out.defaultSGST));
    out.storeState  = (s.storeState || null) as StateCode | null;

    out.categoryTax = {};
    Object.entries(s.categoryTax || {}).forEach(([k, v]) => {
      const cgst = clamp(this.num((v as any).cgst));
      const sgst = clamp(this.num((v as any).sgst));
      const igst = clamp((v as any).igst != null ? this.num((v as any).igst) : (cgst + sgst));
      out.categoryTax[k] = { categoryId: (v as any).categoryId || k, cgst, sgst, igst };
    });

    out.regionRules = {};
    Object.entries(s.regionRules || {}).forEach(([k, v]) => {
      const cgst = clamp(this.num((v as any).cgst));
      const sgst = clamp(this.num((v as any).sgst));
      const igst = clamp((v as any).igst != null ? this.num((v as any).igst) : (cgst + sgst));
      const state = ((v as any).state || k).toUpperCase();
      out.regionRules[state] = { state, cgst, sgst, igst };
    });

    out.hsnCodes = {};
    Object.entries(s.hsnCodes || {}).forEach(([k, v]: any) => {
      const code = v.code || k;
      out.hsnCodes[code] = { code, description: v.description || '', igst: this.num(v.igst) };
    });

    return out;
  }

  private mapsToArrays() {
    const s = this.taxNorm;
    this.taxSettingsUI.includeTaxInTotal = s.includeTaxInTotal;
    this.taxSettingsUI.applyDefaultTax   = s.applyDefaultTax;
    this.taxSettingsUI.defaultCGST = s.defaultCGST;
    this.taxSettingsUI.defaultSGST = s.defaultSGST;
    this.taxSettingsUI.defaultIGST = s.defaultIGST ?? (s.defaultCGST + s.defaultSGST);
    this.taxSettingsUI.storeState  = s.storeState || '';

    this.taxSettingsUI.hsnCodes = Object.values(s.hsnCodes || {});
    this.taxSettingsUI.categoryTax = Object.values(s.categoryTax || {}).map(v => ({
      category: (v as any).categoryId, cgst: (v as any).cgst, sgst: (v as any).sgst, igst: (v as any).igst
    }));
    this.taxSettingsUI.regionRules = Object.values(s.regionRules || {}).map(v => ({
      region: (v as any).state, cgst: (v as any).cgst, sgst: (v as any).sgst, igst: (v as any).igst
    }));
  }

  private arraysToMaps() {
    const s = this.defaultSettings();
    s.includeTaxInTotal = this.taxSettingsUI.includeTaxInTotal;
    s.applyDefaultTax   = this.taxSettingsUI.applyDefaultTax;
    s.defaultCGST = this.num(this.taxSettingsUI.defaultCGST);
    s.defaultSGST = this.num(this.taxSettingsUI.defaultSGST);
    s.defaultIGST = this.num(this.taxSettingsUI.defaultIGST || (s.defaultCGST + s.defaultSGST));
    s.storeState  = (this.taxSettingsUI.storeState || null) as StateCode | null;

    for (const h of this.taxSettingsUI.hsnCodes) {
      if (!h.code) continue;
      s.hsnCodes[h.code] = { code: String(h.code), description: h.description || '', igst: this.num(h.igst) };
    }
    for (const c of this.taxSettingsUI.categoryTax) {
      if (!c.category) continue;
      s.categoryTax[c.category] = {
        categoryId: c.category,
        cgst: this.num(c.cgst),
        sgst: this.num(c.sgst),
        igst: this.num(c.igst ?? (this.num(c.cgst) + this.num(c.sgst)))
      };
    }
    for (const r of this.taxSettingsUI.regionRules) {
      if (!r.region) continue;
      const st = String(r.region).toUpperCase();
      s.regionRules[st] = {
        state: st,
        cgst: this.num(r.cgst),
        sgst: this.num(r.sgst),
        igst: this.num(r.igst ?? (this.num(r.cgst) + this.num(r.sgst)))
      };
    }
    return this.sanitize(s);
  }

  async loadSettings() {
    const ref = doc(this.firestore, this.path());
    const snap = await getDoc(ref);
    if (snap.exists()) {
      this.taxNorm = this.migrateIfNeeded(snap.data());
    } else {
      this.taxNorm = this.defaultSettings();
    }
    this.mapsToArrays();
  }

  async saveTaxSettings() {
    this.loading = true;
    try {
      this.taxNorm = this.arraysToMaps();
      const ref = doc(this.firestore, this.path());
      await setDoc(ref, this.taxNorm);
      this.toast.show('Tax settings saved', 'success');
      this.exposeGlobal(); // refresh global accessor
    } finally {
      this.loading = false;
    }
  }

  /** ========== Category loader (from stores/{storeId}/category) ========== */
  loadCategories() {
    // live subscription to categories collection
    const colRef = collection(this.firestore, `stores/${this.storeId}/category`);
    this.categoriesSub = collectionData(colRef, { idField: 'id' }).subscribe({
      next: (rows: any[]) => {
        // Expecting docs like { name: string, ... }
        const names = rows
          .map(r => (r?.name ?? '').toString().trim())
          .filter(Boolean);
        // unique + sorted
        this.categories = Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
      },
      error: () => {
        this.toast.show('Failed to load categories', 'error');
        this.categories = [];
      }
    });
  }

  /** ========== List UI helpers ========== */
  addHsnCode() {
    if (!(this.newHsn.code || '').trim()) return;
    this.taxSettingsUI.hsnCodes.push({ ...this.newHsn });
    this.newHsn = { code: '', description: '' };
  }
  removeHsnCode(i: number) { this.taxSettingsUI.hsnCodes.splice(i, 1); }

  addCategoryTax() {
    if (!(this.newCategoryTax.category || '').trim()) return;
    this.taxSettingsUI.categoryTax.push({ ...this.newCategoryTax });
    this.newCategoryTax = { category: '', cgst: 0, sgst: 0 };
  }
  removeCategoryTax(i: number) { this.taxSettingsUI.categoryTax.splice(i, 1); }

  addRegionTax() {
    if (!(this.newRegionTax.region || '').trim()) return;
    this.taxSettingsUI.regionRules.push({ ...this.newRegionTax });
    this.newRegionTax = { region: '', cgst: 0, sgst: 0 };
  }
  removeRegionTax(i: number) { this.taxSettingsUI.regionRules.splice(i, 1); }

  /** ========== Public compute helpers (for checkout) ========== */
  computeInvoice(
    lines: Array<{ productId: string; name: string; quantity: number; unitPrice: number; discount?: number; categoryId?: string | null; taxExempt?: boolean }>,
    params: { shipToState: StateCode | null; rounding?: 'line' | 'invoice' }
  ) {
    const rounding = params.rounding || 'line';
    const lineResults = lines.map(l => this.computeLine(l, params.shipToState, rounding));
    const sum = (f: (r: any) => number) => lineResults.reduce((a, r) => a + f(r), 0);

    let subtotal = sum(r => r.base);
    let cgst = sum(r => r.cgst);
    let sgst = sum(r => r.sgst);
    let igst = sum(r => r.igst);
    let totalTax = sum(r => r.totalTax);
    let grandTotal = sum(r => r.gross);

    if (rounding === 'invoice') {
      subtotal   = this.round2(subtotal);
      cgst       = this.round2(cgst);
      sgst       = this.round2(sgst);
      igst       = this.round2(igst);
      totalTax   = this.round2(totalTax);
      grandTotal = this.round2(grandTotal);
    }

    return {
      lines: lines.map((l, i) => ({ ...lineResults[i], productId: l.productId, name: l.name, quantity: l.quantity })),
      subtotal, cgst, sgst, igst, totalTax, grandTotal
    };
  }

  computeLine(
    line: { quantity: number; unitPrice: number; discount?: number; categoryId?: string | null; taxExempt?: boolean },
    shipToState: StateCode | null,
    rounding: 'line' | 'invoice' = 'line'
  ) {
    const s = this.taxNorm;
    const qty = Math.max(0, this.num(line.quantity));
    const unit = Math.max(0, this.num(line.unitPrice));
    const discount = Math.max(0, this.num(line.discount));
    const amount = Math.max(0, qty * unit - discount);

    if (line.taxExempt || amount <= 0) {
      return { base: amount, cgst: 0, sgst: 0, igst: 0, totalTax: 0, gross: amount };
    }

    const { cgst, sgst, igst, interstate } = this.resolveRates({ shipToState, categoryId: line.categoryId || null });

    const effectivePct = interstate ? igst : (cgst + sgst);
    let base = 0, cgstAmt = 0, sgstAmt = 0, igstAmt = 0, tax = 0, gross = 0;

    if (s.includeTaxInTotal) {
      const divisor = 1 + (effectivePct / 100);
      base = divisor > 0 ? amount / divisor : amount;
      if (interstate) {
        igstAmt = base * (igst / 100);
      } else {
        cgstAmt = base * (cgst / 100);
        sgstAmt = base * (sgst / 100);
      }
      tax = cgstAmt + sgstAmt + igstAmt;
      gross = amount;
    } else {
      base = amount;
      if (interstate) {
        igstAmt = base * (igst / 100);
      } else {
        cgstAmt = base * (cgst / 100);
        sgstAmt = base * (sgst / 100);
      }
      tax = cgstAmt + sgstAmt + igstAmt;
      gross = base + tax;
    }

    if (rounding === 'line') {
      base = this.round2(base);
      cgstAmt = this.round2(cgstAmt);
      sgstAmt = this.round2(sgstAmt);
      igstAmt = this.round2(igstAmt);
      tax = this.round2(tax);
      gross = this.round2(gross);
    }

    return { base, cgst: cgstAmt, sgst: sgstAmt, igst: igstAmt, totalTax: tax, gross };
  }

  private resolveRates(opts: { shipToState: StateCode | null; categoryId?: string | null }) {
    const s = this.taxNorm;
    const storeState = (s.storeState || '') as StateCode | '';
    const ship = (opts.shipToState || '') as StateCode | '';
    const interstate = !!(storeState && ship && storeState !== ship);

    let cgst = 0, sgst = 0, igst = 0;

    if (ship && s.regionRules[ship]) {
      const r = s.regionRules[ship];
      cgst = this.num(r.cgst); sgst = this.num(r.sgst); igst = this.num(r.igst ?? (cgst + sgst));
    } else if (opts.categoryId && s.categoryTax[opts.categoryId]) {
      const c = s.categoryTax[opts.categoryId];
      cgst = this.num(c.cgst); sgst = this.num(c.sgst); igst = this.num(c.igst ?? (cgst + sgst));
    } else if (s.applyDefaultTax) {
      cgst = this.num(s.defaultCGST);
      sgst = this.num(s.defaultSGST);
      igst = this.num(s.defaultIGST ?? (cgst + sgst));
    }

    return { cgst, sgst, igst, interstate };
  }

  /** Global accessor so checkout can compute without imports */
  private exposeGlobal() {
    (window as any).quiklogTax = {
      settings: this.taxNorm,
      computeInvoice: (
        lines: Array<{ productId: string; name: string; quantity: number; unitPrice: number; discount?: number; categoryId?: string | null; taxExempt?: boolean }>,
        params: { shipToState: StateCode | null; rounding?: 'line' | 'invoice' }
      ) => this.computeInvoice(lines, params),
      computeLine: (
        line: { quantity: number; unitPrice: number; discount?: number; categoryId?: string | null; taxExempt?: boolean },
        shipToState: StateCode | null,
        rounding?: 'line' | 'invoice'
      ) => this.computeLine(line, shipToState, rounding)
    };
  }

  /** utils */
  private num(n: any) { return isFinite(+n) ? +n : 0; }
  private round2(n: number) { return Math.round(n * 100) / 100; }
}
