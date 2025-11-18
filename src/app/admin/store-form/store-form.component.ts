import { Component, OnInit, inject } from '@angular/core';
import { Firestore, doc, writeBatch, getDoc, updateDoc, Timestamp } from '@angular/fire/firestore';
import { Auth, createUserWithEmailAndPassword, sendEmailVerification, reload } from '@angular/fire/auth';
import { debounceTime, Subject } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../services/toast.service';


import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth} from 'firebase/auth';


const firebaseConfig = {
  apiKey: "AIzaSyCYBjqkrgoJsRB9SBsBIU-55fkIJEmpOf8",
  authDomain: "quicklog-f7374.firebaseapp.com",
  projectId: "quicklog-f7374",
  storageBucket: "quicklog-f7374.firebasestorage.app",
  messagingSenderId: "744606274496",
  appId: "1:744606274496:web:ce11fc6d7b7bc885d1ae25",
  measurementId: "G-1XBJ9HZRYP"
};



@Component({
  selector: 'app-store-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './store-form.component.html',
  styleUrl: './store-form.component.css'
})
export class StoreFormComponent {
  firestore = inject(Firestore);
  auth = inject(Auth);
  toast = inject(ToastService);

  isCheckingSlug: boolean = false;
  isCreating: boolean = false;
  showResend: boolean = false;
  createdUserEmail: string = '';
  createdSlug: string = '';
  createdUid: string = '';

  store = {
    name: '',
    slug: '',
    email: '',
    phone: '',
    password: '',
    type: '',
    status: 'inactive'
  };

  storeTypes = ['Manufacturer', 'Wholesaler', 'Retailer'];
  createdDate = new Date();
  validUpto = new Date(new Date().setFullYear(new Date().getFullYear() + 1));

  slugExists: boolean | null = null;
  private slugInput$ = new Subject<string>();

  ngOnInit(): void {
    this.slugInput$.pipe(debounceTime(400)).subscribe(slug => this.checkSlug(slug));
  }

  autoGenerateSlug() {
    if (!this.store.slug && this.store.name) {
      this.store.slug = this.store.name
        .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '')
        + '-' + Math.floor(Math.random() * 1000);
    }
  }

  onSlugInput(value: string) {
    this.slugInput$.next(value);
  }

  async createStore() {
    try {
      this.isCreating = true;
  
      // 1. Initialize secondary Firebase app to avoid logging out admin
      const secondaryApp: FirebaseApp = initializeApp(firebaseConfig, 'SecondaryApp');
      const secondaryAuth = getAuth(secondaryApp);
  
      // 2. Create user
      const cred = await createUserWithEmailAndPassword(secondaryAuth, this.store.email, this.store.password);
  
      // 3. Send email verification
      await sendEmailVerification(cred.user);
  
      // 4. Sign out from secondary auth and cleanup
      await secondaryAuth.signOut();
      (secondaryApp as any).delete?.(); // Safe TypeScript-compatible cleanup
  
      // 5. Save created user info
      this.createdUserEmail = this.store.email;
      this.createdSlug = this.store.slug;
      this.createdUid = cred.user.uid;
      this.showResend = true;
  
      // 6. Firestore references
      const storeRef = doc(this.firestore, 'stores', this.store.slug);
      const userRef = doc(this.firestore, 'Users', cred.user.uid);
  
      // 7. Prepare data
      const storeData = {
        name: this.store.name,
        slug: this.store.slug,
        type: this.store.type,
        email: this.store.email,
        phone: this.store.phone,
        status: this.store.status,
        ownerUid: cred.user.uid,
        createdAt: Timestamp.fromDate(this.createdDate),
        validUpto: Timestamp.fromDate(this.validUpto),
        subscriptionPlan: '1-Year Plan',
        verificationStatus: 'unverified'
      };
  
      const userData = {
        uid: cred.user.uid,
        email: this.store.email,
        phone: this.store.phone,
        userRole: 'store-admin',
        slug: this.store.slug,
        createdAt: Timestamp.now()
      };
  
      // 8. Batched Firestore writes
      const batch = writeBatch(this.firestore);
      batch.set(storeRef, storeData);
      batch.set(userRef, userData);
      batch.set(doc(storeRef, 'settings/general'), {
        currency: 'INR',
        theme: 'default',
        createdAt: Timestamp.now()
      });
      batch.set(doc(storeRef, 'catalog/default'), {
        title: 'Default Catalog',
        createdAt: Timestamp.now()
      });
  
      await batch.commit();
  
      // 9. Show toast and reset
      this.toast.show('Store created and verification email sent', 'success');
      this.resetForm();
  
    } catch (err) {
      console.error(err);
      this.toast.show('Store creation failed', 'error');
    } finally {
      this.isCreating = false;
    }
  }


  async checkVerificationStatus() {
    const user = this.auth.currentUser;
    if (user) {
      await reload(user);
      if (user.emailVerified) {
        const storeRef = doc(this.firestore, 'stores', this.createdSlug);
        await updateDoc(storeRef, { verificationStatus: 'verified' });
        this.toast.show('Email verified. Store updated.', 'success');
      } else {
        this.toast.show('Email not verified yet.', 'info');
      }
    }
  }

  async resendVerification() {
    try {
      const user = this.auth.currentUser;
      if (user) {
        await sendEmailVerification(user);
        this.toast.show('Verification email resent', 'success');
      }
    } catch (error) {
      console.error(error);
      this.toast.show('Failed to resend email', 'error');
    }
  }

  resetForm() {
    this.store = {
      name: '',
      slug: '',
      email: '',
      phone: '',
      password: '',
      type: '',
      status: 'active'
    };
    this.slugExists = null;
    this.showResend = false;
    this.createdUserEmail = '';
    this.createdSlug = '';
    this.createdUid = '';
  }

  async checkSlug(slug: string) {
    if (slug != '') {
      this.isCheckingSlug = true;
      const ref = doc(this.firestore, 'stores', slug);
      const snap = await getDoc(ref);
      this.slugExists = snap.exists();
      this.isCheckingSlug = false;
    } else {
      this.slugExists = null;
      this.isCheckingSlug = false;
    }
  }
}
