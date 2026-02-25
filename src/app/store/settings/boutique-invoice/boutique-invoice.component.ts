import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  BoutiqueInvoiceTemplateConfig,
  BoutiqueInvoiceData,
  DEFAULT_BOUTIQUE_INVOICE_CONFIG,
  BoutiqueInvoiceService,
} from '../../boutique/services/boutique-invoice.service';

@Component({
  selector: 'app-boutique-invoice',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './boutique-invoice.component.html',
  styleUrl: './boutique-invoice.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class BoutiqueInvoiceComponent implements OnInit {
  storeId = '';
  loading = false;
  previewSafeUrl: SafeResourceUrl | null = null;

  config: BoutiqueInvoiceTemplateConfig = {
    ...DEFAULT_BOUTIQUE_INVOICE_CONFIG,
    columns: DEFAULT_BOUTIQUE_INVOICE_CONFIG.columns.map((c) => ({ ...c })),
  };

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService,
    private boutiqueInvoice: BoutiqueInvoiceService,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.loadSettings();
  }

  async loadSettings(): Promise<void> {
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/boutiqueInvoice`);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as DocumentData;
        if (data['templateConfig'] && typeof data['templateConfig'] === 'object') {
          this.mergeConfig(data['templateConfig'] as Record<string, unknown>);
        } else {
          if (data['headerTitle']) this.config.headerTitle = String(data['headerTitle']);
          if (data['customFooter'] !== undefined) this.config.customFooter = String(data['customFooter']);
        }
      }
    } catch (e) {
      console.error('Boutique invoice settings load', e);
      this.toast.show('Failed to load settings', 'error');
    }
    this.refreshPreview();
  }

  private mergeConfig(from: Record<string, unknown>): void {
    this.config.headerTitle = (from['headerTitle'] as string) ?? this.config.headerTitle;
    this.config.showLogo = (from['showLogo'] as boolean) ?? this.config.showLogo;
    this.config.showStoreName = (from['showStoreName'] as boolean) ?? this.config.showStoreName;
    this.config.showStoreAddress = (from['showStoreAddress'] as boolean) ?? this.config.showStoreAddress;
    this.config.showStorePhone = (from['showStorePhone'] as boolean) ?? this.config.showStorePhone;
    this.config.primaryColor = (from['primaryColor'] as string) ?? this.config.primaryColor;
    this.config.accentColor = (from['accentColor'] as string) ?? this.config.accentColor;
    const cols = from['columns'] as BoutiqueInvoiceTemplateConfig['columns'] | undefined;
    if (Array.isArray(cols) && cols.length) {
      this.config.columns = cols.map((c: any) => ({
        id: c.id ?? '',
        label: c.label ?? c.id ?? '',
        visible: c.visible !== false,
      }));
    }
    this.config.labelAdvancePaid = (from['labelAdvancePaid'] as string) ?? this.config.labelAdvancePaid;
    this.config.labelPaidNow = (from['labelPaidNow'] as string) ?? this.config.labelPaidNow;
    this.config.labelBalanceDue = (from['labelBalanceDue'] as string) ?? this.config.labelBalanceDue;
    this.config.customFooter = (from['customFooter'] as string) ?? this.config.customFooter;
    this.config.showFooter = (from['showFooter'] as boolean) ?? this.config.showFooter;
    if (typeof from['invoiceWidth'] === 'number') this.config.invoiceWidth = from['invoiceWidth'] as number;
    if (typeof from['tableFontSize'] === 'number') this.config.tableFontSize = from['tableFontSize'] as number;
    if (typeof from['contentPadding'] === 'number') this.config.contentPadding = from['contentPadding'] as number;
  }

  async save(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/boutiqueInvoice`);
      const payload = {
        headerTitle: (this.config.headerTitle || 'BOUTIQUE ORDER').trim() || 'BOUTIQUE ORDER',
        customFooter: (this.config.customFooter || '').trim(),
        templateConfig: {
          headerTitle: this.config.headerTitle,
          showLogo: this.config.showLogo,
          showStoreName: this.config.showStoreName,
          showStoreAddress: this.config.showStoreAddress,
          showStorePhone: this.config.showStorePhone,
          primaryColor: this.config.primaryColor,
          accentColor: this.config.accentColor,
          columns: this.config.columns,
          labelAdvancePaid: this.config.labelAdvancePaid,
          labelPaidNow: this.config.labelPaidNow,
          labelBalanceDue: this.config.labelBalanceDue,
          customFooter: this.config.customFooter,
          showFooter: this.config.showFooter,
          invoiceWidth: this.config.invoiceWidth,
          tableFontSize: this.config.tableFontSize,
          contentPadding: this.config.contentPadding,
        },
        updatedAt: new Date(),
      };
      await setDoc(ref, payload, { merge: true });
      this.toast.show('Boutique invoice settings saved', 'success');
      this.refreshPreview();
    } catch (e) {
      console.error('Boutique invoice settings save', e);
      this.toast.show('Failed to save settings', 'error');
    }
    this.loading = false;
  }

  resetColumn(colId: string): void {
    const def = DEFAULT_BOUTIQUE_INVOICE_CONFIG.columns.find((c) => c.id === colId);
    const col = this.config.columns.find((c) => c.id === colId);
    if (def && col) {
      col.label = def.label;
      col.visible = def.visible;
    }
  }

  /** Sample data for live preview. */
  private getSampleInvoiceData(): BoutiqueInvoiceData {
    const now = new Date();
    return {
      orderId: 'sample-id',
      orderNumber: 'ORD-SAMPLE-001',
      date: now,
      customer: { name: 'Sample Customer', phone: '+91 98765 43210', address: '123, Sample Street, City' },
      items: [
        {
          productName: 'Designer Kurta',
          quantity: 2,
          unitPrice: 1499,
          total: 2998,
          measurements: [{ name: 'Chest', value: '38"' }, { name: 'Length', value: '42"' }],
          details: 'Cotton, Navy blue',
          trialDate: '2025-02-20',
          deliveryDate: '2025-03-01',
          managementNotes: 'Urgent delivery preferred.',
        },
        {
          productName: 'Tailored Blazer',
          quantity: 1,
          unitPrice: 3499,
          total: 3499,
          measurements: [],
          details: 'Formal wear',
          trialDate: '',
          deliveryDate: '2025-02-28',
          managementNotes: '',
        },
      ],
      subtotal: 6497,
      total: 6497,
      storeName: 'Sample Boutique Store',
      storeAddress: '45, Main Road, Your City - 110001',
      storePhone: '+91 98765 00000',
      advancePaid: 2000,
      amountPaidNow: 4497,
      pendingAmount: 0,
    };
  }

  refreshPreview(): void {
    const sampleData = this.getSampleInvoiceData();
    const html = this.boutiqueInvoice.getInvoiceHtml(sampleData, this.config);
    const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
    this.previewSafeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(dataUrl);
  }
}
