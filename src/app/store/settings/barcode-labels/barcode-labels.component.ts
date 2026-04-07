import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../services/toast.service';
import { BarcodeLabelPrintService } from './barcode-label-print.service';
import {
  BarcodeLabelSettings,
  DEFAULT_BARCODE_LABEL_SETTINGS,
  mergeBarcodeLabelSettings,
} from './barcode-label.types';

@Component({
  selector: 'app-barcode-labels',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './barcode-labels.component.html',
  styleUrl: './barcode-labels.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class BarcodeLabelsComponent implements OnInit {
  storeId = '';
  loading = false;
  saving = false;
  settings: BarcodeLabelSettings = { ...DEFAULT_BARCODE_LABEL_SETTINGS };

  constructor(
    private route: ActivatedRoute,
    private toast: ToastService,
    private barcodeLabels: BarcodeLabelPrintService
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
      const s = await this.barcodeLabels.getSettings(this.storeId);
      this.settings = { ...s };
    } catch (e) {
      console.error(e);
      this.settings = { ...DEFAULT_BARCODE_LABEL_SETTINGS };
    } finally {
      this.loading = false;
    }
  }

  resetDefaults(): void {
    this.settings = { ...DEFAULT_BARCODE_LABEL_SETTINGS };
  }

  async save(): Promise<void> {
    if (!this.storeId) return;
    if (!this.settings.showBarcode && !this.settings.showSku) {
      this.toast.show('Keep at least Barcode or SKU text visible.', 'error');
      return;
    }
    if (!this.settings.enableSizeWise && !this.settings.enableSetWise) {
      this.toast.show('Enable at least one label mode: Size-wise or Set-wise.', 'error');
      return;
    }
    this.saving = true;
    try {
      const normalized = mergeBarcodeLabelSettings(this.settings);
      await this.barcodeLabels.saveSettings(this.storeId, normalized);
      this.settings = normalized;
      this.toast.show('Barcode label settings saved.', 'success');
    } catch (e: any) {
      console.error(e);
      this.toast.show(e?.message || 'Save failed', 'error');
    } finally {
      this.saving = false;
    }
  }
}
