import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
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

  // ✅ Full Cloud Function endpoint
  private functionUrl = 'https://asia-south1-quicklog-f7374.cloudfunctions.net/mapCustomDomain';

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) return;
    this.storeId = slug;
    this.subdomain = slug;
    await this.loadDomainSettings();
  }

  /** 🔹 Load saved domain info */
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

  /** 🔹 Save domain info to Firestore */
  async saveDomainSettings() {
    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/domain`);
      await setDoc(docRef, this.domainSettings, { merge: true });
      this.toast.show('✅ Domain settings saved successfully.', 'success');
    } catch (e) {
      console.error('Firestore save error:', e);
      this.toast.show('❌ Failed to save settings.', 'error');
    }
    this.loading = false;
  }

  /** 🌐 Connect custom domain via Cloud Function */
  async connectDomain() {
    let domain = this.domainSettings.customDomain?.trim().toLowerCase();

    if (!domain) {
     alert('error')
      return;
    }

    // Remove http/https and trailing slashes
    domain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '');
    this.domainSettings.customDomain = domain;

    this.loading = true;
    this.status = 'verifying';
    this.message = '🚀 Connecting your domain... please wait.';
    this.dnsRecords = [];

    try {
      const response = await fetch(this.functionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain }),
      });

      const result = await response.json();
      console.log('🌍 Cloud Function Response:', result);

      if (result.success) {
        this.status = 'connected';
        this.message = result.message || `✅ Domain ${domain} connected successfully.`;
        this.dnsRecords = result.dnsRecords || [];
        this.domainSettings.verified = true;
        await this.saveDomainSettings();
        this.toast.show('✅ Domain connected successfully!', 'success');
      } else {
        this.status = 'error';
        this.message = result.message || '❌ Domain mapping failed.';
        this.toast.show(this.message, 'error');
      }
    } catch (err: any) {
      console.error('❌ Domain connect error:', err);
      this.status = 'error';
      this.message =
        err.message || '❌ Failed to connect domain. Please check your DNS and retry.';
      this.toast.show(this.message, 'error');
    } finally {
      this.loading = false;
    }
  }

  /** 🔎 Check if domain is active */
  async checkConnection() {
    if (!this.domainSettings.customDomain) {
      alert('error')
      return;
    }

    this.checking = true;
    this.status = 'verifying';
    this.message = '🔍 Checking domain connectivity...';

    const domainUrl = `https://${this.domainSettings.customDomain}`;

    try {
      // Use no-cors to bypass SSL/cross-origin issues
      const res = await fetch(domainUrl, { method: 'HEAD', mode: 'no-cors' });
      console.log('Domain check response:', res);

      // If fetch resolves, domain is reachable
      this.status = 'connected';
      this.domainSettings.verified = true;
      this.message = '✅ Domain is live and SSL active!';
      await this.saveDomainSettings();
      this.toast.show(this.message, 'success');
    } catch (err) {
      console.error('❌ Domain not reachable:', err);
      this.status = 'error';
      this.message =
        '❌ Domain not reachable yet. DNS propagation may take up to 15 minutes.';
      this.toast.show(this.message, 'error');
    } finally {
      this.checking = false;
    }
  }
}
