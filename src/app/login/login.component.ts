import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule, DatePipe } from '@angular/common';
import { AuthService } from '../services/auth.service';
import { Firestore, doc, getDoc, writeBatch, Timestamp } from '@angular/fire/firestore';
import { Auth, createUserWithEmailAndPassword, sendEmailVerification, signOut } from '@angular/fire/auth';
import { debounceTime, Subject } from 'rxjs';
import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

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
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, CommonModule, DatePipe],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent implements OnInit {
  // Login fields
  email = '';
  password = '';
  loading = false;
  toastMsg = '';
  toastType: 'error' | 'success' | 'info' = 'error';
  showPassword = false;
  isSignupMode = false;
  /** Forgot-password step: email-only form */
  isForgotPasswordMode = false;
  forgotEmail = '';

  // Signup fields
  signupStore = {
    name: '',
    slug: '',
    type: '',
    email: '',
    phone: '',
    password: ''
  };
  showSignupPassword = false;
  isCheckingSlug = false;
  slugExists: boolean | null = null;
  private slugInput$ = new Subject<string>();

  // Subscription info (read-only)
  subscriptionPlan = '1 Year Free';
  startDate = new Date();
  endDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));

  firestore = inject(Firestore);
  auth = inject(Auth);

  constructor(
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.slugInput$.pipe(debounceTime(400)).subscribe(slug => this.checkSlug(slug));
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'store-inactive') {
      this.showToast(
        'Your store is inactive. Please contact your administrator.',
        'error',
        8000
      );
      this.router.navigate([], { relativeTo: this.route, replaceUrl: true, queryParams: {} });
    }
  }

  login() {
    const email = this.email.trim().toLowerCase();
    if (!email || !this.password) {
      this.showToast('Please fill all fields', 'error');
      return;
    }

    this.loading = true;
    this.authService.login(email, this.password).subscribe({
      next: async (credential) => {
        const uid = credential.user.uid;
        localStorage.setItem('token', 'true');
        localStorage.setItem('uid', uid);

        const userRef = doc(this.firestore, 'Users', uid);
        const snap = await getDoc(userRef);
        const roleRaw = snap.exists() ? snap.data()['userRole'] : null;
        const role =
          typeof roleRaw === 'string' ? roleRaw.trim().toLowerCase() : null;
        const slug = snap.exists() ? snap.data()['slug'] : null;

        if (role === 'admin') {
          this.router.navigate(['/admin']);
        } else if (role === 'sales-manager' || role === 'sales-associate') {
          this.router.navigate(['/admin/crm']);
        } else if (slug && typeof slug === 'string' && slug.length > 0) {
          const storeRef = doc(this.firestore, 'stores', slug);
          const storeSnap = await getDoc(storeRef);
          const storeStatus = storeSnap.exists()
            ? String(storeSnap.data()?.['status'] ?? '')
                .trim()
                .toLowerCase()
            : '';
          if (storeStatus !== 'active') {
            await signOut(this.auth);
            localStorage.removeItem('token');
            localStorage.removeItem('uid');
            this.showToast(
              'Your store is inactive. Please contact your administrator.',
              'error',
              8000
            );
            this.loading = false;
            return;
          }
          this.router.navigate([`/stores/${slug}`]);
        } else {
          await signOut(this.auth);
          localStorage.removeItem('token');
          localStorage.removeItem('uid');
          this.showToast('Invalid role configuration. Contact your administrator.', 'error');
        }

        this.loading = false;
      },
      error: (err: any) => {
        this.loading = false;
        const code = String(err?.code || '');
        let msg = err?.message || 'Login failed';
        if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
          msg = 'Invalid email or password. If you use a store email, check for extra spaces and try again.';
        } else if (code === 'auth/too-many-requests') {
          msg = 'Too many attempts. Try again later.';
        } else if (code === 'auth/user-disabled') {
          msg = 'This account has been disabled.';
        }
        this.showToast(msg, 'error');
      }
    });
  }

  async signup() {
    // Validate required fields
    if (!this.signupStore.name || !this.signupStore.type || !this.signupStore.email || 
        !this.signupStore.phone || !this.signupStore.password || !this.signupStore.slug) {
      this.showToast('Please fill all required fields', 'error');
      return;
    }

    if (this.signupStore.password.length < 6) {
      this.showToast('Password must be at least 6 characters', 'error');
      return;
    }

    if (this.slugExists) {
      this.showToast('Store slug already exists. Please wait for auto-generation.', 'error');
      return;
    }

    try {
      this.loading = true;

      // 1. Initialize secondary Firebase app to avoid logging out admin
      const secondaryApp: FirebaseApp = initializeApp(firebaseConfig, 'SecondaryApp');
      const secondaryAuth = getAuth(secondaryApp);

      // 2. Create user
      const cred = await createUserWithEmailAndPassword(secondaryAuth, this.signupStore.email, this.signupStore.password);

      // 3. Send email verification
      await sendEmailVerification(cred.user);

      // 4. Sign out from secondary auth and cleanup
      await secondaryAuth.signOut();
      (secondaryApp as any).delete?.(); // Safe TypeScript-compatible cleanup

      // 5. Firestore references
      const storeRef = doc(this.firestore, 'stores', this.signupStore.slug);
      const userRef = doc(this.firestore, 'Users', cred.user.uid);

      // 6. Prepare data - Status always inactive for signup
      const storeData = {
        name: this.signupStore.name,
        slug: this.signupStore.slug,
        type: this.signupStore.type,
        email: this.signupStore.email,
        phone: this.signupStore.phone,
        status: 'inactive', // Always inactive for signup
        ownerUid: cred.user.uid,
        createdAt: Timestamp.fromDate(this.startDate),
        validUpto: Timestamp.fromDate(this.endDate),
        subscriptionPlan: this.subscriptionPlan,
        verificationStatus: 'unverified'
      };

      const userData = {
        uid: cred.user.uid,
        email: this.signupStore.email,
        phone: this.signupStore.phone,
        userRole: 'store-admin',
        slug: this.signupStore.slug,
        createdAt: Timestamp.now()
      };

      // 7. Batched Firestore writes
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

      // 8. Show success message
      this.showToast('Account created successfully! Please check your email for verification.', 'success');
      
      // 9. Reset form
      this.resetSignupForm();

      // 10. Switch to login mode after a delay
      setTimeout(() => {
        this.isSignupMode = false;
      }, 2000);

    } catch (err: any) {
      console.error(err);
      let errorMsg = 'Signup failed';
      if (err.code === 'auth/email-already-in-use') {
        errorMsg = 'Email is already registered. Please use a different email.';
      } else if (err.message) {
        errorMsg = err.message;
      }
      this.showToast(errorMsg, 'error');
    } finally {
      this.loading = false;
    }
  }

  autoGenerateSlug() {
    if (!this.signupStore.slug && this.signupStore.name) {
      this.signupStore.slug = this.signupStore.name
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9\-]/g, '')
        + '-' + Math.floor(Math.random() * 1000);
      this.checkSlug(this.signupStore.slug);
    }
  }

  onSlugInput(value: string) {
    this.slugInput$.next(value);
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

  isSignupFormValid(): boolean {
    return !!(
      this.signupStore.name &&
      this.signupStore.slug &&
      this.signupStore.type &&
      this.signupStore.email &&
      this.signupStore.phone &&
      this.signupStore.password &&
      this.signupStore.password.length >= 6 &&
      !this.slugExists
    );
  }

  resetSignupForm() {
    this.signupStore = {
      name: '',
      slug: '',
      type: '',
      email: '',
      phone: '',
      password: ''
    };
    this.slugExists = null;
    this.showSignupPassword = false;
  }

  switchToLogin() {
    this.isSignupMode = false;
    this.isForgotPasswordMode = false;
    this.toastMsg = '';
    this.resetSignupForm();
  }

  switchToSignup() {
    this.isSignupMode = true;
    this.isForgotPasswordMode = false;
    this.toastMsg = '';
    this.email = '';
    this.password = '';
  }

  openForgotPassword(): void {
    this.isSignupMode = false;
    this.isForgotPasswordMode = true;
    this.toastMsg = '';
    this.forgotEmail = (this.email || '').trim();
    this.resetSignupForm();
  }

  closeForgotPassword(): void {
    this.isForgotPasswordMode = false;
    this.forgotEmail = '';
  }

  sendPasswordReset(): void {
    const addr = (this.forgotEmail || this.email).trim().toLowerCase();
    if (!addr) {
      this.showToast('Please enter your email address.', 'error');
      return;
    }
    const basicEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr);
    if (!basicEmailOk) {
      this.showToast('Please enter a valid email address.', 'error');
      return;
    }

    this.loading = true;
    this.authService.sendPasswordResetEmail(addr).subscribe({
      next: () => {
        this.loading = false;
        this.showToast(
          'Password reset link sent. Check your inbox and spam folder.',
          'success',
          9000
        );
        this.closeForgotPassword();
      },
      error: (err: any) => {
        this.loading = false;
        const code = String(err?.code || '');
        if (code === 'auth/user-not-found') {
          this.showToast(
            err?.message ||
              'This email is not registered. Use the correct address or contact your administrator.',
            'error',
            8000
          );
        } else if (code === 'auth/no-email-password-provider') {
          this.showToast(
            err?.message ||
              'This email uses Google or another sign-in method. Sign in that way, or contact support.',
            'error',
            8000
          );
        } else if (code === 'auth/invalid-email') {
          this.showToast('Invalid email address.', 'error');
        } else if (code === 'auth/too-many-requests') {
          this.showToast('Too many attempts. Please try again later.', 'error');
        } else if (
          code === 'auth/unauthorized-continue-uri' ||
          code === 'auth/invalid-continue-uri'
        ) {
          this.showToast(
            'This app URL is not allowed for reset links. Add it in Firebase → Authentication → Authorized domains.',
            'error',
            12000
          );
        } else {
          console.error('sendPasswordReset', err);
          this.showToast(
            err?.message || 'Could not send reset email. Please try again.',
            'error'
          );
        }
      }
    });
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  toggleSignupPassword() {
    this.showSignupPassword = !this.showSignupPassword;
  }

  private showToast(msg: string, type: 'error' | 'success' | 'info' = 'error', duration = 3000) {
    this.toastMsg = msg;
    this.toastType = type;
    setTimeout(() => {
      this.toastMsg = '';
    }, duration);
  }
}
