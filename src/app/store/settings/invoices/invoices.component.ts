import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';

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

  invoiceSettings: any = {
    format1: {
      name: 'GST Invoice',
      headerColor: '#0c9349',
      accentColor: '#28a745',
      fontFamily: 'Arial, sans-serif',
      showLogo: true,
      showStoreAddress: true,
      footerText: 'Thank you for your business!',
      showTaxBreakdown: true,
      headerText: 'TAX INVOICE',
      topHeading: '*SHREE GANESHAY NAMAH*',
      termsHeading: 'TERMS & CONDITIONS',
      termsText: '1. Interest @ 18% p.a will be charged if payment not made within due date.\n2. Goods once sold will not be taken back.\n3. Subject to local jurisdiction.'
    },
    format3: {
      name: 'Non-GST Invoice',
      headerColor: '#000000',
      accentColor: '#333333',
      fontFamily: 'Courier New, monospace',
      showLogo: false,
      showStoreAddress: false,
      footerText: 'Thank You!',
      showTaxBreakdown: false,
      headerText: 'INVOICE'
    }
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
    'Roboto, sans-serif',
    'Inter, sans-serif',
    'Poppins, sans-serif'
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
    this.loadInvoiceSettings();
    this.loadStoreCustomisation();
    this.loadStoreProfile();
    this.loadStoreDoc();
  }

  get isManufacturerStore(): boolean {
    const raw = String(
      this.storeDoc?.storeType ||
      this.storeDoc?.businessType ||
      this.storeDoc?.type ||
      this.storeProfile?.storeType ||
      this.storeProfile?.businessType ||
      this.storeProfile?.type ||
      ''
    )
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return raw.includes('manufacturer') || raw.includes('manufacture') || raw.includes('manufacturing');
  }

  async loadStoreCustomisation() {
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/customisation`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as DocumentData;
        this.storeLogo = data['logo'] || '';
      }
    } catch (error) {
      console.error('Error loading store customisation:', error);
    }
  }

  async loadStoreProfile() {
    try {
      const profileRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const snap = await getDoc(profileRef);
      if (snap.exists()) {
        this.storeProfile = snap.data() || {};
      }
    } catch (error) {
      console.error('Error loading profile:', error);
    }
  }

  async loadStoreDoc() {
    try {
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const snap = await getDoc(storeRef);
      if (snap.exists()) {
        this.storeDoc = snap.data() || {};
      }
    } catch (error) {
      console.error('Error loading store:', error);
    }
  }

  async loadInvoiceSettings() {
    const docRef = doc(this.firestore, `stores/${this.storeId}/settings/invoices`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as DocumentData;
      if (data['format1']) this.invoiceSettings.format1 = { ...this.invoiceSettings.format1, ...data['format1'] };
      if (data['format3']) this.invoiceSettings.format3 = { ...this.invoiceSettings.format3, ...data['format3'] };
    }
  }

  async saveInvoiceSettings() {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/settings/invoices`);

    try {
      await setDoc(docRef, {
        format1: this.invoiceSettings.format1,
        format3: this.invoiceSettings.format3,
        updatedAt: new Date()
      }, { merge: true });
      this.toast.show('Invoice settings saved successfully', 'success');
    } catch (err) {
      console.error('Error saving invoice settings:', err);
      this.toast.show('Failed to save invoice settings', 'error');
    }

    this.loading = false;
  }

  getCurrentFormat() {
    return this.invoiceSettings[this.selectedFormat];
  }

  previewFormat(format: 'format1' | 'format3') {
    this.selectedFormat = format;
  }

  getCurrentDate(): string {
    return new Date().toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
}

