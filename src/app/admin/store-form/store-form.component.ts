import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { Firestore, doc, writeBatch, getDoc, updateDoc, Timestamp, setDoc } from '@angular/fire/firestore';
import { Auth, createUserWithEmailAndPassword, sendEmailVerification, reload } from '@angular/fire/auth';
import { debounceTime, Subject, Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../services/toast.service';
import { PlanService } from '../../services/plan.service';
import { AuthService } from '../../services/auth.service';
import { PlanInvoiceService } from '../../services/plan-invoice.service';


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
export class StoreFormComponent implements OnInit, OnDestroy {
  firestore = inject(Firestore);
  auth = inject(Auth);
  toast = inject(ToastService);
  planService = inject(PlanService);
  authService = inject(AuthService);
  planInvoiceService = inject(PlanInvoiceService);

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
  validUpto = new Date();

  // Plan assignment
  planAssignment = {
    moduleType: 'retailer' as 'retailer' | 'wholesaler' | 'manufacturer',
    plan: 'starter' as 'free-trial' | 'starter' | 'classic' | 'pro',
    period: 1 as 1 | 2 | 3
  };

  // Theme selection
  selectedTheme: 'classic' | 'modern' | 'minimal' = 'classic';
  availableThemes = [
    { id: 'classic', name: 'Classic', description: 'Traditional e-commerce layout with standard header and footer' },
    { id: 'modern', name: 'Modern', description: 'Contemporary full-width design with top navigation' },
    { id: 'minimal', name: 'Minimal', description: 'Clean, minimal design with centered content' }
  ];

  plans = [
    { value: 'free-trial', label: 'Free Trial' },
    { value: 'starter', label: 'Starter' },
    { value: 'classic', label: 'Classic' },
    { value: 'pro', label: 'Pro' }
  ];

  periods = [1, 2, 3];

  // Pricing data
  pricingData: Record<string, { starter: number; classic: number; pro: number }> = {
    retailer: { starter: 9999, classic: 14999, pro: 18999 },
    wholesaler: { starter: 9999, classic: 18999, pro: 50999 },
    manufacturer: { starter: 9999, classic: 28999, pro: 65999 }
  };

  periodDiscounts: Record<number, number> = {
    1: 0,
    2: 0.15,
    3: 0.30
  };

  slugExists: boolean | null = null;
  private slugInput$ = new Subject<string>();
  private slugSub?: Subscription;

  ngOnInit(): void {
    this.slugSub = this.slugInput$.pipe(debounceTime(400)).subscribe(slug => this.checkSlug(slug));
    // Initialize validity date based on default period
    this.updateValidityDate();
  }

  ngOnDestroy(): void {
    this.slugSub?.unsubscribe();
    this.slugInput$.complete();
  }

  onStoreTypeChange() {
    // Map store type to module type
    const typeLower = this.store.type.toLowerCase();
    if (typeLower.includes('retail')) {
      this.planAssignment.moduleType = 'retailer';
    } else if (typeLower.includes('wholesale')) {
      this.planAssignment.moduleType = 'wholesaler';
    } else if (typeLower.includes('manufactur')) {
      this.planAssignment.moduleType = 'manufacturer';
    }
    this.updateValidityDate();
  }

  onPlanChange() {
    this.updateValidityDate();
  }

  updateValidityDate() {
    try {
      // Free trial has no time limit - set to a far future date (e.g., 100 years)
      if (this.planAssignment.plan === 'free-trial') {
        const farFutureDate = new Date();
        farFutureDate.setFullYear(farFutureDate.getFullYear() + 100);
        farFutureDate.setHours(23, 59, 59, 999);
        this.validUpto = farFutureDate;
        return;
      }

      // Ensure createdDate is a valid Date object
      if (!(this.createdDate instanceof Date) || isNaN(this.createdDate.getTime())) {
        this.createdDate = new Date();
      }
      
      // Get base date components as numbers
      const baseDate = new Date(this.createdDate);
      const baseYear = Number(baseDate.getFullYear());
      const baseMonth = Number(baseDate.getMonth());
      const baseDay = Number(baseDate.getDate());
      const yearsToAdd = Number(this.planAssignment.period);
      
      // Calculate new year as a number
      const newYear = baseYear + yearsToAdd;
      
      // Validate the calculation
      if (isNaN(newYear) || newYear < 1900 || newYear > 2100) {
        throw new Error(`Invalid year calculated: ${newYear}`);
      }
      
      // Create new date using constructor with explicit numbers
      const newDate = new Date(newYear, baseMonth, baseDay);
      
      // Validate the created date
      if (isNaN(newDate.getTime())) {
        throw new Error('Invalid date created');
      }
      
      // Set to end of day for the validity date
      newDate.setHours(23, 59, 59, 999);
      
      // Assign the validated date
      this.validUpto = newDate;
      
    } catch (error) {
      console.error('Error updating validity date:', error);
      // Fallback: set to period years from current date
      const fallbackDate = new Date();
      const fallbackYear = Number(fallbackDate.getFullYear());
      const fallbackYears = Number(this.planAssignment.period);
      fallbackDate.setFullYear(fallbackYear + fallbackYears);
      this.validUpto = fallbackDate;
    }
  }

  getBasePrice(): number {
    // Free trial has no price
    if (this.planAssignment.plan === 'free-trial') {
      return 0;
    }
    const module = this.planAssignment.moduleType;
    const plan = this.planAssignment.plan;
    return this.pricingData[module]?.[plan] || 0;
  }

  getPeriodPrice(): number {
    // Free trial has no price
    if (this.planAssignment.plan === 'free-trial') {
      return 0;
    }
    const basePrice = this.getBasePrice();
    const years = this.planAssignment.period;
    const discount = this.periodDiscounts[years] || 0;
    const totalPrice = basePrice * years;
    return totalPrice * (1 - discount);
  }

  getDiscountPercent(): number {
    return (this.periodDiscounts[this.planAssignment.period] || 0) * 100;
  }

  formatPrice(price: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(price);
  }

  getPlanPrice(plan: string): number {
    // Free trial has no price
    if (plan === 'free-trial') {
      return 0;
    }
    const module = this.planAssignment.moduleType;
    return this.pricingData[module]?.[plan as keyof typeof this.pricingData[typeof module]] || 0;
  }

  selectPlan(planValue: string) {
    this.planAssignment.plan = planValue as 'free-trial' | 'starter' | 'classic' | 'pro';
    this.onPlanChange();
  }

  selectTheme(themeId: string) {
    this.selectedTheme = themeId as 'classic' | 'modern' | 'minimal';
  }

  getFormattedValidityDate(): string {
    // Free trial has no expiry date
    if (this.planAssignment.plan === 'free-trial') {
      return 'No Expiry (Free Trial)';
    }
    
    if (!this.validUpto || !(this.validUpto instanceof Date)) {
      this.updateValidityDate();
    }
    
    if (!this.validUpto || !(this.validUpto instanceof Date) || isNaN(this.validUpto.getTime())) {
      return 'Calculating...';
    }
    
    try {
      const date = new Date(this.validUpto);
      if (isNaN(date.getTime())) {
        return 'Invalid date';
      }
      
      // Format manually to avoid any pipe issues
      const year = date.getFullYear();
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = monthNames[date.getMonth()];
      const day = date.getDate();
      
      return `${month} ${day}, ${year}`;
    } catch (error) {
      console.error('Error formatting validity date:', error);
      return 'Invalid date';
    }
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

      const emailNorm = (this.store.email || '').trim().toLowerCase();
      if (!emailNorm) {
        this.toast.show('Store email is required', 'error');
        this.isCreating = false;
        return;
      }
  
      // 1. Initialize secondary Firebase app to avoid logging out admin
      const secondaryApp: FirebaseApp = initializeApp(firebaseConfig, 'SecondaryApp');
      const secondaryAuth = getAuth(secondaryApp);
  
      // 2. Create user (lowercase email so forgot-password + Auth match)
      const cred = await createUserWithEmailAndPassword(secondaryAuth, emailNorm, this.store.password);
  
      // 3. Send email verification
      await sendEmailVerification(cred.user);
  
      // 4. Sign out from secondary auth and cleanup
      await secondaryAuth.signOut();
      (secondaryApp as any).delete?.(); // Safe TypeScript-compatible cleanup
  
      // 5. Save created user info
      this.createdUserEmail = emailNorm;
      this.createdSlug = this.store.slug;
      this.createdUid = cred.user.uid;
      this.showResend = true;
  
      // 6. Firestore references
      const storeRef = doc(this.firestore, 'stores', this.store.slug);
      const userRef = doc(this.firestore, 'Users', cred.user.uid);
  
      // Calculate validity date based on plan period
      this.updateValidityDate();
      const validityTimestamp = Timestamp.fromDate(this.validUpto);

      // Get plan restrictions
      const restrictions = this.planService.getPlanRestrictions(
        this.planAssignment.moduleType,
        this.planAssignment.plan
      );

      // Format subscription plan name
      let subscriptionPlanName = '';
      if (this.planAssignment.plan === 'free-trial') {
        subscriptionPlanName = 'Free Trial Plan';
      } else {
        subscriptionPlanName = `${this.planAssignment.period}-Year ${this.planAssignment.plan.charAt(0).toUpperCase() + this.planAssignment.plan.slice(1)} Plan`;
      }

      // 7. Prepare data
      const storeData = {
        name: this.store.name,
        slug: this.store.slug,
        type: this.store.type,
        email: emailNorm,
        phone: this.store.phone,
        status: this.store.status,
        ownerUid: cred.user.uid,
        createdAt: Timestamp.fromDate(this.createdDate),
        validUpto: validityTimestamp,
        subscriptionPlan: subscriptionPlanName,
        verificationStatus: 'unverified',
        theme: this.selectedTheme, // Add theme to store data
        planDetails: {
          moduleType: this.planAssignment.moduleType,
          plan: this.planAssignment.plan,
          period: this.planAssignment.plan === 'free-trial' ? 0 : this.planAssignment.period,
          restrictions: {
            maxProducts: restrictions.maxProducts,
            maxUsers: restrictions.maxUsers
          }
        }
      };
  
      const userData = {
        uid: cred.user.uid,
        email: emailNorm,
        phone: this.store.phone,
        userRole: 'store-admin',
        slug: this.store.slug,
        createdAt: Timestamp.now()
      };
  
      // Get current user ID for plan assignment
      const currentUserId = await this.authService.getCurrentUserId();

      // 8. Batched Firestore writes
      const batch = writeBatch(this.firestore);
      batch.set(storeRef, storeData);
      batch.set(userRef, userData);
      batch.set(doc(storeRef, 'settings/general'), {
        currency: 'INR',
        theme: 'default',
        createdAt: Timestamp.now()
      });
      // Save theme
      batch.set(doc(storeRef, 'settings/theme'), {
        theme: this.selectedTheme,
        updatedAt: Timestamp.now(),
        updatedBy: currentUserId,
        updatedByRole: 'super-admin'
      });
      batch.set(doc(storeRef, 'catalog/default'), {
        title: 'Default Catalog',
        createdAt: Timestamp.now()
      });
      
      await batch.commit();

      // 9. Save plan assignment
      const planRef = doc(this.firestore, `stores/${this.store.slug}/settings/plan`);
      const planData = {
        moduleType: this.planAssignment.moduleType,
        plan: this.planAssignment.plan,
        period: this.planAssignment.plan === 'free-trial' ? 0 : this.planAssignment.period,
        validityDate: validityTimestamp,
        restrictions: {
          maxProducts: restrictions.maxProducts,
          maxUsers: restrictions.maxUsers
        },
        assignedBy: currentUserId,
        assignedAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      };
      await setDoc(planRef, planData);

      // 10. Create plan change log
      const logsRef = doc(this.firestore, `stores/${this.store.slug}/planChangeLogs/initial`);
      await setDoc(logsRef, {
        storeId: this.store.slug,
        newPlan: this.planAssignment.plan,
        newModuleType: this.planAssignment.moduleType,
        newPeriod: this.planAssignment.plan === 'free-trial' ? 0 : this.planAssignment.period,
        newValidity: validityTimestamp,
        changedBy: currentUserId,
        changedAt: Timestamp.now(),
        reason: 'Initial plan assignment during store creation'
      });
  
      // 11. Generate and download invoice
      try {
        await this.generatePlanInvoice();
      } catch (invoiceError) {
        console.error('Error generating invoice:', invoiceError);
        // Don't block store creation if invoice fails
      }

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
    this.planAssignment = {
      moduleType: 'retailer',
      plan: 'starter',
      period: 1
    };
    this.selectedTheme = 'classic';
    this.createdDate = new Date();
    this.validUpto = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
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

  async generatePlanInvoice() {
    const invoiceNumber = this.planInvoiceService.generateInvoiceNumber();
    const basePrice = this.getBasePrice();
    const totalAmount = this.getPeriodPrice();
    const discountAmount = basePrice * (this.planAssignment.period || 1) - totalAmount;

    const invoiceData = {
      invoiceNumber: invoiceNumber,
      date: this.createdDate,
      store: {
        name: this.store.name,
        slug: this.store.slug,
        email: this.store.email,
        phone: this.store.phone,
        address: '',
        gstin: ''
      },
      plan: {
        name: this.planAssignment.plan === 'free-trial' ? 'Free Trial' : this.planAssignment.plan.charAt(0).toUpperCase() + this.planAssignment.plan.slice(1),
        moduleType: this.planAssignment.moduleType,
        period: this.planAssignment.plan === 'free-trial' ? 0 : this.planAssignment.period,
        basePrice: basePrice,
        discountPercent: this.getDiscountPercent(),
        discountAmount: discountAmount > 0 ? discountAmount : 0,
        totalAmount: totalAmount,
        validityDate: this.validUpto
      }
    };

    await this.planInvoiceService.downloadInvoice(invoiceData);
  }
}
