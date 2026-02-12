import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, doc, getDoc, setDoc, writeBatch, serverTimestamp } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';

@Component({
  selector: 'app-domain',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './domain.component.html',
  styleUrl: './domain.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class DomainComponent implements OnInit {
  storeId = '';
  subdomain = '';
  loading = false;
  checking = false;
  status: 'pending' | 'verifying' | 'connected' | 'error' = 'pending';
  message = '';
  dnsRecords: any[] = [];

  domainSettings = {
    customDomain: '',
    verified: false,
  };

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  async ngOnInit() {
    // Navigate up to get the store slug/id from your specific route structure
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) return;
    this.storeId = slug;
    this.subdomain = slug;
    await this.loadDomainSettings();
  }

  /** Load existing settings */
  async loadDomainSettings() {
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/domain`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        this.domainSettings = snap.data() as any;
        if (this.domainSettings.verified) this.status = 'connected';
      }
    } catch (err) {
      console.error('Failed to load domain settings:', err);
    }
  }

  /** THE KEY FUNCTION: Maps domain to StoreID in two places */
  async connectDomain() {
    let domain = this.domainSettings.customDomain?.trim().toLowerCase();

    if (!domain) {
      this.toast.show('Please enter a valid domain.', 'error');
      return;
    }

    // Clean domain: remove http, https, and trailing slashes
    domain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '');
    this.domainSettings.customDomain = domain;

    this.loading = true;
    this.message = '💾 Registering domain mapping...';

    try {
      const batch = writeBatch(this.firestore);

      // 1. Reference inside the specific store's settings
      const storeRef = doc(this.firestore, `stores/${this.storeId}/settings/domain`);
      
      // 2. Reference in the global domain_mappings collection (Doc ID = domain name)
      const mappingRef = doc(this.firestore, `domain_mappings/${domain}`);

      // Save to store settings
      batch.set(storeRef, {
        customDomain: domain,
        verified: false,
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Save to global mapping (The Storefront will use this to find the storeId)
      batch.set(mappingRef, {
        storeId: this.storeId,
        createdAt: serverTimestamp()
      });

      await batch.commit();

      this.status = 'verifying';
      this.message = '✅ Domain mapped! Now configure your DNS settings.';
      
      // Typical Firebase Hosting A Records
      this.dnsRecords = [
        { type: 'A', name: '@', rrdata: '199.36.158.100' },
        { type: 'A', name: '@', rrdata: '151.101.1.195' }
      ];

      this.toast.show('Mapping created successfully!', 'success');
    } catch (err) {
      console.error('Mapping error:', err);
      this.status = 'error';
      this.message = '❌ Error saving mapping. You might not have permission.';
    } finally {
      this.loading = false;
    }
  }

  async checkConnection() {
    if (!this.domainSettings.customDomain) return;
    this.checking = true;
    try {
      // Basic check: See if domain resolves
      const res = await fetch(`https://${this.domainSettings.customDomain}`, { mode: 'no-cors' });
      this.status = 'connected';
      this.domainSettings.verified = true;
      this.toast.show('Domain is live!', 'success');
    } catch (e) {
      this.status = 'error';
      this.message = 'Domain not reachable yet. DNS takes time.';
    } finally {
      this.checking = false;
    }
  }

  async saveDomainSettings() {
    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/domain`);
      await setDoc(docRef, this.domainSettings, { merge: true });
      this.toast.show('Settings saved.', 'success');
    } finally { this.loading = false; }
  }
}