import { Component, OnInit, ViewEncapsulation, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule, DatePipe } from '@angular/common';
import { AuthService } from '../services/auth.service';
import { Firestore, doc, getDoc, writeBatch, Timestamp } from '@angular/fire/firestore';
import { Auth, createUserWithEmailAndPassword, sendEmailVerification, signOut } from '@angular/fire/auth';
import { debounceTime, Subject } from 'rxjs';
import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, CommonModule, DatePipe],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class LoginComponent implements OnInit {

  /* ── UI state ─────────────────────────────────────────────── */
  email    = '';
  password = '';
  loading  = false;
  toastMsg  = '';
  toastType: 'error' | 'success' | 'info' = 'error';
  showPassword    = false;
  isSignupMode    = false;
  isForgotPasswordMode = false;
  forgotEmail     = '';

  /** Footer copyright year */
  readonly currentYear = new Date().getFullYear();

  /* ── Signup fields ──────────────────────────────────────────── */
  signupStore = {
    name:     '',
    slug:     '',
    type:     '',
    email:    '',
    phone:    '',
    password: ''
  };
  showSignupPassword = false;
  isCheckingSlug     = false;
  slugExists: boolean | null = null;
  private slugInput$ = new Subject<string>();

  /* ── Subscription info (read-only display) ──────────────────── */
  subscriptionPlan = '1 Year Free';
  startDate = new Date();
  endDate   = new Date(new Date().setFullYear(new Date().getFullYear() + 1));

  /* ── Injected services ──────────────────────────────────────── */
  firestore = inject(Firestore);
  auth      = inject(Auth);

  constructor(
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  /* ═══════════════════════════════════════════════════════════════
     LIFECYCLE
  ═══════════════════════════════════════════════════════════════ */
  ngOnInit(): void {
    this.slugInput$
      .pipe(debounceTime(400))
      .subscribe(slug => this.checkSlug(slug));

    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'store-inactive') {
      this.showToast(
        'Your store is inactive. Please contact your administrator.',
        'error',
        8000
      );
      this.router.navigate([], {
        relativeTo: this.route,
        replaceUrl: true,
        queryParams: {}
      });
    }
  }

  /* ═══════════════════════════════════════════════════════════════
     LOGIN
  ═══════════════════════════════════════════════════════════════ */
  login(): void {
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

        const userSnap = await getDoc(doc(this.firestore, 'Users', uid));
        const roleRaw  = userSnap.exists() ? userSnap.data()['userRole'] : null;
        const role     = typeof roleRaw === 'string' ? roleRaw.trim().toLowerCase() : null;
        const slug     = userSnap.exists() ? userSnap.data()['slug'] : null;

        if (role === 'admin') {
          this.router.navigate(['/admin']);

        } else if (role === 'sales-manager' || role === 'sales-associate') {
          this.router.navigate(['/admin/crm']);

        } else if (slug && typeof slug === 'string' && slug.length > 0) {
          const storeSnap   = await getDoc(doc(this.firestore, 'stores', slug));
          const storeStatus = storeSnap.exists()
            ? String(storeSnap.data()?.['status'] ?? '').trim().toLowerCase()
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
          this.showToast(
            'Invalid role configuration. Contact your administrator.',
            'error'
          );
        }

        this.loading = false;
      },
      error: (err: any) => {
        this.loading = false;
        const code = String(err?.code || '');
        let msg    = err?.message || 'Login failed';

        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          msg = 'Invalid email or password. Check for extra spaces and try again.';
        } else if (code === 'auth/too-many-requests') {
          msg = 'Too many attempts. Please try again later.';
        } else if (code === 'auth/user-disabled') {
          msg = 'This account has been disabled.';
        }

        this.showToast(msg, 'error');
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════
     SIGNUP
  ═══════════════════════════════════════════════════════════════ */
  async signup(): Promise<void> {
    const { name, slug, type, email, phone, password } = this.signupStore;

    if (!name || !slug || !type || !email || !phone || !password) {
      this.showToast('Please fill all required fields', 'error');
      return;
    }
    if (password.length < 6) {
      this.showToast('Password must be at least 6 characters', 'error');
      return;
    }
    if (this.slugExists) {
      this.showToast('Store slug already taken. Please wait for auto-generation.', 'error');
      return;
    }

    try {
      this.loading = true;

      /* Use a secondary Firebase app so the signed-in admin is not displaced */
      const secondaryApp: FirebaseApp = initializeApp(
        environment.firebaseConfig,
        `SecondaryApp_${Date.now()}`
      );
      const secondaryAuth = getAuth(secondaryApp);

      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      await sendEmailVerification(cred.user);
      await secondaryAuth.signOut();
      (secondaryApp as any).delete?.();

      /* Firestore batch write */
      const storeRef = doc(this.firestore, 'stores', slug);
      const userRef  = doc(this.firestore, 'Users', cred.user.uid);

      const batch = writeBatch(this.firestore);

      batch.set(storeRef, {
        name,
        slug,
        type,
        email,
        phone,
        status:             'inactive',
        ownerUid:           cred.user.uid,
        createdAt:          Timestamp.fromDate(this.startDate),
        validUpto:          Timestamp.fromDate(this.endDate),
        subscriptionPlan:   this.subscriptionPlan,
        verificationStatus: 'unverified'
      });

      batch.set(userRef, {
        uid:       cred.user.uid,
        email,
        phone,
        userRole:  'store-admin',
        slug,
        createdAt: Timestamp.now()
      });

      batch.set(doc(storeRef, 'settings/general'), {
        currency:  'INR',
        theme:     'default',
        createdAt: Timestamp.now()
      });

      batch.set(doc(storeRef, 'catalog/default'), {
        title:     'Default Catalog',
        createdAt: Timestamp.now()
      });

      await batch.commit();

      this.showToast(
        'Account created! Please check your email to verify your address.',
        'success',
        6000
      );
      this.resetSignupForm();
      setTimeout(() => { this.isSignupMode = false; }, 2200);

    } catch (err: any) {
      console.error('signup error:', err);
      let msg = 'Signup failed. Please try again.';
      if (err.code === 'auth/email-already-in-use') {
        msg = 'This email is already registered. Please use a different address.';
      } else if (err.message) {
        msg = err.message;
      }
      this.showToast(msg, 'error');
    } finally {
      this.loading = false;
    }
  }

  /* ═══════════════════════════════════════════════════════════════
     SLUG HELPERS
  ═══════════════════════════════════════════════════════════════ */
  autoGenerateSlug(): void {
    if (!this.signupStore.slug && this.signupStore.name) {
      const base = this.signupStore.name
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9\-]/g, '');
      this.signupStore.slug = `${base}-${Math.floor(Math.random() * 1000)}`;
      this.checkSlug(this.signupStore.slug);
    }
  }

  onSlugInput(value: string): void {
    this.slugInput$.next(value);
  }

  async checkSlug(slug: string): Promise<void> {
    if (!slug) {
      this.slugExists     = null;
      this.isCheckingSlug = false;
      return;
    }
    this.isCheckingSlug = true;
    const snap = await getDoc(doc(this.firestore, 'stores', slug));
    this.slugExists     = snap.exists();
    this.isCheckingSlug = false;
  }

  isSignupFormValid(): boolean {
    const { name, slug, type, email, phone, password } = this.signupStore;
    return !!(
      name && slug && type && email && phone &&
      password && password.length >= 6 &&
      !this.slugExists
    );
  }

  resetSignupForm(): void {
    this.signupStore       = { name: '', slug: '', type: '', email: '', phone: '', password: '' };
    this.slugExists        = null;
    this.showSignupPassword = false;
  }

  /* ═══════════════════════════════════════════════════════════════
     FORGOT PASSWORD
  ═══════════════════════════════════════════════════════════════ */
  openForgotPassword(): void {
    this.isSignupMode         = false;
    this.isForgotPasswordMode = true;
    this.toastMsg             = '';
    this.forgotEmail          = (this.email || '').trim();
    this.resetSignupForm();
  }

  closeForgotPassword(): void {
    this.isForgotPasswordMode = false;
    this.forgotEmail          = '';
  }

  sendPasswordReset(): void {
    const addr = (this.forgotEmail || this.email).trim().toLowerCase();

    if (!addr) {
      this.showToast('Please enter your email address.', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      this.showToast('Please enter a valid email address.', 'error');
      return;
    }

    this.loading = true;
    this.authService.sendPasswordResetEmail(addr).subscribe({
      next: () => {
        this.loading = false;
        this.showToast(
          'Reset link sent — check your inbox and spam folder.',
          'success',
          9000
        );
        this.closeForgotPassword();
      },
      error: (err: any) => {
        this.loading = false;
        const code   = String(err?.code || '');

        if (code === 'auth/user-not-found') {
          this.showToast(
            err?.message || 'Email not registered. Check the address or contact your administrator.',
            'error',
            8000
          );
        } else if (code === 'auth/no-email-password-provider') {
          this.showToast(
            err?.message || 'This account uses Google or another sign-in method.',
            'error',
            8000
          );
        } else if (code === 'auth/invalid-email') {
          this.showToast('Invalid email address.', 'error');
        } else if (code === 'auth/too-many-requests') {
          this.showToast('Too many attempts. Please try again later.', 'error');
        } else {
          console.error('sendPasswordReset:', err);
          this.showToast(err?.message || 'Could not send reset email.', 'error');
        }
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════
     MODE SWITCHES
  ═══════════════════════════════════════════════════════════════ */
  switchToLogin(): void {
    this.isSignupMode         = false;
    this.isForgotPasswordMode = false;
    this.toastMsg             = '';
    this.resetSignupForm();
  }

  switchToSignup(): void {
    this.isSignupMode         = true;
    this.isForgotPasswordMode = false;
    this.toastMsg             = '';
    this.email    = '';
    this.password = '';
  }

  /* ═══════════════════════════════════════════════════════════════
     TOGGLES
  ═══════════════════════════════════════════════════════════════ */
  togglePassword():       void { this.showPassword       = !this.showPassword; }
  toggleSignupPassword(): void { this.showSignupPassword = !this.showSignupPassword; }

  /* ═══════════════════════════════════════════════════════════════
     TOAST
  ═══════════════════════════════════════════════════════════════ */
  private showToast(
    msg:      string,
    type:     'error' | 'success' | 'info' = 'error',
    duration: number = 4000
  ): void {
    this.toastMsg  = msg;
    this.toastType = type;
    setTimeout(() => { this.toastMsg = ''; }, duration);
  }
}