import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { doc, Firestore, getDoc, setDoc } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

type Tier = {
  min: number;
  max?: number | null;
  rate: number;
  label?: string;
};

@Component({
  selector: 'app-shipping',
  standalone: true,
  templateUrl: './shipping.component.html',
  styleUrls: ['./shipping.component.css'],
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule]
})
export class ShippingComponent implements OnInit {
  storeId = '';
  loading = false;

  shippingSettings: {
    enabled: boolean;
    defaultRate: number;
    applyDefaultIfNoTier: boolean;
    tiers: Tier[];
  } = {
    enabled: true,
    defaultRate: 0,
    applyDefaultIfNoTier: true,
    tiers: []
  };

  newTier: Tier = { min: 0, max: null, rate: 0, label: '' };

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    // 🔧 Robustly find :slug from any ancestor depth
    const slug = this.findParamUp(this.route, 'slug');
    if (!slug) {
      this.toast.show('Invalid store path: missing store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.loadSettings();
  }

  // Walk up ActivatedRoute parents to find a param
  private findParamUp(r: ActivatedRoute | null, key: string): string | null {
    let cur: ActivatedRoute | null = r;
    while (cur) {
      const val = cur.snapshot?.paramMap?.get(key);
      if (val) return val;
      cur = cur.parent;
    }
    return null;
  }

  private docPath() {
    // stores/{storeId}/settings/shipping
    return `stores/${this.storeId}/settings/shipping`;
  }

  private sanitize(input: any) {
    const toNum = (v: any) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    const toNumOrNull = (v: any) => {
      if (v === '' || v === null || v === undefined) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const s = {
      enabled: !!input?.enabled,
      defaultRate: toNum(input?.defaultRate),
      applyDefaultIfNoTier: !!(input?.applyDefaultIfNoTier ?? input?.applyDefaultIfNoZone),
      tiers: Array.isArray(input?.tiers) ? input.tiers : []
    } as typeof this.shippingSettings;

    s.tiers = (s.tiers || []).map((t: any) => ({
      min: toNum(t?.min),
      max: toNumOrNull(t?.max),
      rate: toNum(t?.rate),
      label: (t?.label ?? '').toString().trim()
    }));

    return s;
  }

  async loadSettings() {
    if (!this.storeId) return;
    try {
      const ref = doc(this.firestore, this.docPath());
      const snap = await getDoc(ref);
      if (snap.exists()) {
        this.shippingSettings = this.sanitize(snap.data());
      } else {
        // First-time: keep defaults in UI; save when user clicks Save
        this.shippingSettings = { enabled: true, defaultRate: 0, applyDefaultIfNoTier: true, tiers: [] };
      }
    } catch (err) {
      console.error('[Shipping] loadSettings error', err);
      this.toast.show('Failed to load shipping settings', 'error');
    }
  }

  async saveSettings() {
    if (!this.storeId) {
      this.toast.show('Cannot save: missing store ID', 'error');
      return;
    }
    this.loading = true;
    try {
      const clean = this.sanitize(this.shippingSettings);
      await setDoc(doc(this.firestore, this.docPath()), clean, { merge: true }); // ✅ merge for safety
      this.shippingSettings = clean;
      this.toast.show('Shipping settings saved', 'success');
    } catch (err) {
      console.error('[Shipping] saveSettings error', err);
      this.toast.show('Failed to save shipping settings', 'error');
    } finally {
      this.loading = false;
    }
  }

  addTier() {
    const t: Tier = {
      min: this.toNum(this.newTier.min),
      max: this.toNumOrNull(this.newTier.max),
      rate: this.toNum(this.newTier.rate),
      label: (this.newTier.label || '').trim()
    };
    if (t.max != null && t.max < t.min) {
      this.toast.show('Max must be greater than or equal to Min', 'error');
      return;
    }
    this.shippingSettings.tiers.push(t);
    this.newTier = { min: 0, max: null, rate: 0, label: '' };
  }

  removeTier(i: number) {
    this.shippingSettings.tiers.splice(i, 1);
  }

  // --- utils ---
  toNum(v: any): number {
    const n = +v;
    return Number.isFinite(n) ? n : 0;
  }
  toNumOrNull(v: any): number | null {
    if (v === '' || v === null || v === undefined) return null;
    const n = +v;
    return Number.isFinite(n) ? n : null;
  }
}
