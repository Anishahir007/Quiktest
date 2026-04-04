import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { doc, getDoc, setDoc, Firestore } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

/** Persisted at stores/{storeId}/settings/catalogPdf — controls storefront catalog PDF columns. */
export type CatalogPdfFieldSettings = {
  showProductName: boolean;
  showPrice: boolean;
  showDiscountMrp: boolean;
  showDescription: boolean;
  showCategory: boolean;
  showFabric: boolean;
  showColor: boolean;
  showPattern: boolean;
  showNeckline: boolean;
  showSleeveType: boolean;
  showFit: boolean;
  showTags: boolean;
  showSku: boolean;
  showSlug: boolean;
  showSizesTable: boolean;
};

export const CATALOG_PDF_DEFAULTS: CatalogPdfFieldSettings = {
  showProductName: true,
  showPrice: true,
  showDiscountMrp: true,
  showDescription: true,
  showCategory: true,
  showFabric: true,
  showColor: true,
  showPattern: true,
  showNeckline: true,
  showSleeveType: true,
  showFit: true,
  showTags: true,
  showSku: true,
  showSlug: true,
  showSizesTable: true
};

@Component({
  selector: 'app-catalog-pdf',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './catalog-pdf.component.html',
  styleUrl: './catalog-pdf.component.css',
  encapsulation: ViewEncapsulation.None
})
export class CatalogPdfComponent implements OnInit {
  storeId = '';
  loading = false;
  settings: CatalogPdfFieldSettings = { ...CATALOG_PDF_DEFAULTS };

  fields: Array<{ key: keyof CatalogPdfFieldSettings; label: string; hint?: string }> = [
    { key: 'showProductName', label: 'Product name' },
    { key: 'showPrice', label: 'Selling price' },
    { key: 'showDiscountMrp', label: 'MRP & discount % (when applicable)', hint: 'Only if price is shown' },
    { key: 'showDescription', label: 'Description' },
    { key: 'showCategory', label: 'Category' },
    { key: 'showFabric', label: 'Fabric' },
    { key: 'showColor', label: 'Color (single-color products)' },
    { key: 'showPattern', label: 'Pattern' },
    { key: 'showNeckline', label: 'Neckline' },
    { key: 'showSleeveType', label: 'Sleeve type' },
    { key: 'showFit', label: 'Fit' },
    { key: 'showTags', label: 'Tags' },
    { key: 'showSku', label: 'SKU' },
    { key: 'showSlug', label: 'URL slug' },
    { key: 'showSizesTable', label: 'Size / price / stock table', hint: 'Multi-color: one table per color' }
  ];

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/catalogPdf`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        this.settings = { ...CATALOG_PDF_DEFAULTS, ...(snap.data() as Partial<CatalogPdfFieldSettings>) };
      } else {
        this.settings = { ...CATALOG_PDF_DEFAULTS };
      }
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load catalog PDF settings', 'error');
    } finally {
      this.loading = false;
    }
  }

  async save(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/catalogPdf`);
      await setDoc(ref, this.settings, { merge: true });
      this.toast.show('Catalog PDF settings saved.', 'success');
    } catch (e) {
      console.error(e);
      this.toast.show('Could not save settings', 'error');
    } finally {
      this.loading = false;
    }
  }

  resetDefaults(): void {
    this.settings = { ...CATALOG_PDF_DEFAULTS };
  }
}
