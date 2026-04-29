import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';

export interface InvoiceFormatSettings {
  name: string;
  headerText: string;
  footerText: string;
  fontFamily: string;
  headerColor: string;
  accentColor: string;
  textColor: string;
  borderColor: string;
  tableHeaderTextColor: string;
  totalRowBg: string;
  totalRowText: string;
  topHeading?: string;
  termsHeading?: string;
  termsText?: string;
  showLogo: boolean;
  showStoreAddress: boolean;
  showTaxBreakdown: boolean;
  showBankDetails: boolean;
  showSignature: boolean;
  showQrCode: boolean;
  showWatermark: boolean;
  showAmountInWords: boolean;
  showHsnColumn: boolean;
  showSkuColumn: boolean;
  showDiscountColumn: boolean;
  showSerialNumbers: boolean;
  logoPosition: 'left' | 'center' | 'right';
  logoSize: 'small' | 'medium' | 'large';
  headerLayout: 'classic' | 'modern' | 'minimal' | 'banner';
  tableStyle: 'bordered' | 'striped' | 'minimal' | 'clean';
  paperSize: 'a4' | 'a5' | 'letter';
  fontSizeBase: number;
  customNote: string;
  watermarkText: string;
  signatureLabel: string;
  invoicePrefix: string;
  bankDetails: string;
  borderRadius: number;
  headerPadding: number;
  showPoweredBy: boolean;
  dateFormat: 'short' | 'medium' | 'long' | 'full';
}

const DEFAULT_FORMAT1: InvoiceFormatSettings = {
  name: 'GST Invoice',
  headerText: 'TAX INVOICE',
  footerText: 'Thank you for your business!',
  fontFamily: 'Arial, sans-serif',
  headerColor: '#0c9349',
  accentColor: '#28a745',
  textColor: '#222222',
  borderColor: '#cccccc',
  tableHeaderTextColor: '#ffffff',
  totalRowBg: '#f0fdf4',
  totalRowText: '#0c9349',
  topHeading: '*SHREE GANESHAY NAMAH*',
  termsHeading: 'TERMS & CONDITIONS',
  termsText: '1. Interest @ 18% p.a will be charged if payment not made within due date.\n2. Goods once sold will not be taken back.\n3. Subject to local jurisdiction.',
  showLogo: true,
  showStoreAddress: true,
  showTaxBreakdown: true,
  showBankDetails: false,
  showSignature: true,
  showQrCode: false,
  showWatermark: false,
  showAmountInWords: true,
  showHsnColumn: true,
  showSkuColumn: true,
  showDiscountColumn: false,
  showSerialNumbers: true,
  logoPosition: 'center',
  logoSize: 'medium',
  headerLayout: 'classic',
  tableStyle: 'bordered',
  paperSize: 'a4',
  fontSizeBase: 12,
  customNote: '',
  watermarkText: 'ORIGINAL',
  signatureLabel: 'Authorised Signatory',
  invoicePrefix: 'INV',
  bankDetails: '',
  borderRadius: 0,
  headerPadding: 12,
  showPoweredBy: false,
  dateFormat: 'medium',
};

const DEFAULT_FORMAT3: InvoiceFormatSettings = {
  name: 'Non-GST Invoice',
  headerText: 'INVOICE',
  footerText: 'Thank You!',
  fontFamily: 'Courier New, monospace',
  headerColor: '#000000',
  accentColor: '#333333',
  textColor: '#000000',
  borderColor: '#888888',
  tableHeaderTextColor: '#ffffff',
  totalRowBg: '#f5f5f5',
  totalRowText: '#000000',
  showLogo: false,
  showStoreAddress: false,
  showTaxBreakdown: false,
  showBankDetails: false,
  showSignature: true,
  showQrCode: false,
  showWatermark: false,
  showAmountInWords: true,
  showHsnColumn: false,
  showSkuColumn: true,
  showDiscountColumn: false,
  showSerialNumbers: true,
  logoPosition: 'left',
  logoSize: 'small',
  headerLayout: 'minimal',
  tableStyle: 'bordered',
  paperSize: 'a4',
  fontSizeBase: 11,
  customNote: '',
  watermarkText: 'ORIGINAL',
  signatureLabel: 'For Store Name',
  invoicePrefix: 'INV',
  bankDetails: '',
  borderRadius: 0,
  headerPadding: 10,
  showPoweredBy: false,
  dateFormat: 'medium',
};

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './invoices.component.html',
  styleUrl: './invoices.component.css',
  encapsulation: ViewEncapsulation.None
})
export class InvoicesComponent implements OnInit {
  storeId: string = '';
  loading: boolean = false;
  storeLogo: string = '';
  storeDoc: any = {};
  storeProfile: any = {};

