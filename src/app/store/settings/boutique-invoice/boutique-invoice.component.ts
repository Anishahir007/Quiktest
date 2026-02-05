import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, Firestore, DocumentData } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-boutique-invoice',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './boutique-invoice.component.html',
  styleUrl: './boutique-invoice.component.css',
  encapsulation: ViewEncapsulation.None
})
export class BoutiqueInvoiceComponent implements OnInit {
  storeId = '';
  loading = false;

  settings: {
    headerTitle: string;
    customFooter: string;
  } = {
    headerTitle: 'BOUTIQUE ORDER',
    customFooter: ''
  };

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService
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
        if (data['headerTitle']) this.settings.headerTitle = String(data['headerTitle']);
        if (data['customFooter'] !== undefined) this.settings.customFooter = String(data['customFooter']);
      }
    } catch (e) {
      console.error('Boutique invoice settings load', e);
      this.toast.show('Failed to load settings', 'error');
    }
  }

  async save(): Promise<void> {
    this.loading = true;
    try {
      const ref = doc(this.firestore, `stores/${this.storeId}/settings/boutiqueInvoice`);
      await setDoc(ref, {
        headerTitle: (this.settings.headerTitle || 'BOUTIQUE ORDER').trim() || 'BOUTIQUE ORDER',
        customFooter: (this.settings.customFooter || '').trim(),
        updatedAt: new Date()
      }, { merge: true });
      this.toast.show('Boutique invoice settings saved', 'success');
    } catch (e) {
      console.error('Boutique invoice settings save', e);
      this.toast.show('Failed to save settings', 'error');
    }
    this.loading = false;
  }
}
