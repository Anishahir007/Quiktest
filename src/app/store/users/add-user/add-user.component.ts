import {
  Component, OnInit, ViewEncapsulation, inject, computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import {
  Firestore, doc, getDoc, setDoc, serverTimestamp, collection, getDocs
} from '@angular/fire/firestore';
import { FirebaseApp } from '@angular/fire/app';

import { initializeApp, deleteApp, type FirebaseApp as RawApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';

import { ToastService } from '../../../services/toast.service';
import { PlanService } from '../../../services/plan.service';

/** Store roles only */
type Role = 'store-admin' | 'sales-person' | 'inventory-manager';

interface UserDoc {
  name: string;
  email: string;
  phone?: string;
  role: Role;
  active: boolean;
  authUid?: string;
  createdAt?: any;
  updatedAt?: any;
  /** Sales person commission: type and value */
  commissionType?: 'percentage' | 'fixed';
  commissionRate?: number;       // e.g. 5 for 5%
  fixedCommissionAmount?: number; // ₹ per order
}

@Component({
  selector: 'app-add-user',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-user.component.html',
  styleUrls: ['./add-user.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class AddUserComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private firestore = inject(Firestore);
  private toast = inject(ToastService);
  private ngApp = inject(FirebaseApp);
  private planService = inject(PlanService);

  storeSlug = '';
  userId: string | null = null;

  loading = true;
  saving = false;
  isEdit = computed(() => !!this.userId);

  roles: Role[] = ['store-admin', 'sales-person', 'inventory-manager'];

  model = {
    name: '',
    email: '',
    phone: '',
    role: 'sales-person' as Role,
    active: true,
    password: '',
    commissionType: 'percentage' as 'percentage' | 'fixed',
    commissionRate: 0,
    fixedCommissionAmount: 0,
  };

  async ngOnInit() {
    this.storeSlug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      '';

    if (!this.storeSlug) {
      this.toast.show('Missing store context', 'error');
      this.router.navigate(['/not-found']);
      return;
    }

    this.userId = this.route.snapshot.paramMap.get('id');
    if (this.userId) {
      await this.loadForEdit(this.userId);
    } else {
      this.loading = false;
    }
  }

  private async loadForEdit(id: string) {
    try {
      const ref = doc(this.firestore, `stores/${this.storeSlug}/users/${id}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        this.toast.show('User not found', 'error');
        this.router.navigate(['../'], { relativeTo: this.route });
        return;
      }
      const data = snap.data() as UserDoc;
      this.model.name = data.name || '';
      this.model.email = data.email || '';
      this.model.phone = data.phone || '';
      this.model.role = (data.role as Role) || 'sales-person';
      this.model.active = data.active ?? true;
      this.model.commissionType = data.commissionType === 'fixed' ? 'fixed' : 'percentage';
      this.model.commissionRate = Number(data.commissionRate) || 0;
      this.model.fixedCommissionAmount = Number(data.fixedCommissionAmount) || 0;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load user', 'error');
    } finally {
      this.loading = false;
    }
  }

  async onSubmit(f: NgForm) {
    if (this.saving) return;
    if (f.invalid) {
      this.toast.show('Please fix the highlighted errors.', 'error');
      return;
    }
    
    // Check user limit for new users only
    if (!this.isEdit()) {
      const canAdd = await this.checkUserLimit();
      if (!canAdd.allowed) {
        this.toast.show(canAdd.reason || 'User limit reached', 'error');
        return;
      }
    }
    
    this.saving = true;

    try {
      if (this.isEdit()) {
        await this.saveOrUpdateUser(this.userId!);  // 🔹 sync both docs
        this.toast.show('User updated', 'success');
      } else {
        const uid = await this.createAuthUserSafely(this.model.email.trim(), this.model.password);
        await this.saveOrUpdateUser(uid);           // 🔹 sync both docs
        this.toast.show('User created', 'success');
      }
      this.router.navigate(['../'], { relativeTo: this.route });
    } catch (e: any) {
      console.error(e);
      const msg = e?.message?.includes('email-already-in-use')
        ? 'Email is already in use.' : (e?.message || 'Something went wrong.');
      this.toast.show(msg, 'error');
    } finally {
      this.saving = false;
    }
  }

  private async checkUserLimit(): Promise<{ allowed: boolean; reason?: string }> {
    try {
      // Get current user count
      const usersRef = collection(this.firestore, `stores/${this.storeSlug}/users`);
      const usersSnap = await getDocs(usersRef);
      const currentUserCount = usersSnap.size;

      // Check if can add more users
      const result = await this.planService.canAddUser(this.storeSlug, currentUserCount);
      return result;
    } catch (error) {
      console.error('Error checking user limit:', error);
      return { allowed: false, reason: 'Error checking plan restrictions' };
    }
  }

  /** 🔹 Save/Update BOTH store user doc and root mirror */
  private async saveOrUpdateUser(uid: string) {
    const payload: UserDoc = {
      name: this.model.name.trim(),
      email: this.model.email.trim().toLowerCase(),
      phone: (this.model.phone || '').trim(),
      role: this.model.role,
      active: !!this.model.active,
      authUid: uid,
      updatedAt: serverTimestamp(),
    };
    if (!this.isEdit()) {
      payload.createdAt = serverTimestamp();
    }
    if (this.model.role === 'sales-person') {
      payload.commissionType = this.model.commissionType;
      // Firestore does not allow undefined; use 0 for the unused field
      payload.commissionRate = this.model.commissionType === 'percentage' ? (Number(this.model.commissionRate) || 0) : 0;
      payload.fixedCommissionAmount = this.model.commissionType === 'fixed' ? (Number(this.model.fixedCommissionAmount) || 0) : 0;
    }

    // store-level doc
    await setDoc(doc(this.firestore, `stores/${this.storeSlug}/users/${uid}`), payload, { merge: true });

    // root mirror (no undefined – Firestore rejects it)
    const rootPayload: Record<string, unknown> = {
      uid,
      name: this.model.name.trim(),
      email: this.model.email.trim().toLowerCase(),
      phone: (this.model.phone || '').trim(),
      userRole: this.model.role,
      slug: this.storeSlug,
      active: !!this.model.active,
      updatedAt: serverTimestamp(),
    };
    if (this.model.role === 'sales-person') {
      rootPayload['commissionType'] = payload.commissionType;
      rootPayload['commissionRate'] = payload.commissionRate;
      rootPayload['fixedCommissionAmount'] = payload.fixedCommissionAmount;
    }
    await setDoc(doc(this.firestore, `Users/${uid}`), rootPayload, { merge: true });
  }

  /** Create auth user without affecting current admin session */
  private async createAuthUserSafely(email: string, password: string): Promise<string> {
    const options = (this.ngApp as any)?.options;
    if (!options) throw new Error('Firebase options missing');
    let secondary: RawApp | null = null;
    try {
      secondary = initializeApp(options, `secondary-${Date.now()}`);
      const auth = getAuth(secondary);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      try { await sendEmailVerification(cred.user); } catch {}
      try { await signOut(auth); } catch {}
      return cred.user.uid;
    } finally {
      if (secondary) await deleteApp(secondary);
    }
  }

  labelFor(role: Role) {
    switch (role) {
      case 'store-admin': return 'Store Admin';
      case 'sales-person': return 'Sales Person';
      case 'inventory-manager': return 'Inventory Manager';
    }
  }
}