  activeSection: 'basic' | 'colors' | 'layout' | 'columns' | 'content' | 'advanced' = 'basic';

  invoiceSettings: { format1: InvoiceFormatSettings; format3: InvoiceFormatSettings } = {
    format1: { ...DEFAULT_FORMAT1 },
    format3: { ...DEFAULT_FORMAT3 },
  };

  selectedFormat: 'format1' | 'format3' = 'format1';

  fontOptions = [
    'Arial, sans-serif',
    'Segoe UI, Tahoma, Geneva, Verdana, sans-serif',
    'Courier New, monospace',
    'Times New Roman, serif',
    'Georgia, serif',
    'Verdana, sans-serif',
    'Helvetica, sans-serif',
  ];

  headerLayoutOptions = [
    { value: 'classic', label: 'Classic', desc: 'Logo left, details right' },
    { value: 'modern', label: 'Modern', desc: 'Full-width color banner' },
    { value: 'minimal', label: 'Minimal', desc: 'Clean, text-centered' },
    { value: 'banner', label: 'Banner', desc: 'Wide header with accent bar' },
  ];

  tableStyleOptions = [
    { value: 'bordered', label: 'Bordered', desc: 'All cell borders' },
    { value: 'striped', label: 'Striped', desc: 'Alternating row colors' },
    { value: 'minimal', label: 'Minimal', desc: 'Only horizontal lines' },
    { value: 'clean', label: 'Clean', desc: 'No inner borders' },
  ];

