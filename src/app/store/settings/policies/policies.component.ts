import { Component, OnInit } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { FormsModule } from '@angular/forms';


@Component({
  selector: 'app-policies',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './policies.component.html',
  styleUrl: './policies.component.css'
})
export class PoliciesComponent {
  storeId: string = '';
  storeName: string = '';
  loading = false;

  policies = [
    {
      key: 'privacyPolicy',
      title: 'Privacy Policy',
      content: `At {{storeName}}, your privacy is important to us. We collect only essential information to process your order and never share it with third parties.`
    },
    {
      key: 'returnsRefunds',
      title: 'Returns & Refunds Policy',
      content: `If you're not satisfied with your purchase from {{storeName}}, you can request a return or refund within 7 days. Products must be unused and in original condition.`
    },
    {
      key: 'termsOfService',
      title: 'Terms of Service',
      content: `By accessing or using {{storeName}}, you agree to follow our terms. We reserve the right to modify or terminate services without notice.`
    },
    {
      key: 'shippingPolicy',
      title: 'Shipping Policy',
      content: `We ship orders within 2-5 business days from {{storeName}}. Delivery times may vary by region. You’ll receive tracking details via email.`
    }
  ];

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;

    const storeDoc = doc(this.firestore, `stores/${this.storeId}`);
    const storeSnap = await getDoc(storeDoc);
    if (storeSnap.exists()) {
      this.storeName = storeSnap.data()['name'];
    }

    const policyDoc = doc(this.firestore, `stores/${this.storeId}/settings/policies`);
    const policySnap = await getDoc(policyDoc);
    if (policySnap.exists()) {
      const saved = policySnap.data();
      this.policies.forEach(policy => {
        if (saved[policy.key]) policy.content = saved[policy.key];
      });
    }

    // Replace template variables
    this.policies = this.policies.map(p => ({
      ...p,
      content: p.content.replace(/{{storeName}}/g, this.storeName)
    }));
  }

  async savePolicies() {
    this.loading = true;
    const policyData: any = {};
    this.policies.forEach(p => {
      policyData[p.key] = p.content;
    });

    await setDoc(doc(this.firestore, `stores/${this.storeId}/settings/policies`), policyData, { merge: true });
    this.toast.show('Policies saved successfully.', 'success');
    this.loading = false;
  }
}
