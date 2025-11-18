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

  profile: any = {
    brandName: '',
    companyName: '',
    gstNo: '',
    email: '',
    contactNo: '',
    address: '',
    instagram: '',
    facebook: '',
    linkedin: '',
    youtube: '',
    whatsapp: ''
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
      this.profile = { ...this.profile, ...(snap.data() as any) };
    }
    this.loading = false;
  }

  async saveProfile() {
    if (!this.profile.email) {
      this.toast.show('Please fill Brand Name and Email.', 'error');
      return;
    }

    this.loading = true;
    try {
      const docRef = doc(this.firestore, `stores/${this.storeId}/settings/profile`);
      await setDoc(docRef, this.profile, { merge: true });
      this.toast.show('Profile updated successfully!', 'success');
    } catch (error) {
      console.error(error);
      this.toast.show('Error saving profile', 'error');
    } finally {
      this.loading = false;
    }
  }
}