  colorPresets = [
    { label: 'Green', header: '#0c9349', accent: '#28a745' },
    { label: 'Blue', header: '#1a56db', accent: '#3b82f6' },
    { label: 'Indigo', header: '#4f46e5', accent: '#6366f1' },
    { label: 'Red', header: '#dc2626', accent: '#ef4444' },
    { label: 'Orange', header: '#ea580c', accent: '#f97316' },
    { label: 'Purple', header: '#7c3aed', accent: '#8b5cf6' },
    { label: 'Teal', header: '#0d9488', accent: '#14b8a6' },
    { label: 'Black', header: '#111827', accent: '#374151' },
    { label: 'Navy', header: '#1e3a5f', accent: '#2563eb' },
    { label: 'Brown', header: '#92400e', accent: '#b45309' },
  ];

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) { this.toast.show('Invalid store ID', 'error'); return; }
    this.storeId = slug;
    this.loadInvoiceSettings();
    this.loadStoreCustomisation();
    this.loadStoreProfile();
    this.loadStoreDoc();
  }

  get isManufacturerStore(): boolean {
    const raw = String(
      this.storeDoc?.storeType || this.storeDoc?.businessType || this.storeDoc?.type ||
      this.storeProfile?.storeType || this.storeProfile?.businessType || this.storeProfile?.type || ''
    ).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return raw.includes('manufacturer') || raw.includes('manufacture') || raw.includes('manufacturing');
  }

  async loadStoreCustomisation() {
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/customisation`));
      if (snap.exists()) this.storeLogo = (snap.data() as any)['logo'] || '';
    } catch (e) { console.error(e); }
  }

  async loadStoreProfile() {
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/profile`));
      if (snap.exists()) this.storeProfile = snap.data() || {};
    } catch (e) { console.error(e); }
  }

  async loadStoreDoc() {
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}`));
      if (snap.exists()) this.storeDoc = snap.data() || {};
    } catch (e) { console.error(e); }
  }

  async loadInvoiceSettings() {
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${this.storeId}/settings/invoices`));
      if (snap.exists()) {
        const data = snap.data() as DocumentData;
        if (data['format1']) this.invoiceSettings.format1 = { ...DEFAULT_FORMAT1, ...data['format1'] };
        if (data['format3']) this.invoiceSettings.format3 = { ...DEFAULT_FORMAT3, ...data['format3'] };
      }
    } catch (e) { console.error(e); }
  }

  async saveInvoiceSettings() {
    this.loading = true;
    try {
      await setDoc(doc(this.firestore, `stores/${this.storeId}/settings/invoices`), {
        format1: this.invoiceSettings.format1,
        format3: this.invoiceSettings.format3,
        updatedAt: new Date()
      }, { merge: true });
      this.toast.show('Invoice settings saved successfully', 'success');
    } catch (err) {
      console.error(err);
      this.toast.show('Failed to save invoice settings', 'error');
    }
    this.loading = false;
  }

  getCurrentFormat(): InvoiceFormatSettings {
    return this.invoiceSettings[this.selectedFormat];
  }

  previewFormat(format: 'format1' | 'format3') {
    this.selectedFormat = format;
  }

  setActiveSection(s: 'basic' | 'colors' | 'layout' | 'columns' | 'content' | 'advanced') {
    this.activeSection = s;
  }

  setHeaderLayout(value: string): void {
    this.getCurrentFormat().headerLayout = value as 'classic' | 'modern' | 'minimal' | 'banner';
  }

  setTableStyle(value: string): void {
    this.getCurrentFormat().tableStyle = value as 'bordered' | 'striped' | 'minimal' | 'clean';
  }

  applyColorPreset(preset: { header: string; accent: string }) {
    const f = this.getCurrentFormat();
    f.headerColor = preset.header;
    f.accentColor = preset.accent;
  }

  resetToDefaults() {
    if (confirm('Reset this format to defaults?')) {
      this.invoiceSettings[this.selectedFormat] = {
        ...(this.selectedFormat === 'format1' ? DEFAULT_FORMAT1 : DEFAULT_FORMAT3),
      };
    }
  }

  getLogoSizePx(): string {
    const s = this.getCurrentFormat().logoSize;
    return s === 'small' ? '50px' : s === 'large' ? '100px' : '70px';
  }

  getFontSizePx(offset = 0): string {
    return `${(this.getCurrentFormat().fontSizeBase || 12) + offset}px`;
  }

  getTableRowBg(index: number): string {
    const f = this.getCurrentFormat();
    if (f.tableStyle === 'striped' && index % 2 === 1) return '#f9f9f9';
    return 'transparent';
  }

  getTableCellBorder(): string {
    const f = this.getCurrentFormat();
    return f.tableStyle === 'bordered' ? `1px solid ${f.borderColor}` : 'none';
  }

  getTableRowBorder(): string {
    const f = this.getCurrentFormat();
    return (f.tableStyle === 'minimal' || f.tableStyle === 'striped' || f.tableStyle === 'clean')
      ? `1px solid ${f.borderColor}`
      : 'none';
  }

  getCurrentDate(): string {
    const f = this.getCurrentFormat();
    const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };
    if (f.dateFormat === 'long' || f.dateFormat === 'full') { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return new Date().toLocaleString('en-IN', opts);
  }

  get storeName(): string {
    return this.storeDoc?.name || this.storeProfile?.brandName || 'Store Name';
  }

  get storeAddress(): string {
    return this.storeProfile?.address || 'Store Address';
  }

  get storeGstin(): string {
    return this.storeProfile?.gstNo || '24AAAAA0000A1Z5';
  }

  get storePhone(): string {
    return this.storeProfile?.contactNo || '9000000000';
  }
}