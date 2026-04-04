import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { doc, getDoc, setDoc } from '@angular/fire/firestore';
import { Firestore } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';


@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css',
  encapsulation: ViewEncapsulation.None
})
export class ProfileComponent {
  storeId: string = '';
  loading: boolean = false;

  /** Not stored in Firestore — used only to verify before saving `bankAccount`. */
  bankAccountConfirm: string = '';

  profile: any = {
    brandName: '',
    companyName: '',
    gstNo: '',
    email: '',
    contactNo: '',
    address: '',
    city: '',
    district: '',
    state: '',
    country: 'India',
    pincode: '',
    instagram: '',
    facebook: '',
    linkedin: '',
    youtube: '',
    whatsapp: '',
    bankName: '',
    bankAccount: '',
    bankIfsc: '',
    bankBranch: ''
  };

  storeMeta: any = {};

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;

    this.loadStoreMeta();
    this.loadProfile();
  }

  async loadStoreMeta() {
    const docRef = doc(this.firestore, `stores/${this.storeId}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      this.storeMeta = snap.data();
    }
  }

  async loadProfile() {
    this.loading = true;
    const docRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as any;
      this.profile = { ...this.profile, ...data };
      this.bankAccountConfirm = String(this.profile.bankAccount || '');
      
      // If state is not set but address contains state name, try to extract it
      if (!this.profile.state && this.profile.address) {
        const stateNames = [
          'Rajasthan', 'Maharashtra', 'Delhi', 'Uttar Pradesh', 'Tamil Nadu',
          'Karnataka', 'Gujarat', 'Punjab', 'Haryana', 'West Bengal',
          'Madhya Pradesh', 'Andhra Pradesh', 'Telangana', 'Odisha', 'Kerala',
          'Bihar', 'Assam', 'Jharkhand', 'Uttarakhand', 'Chhattisgarh',
          'Himachal Pradesh', 'Goa', 'Puducherry', 'Manipur', 'Meghalaya',
          'Mizoram', 'Nagaland', 'Tripura', 'Sikkim', 'Arunachal Pradesh',
          'Chandigarh', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep',
          'Andaman and Nicobar Islands', 'Dadra and Nagar Haveli and Daman and Diu'
        ];
        
        const addressUpper = this.profile.address.toUpperCase();
        for (const state of stateNames) {
          if (addressUpper.includes(state.toUpperCase())) {
            this.profile.state = state;
            break;
          }
        }
      }
    }
    this.loading = false;
  }

  async saveProfile() {
    if (!this.profile.email) {
      this.toast.show('Please fill Brand Name and Email.', 'error');
      return;
    }

    if (!this.profile.state) {
      this.toast.show('Please select State. This is required for GST calculation.', 'error');
      return;
    }

    const acct = String(this.profile.bankAccount || '').trim();
    const acct2 = String(this.bankAccountConfirm || '').trim();
    const anyBank =
      !!String(this.profile.bankName || '').trim() ||
      !!acct ||
      !!String(this.profile.bankIfsc || '').trim() ||
      !!String(this.profile.bankBranch || '').trim();
    if (anyBank) {
      if (!acct) {
        this.toast.show('Please enter Account Number when bank details are filled.', 'error');
        return;
      }
      if (acct !== acct2) {
        this.toast.show('Account number and Confirm Account Number must match.', 'error');
        return;
      }
    }

    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      const toSave = { ...this.profile };
      delete (toSave as any).bankAccountConfirm;
      await setDoc(docRef, toSave, { merge: true });
      this.bankAccountConfirm = String(toSave.bankAccount || '');
      this.toast.show('Profile updated successfully!', 'success');
    } catch (error) {
      console.error(error);
      this.toast.show('Error saving profile', 'error');
    } finally {
      this.loading = false;
    }
  }
}
