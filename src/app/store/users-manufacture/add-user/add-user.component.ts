import {
  Component, OnInit, ViewEncapsulation, inject, DestroyRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';

import {
  Firestore, doc, getDoc, setDoc, serverTimestamp, collection, getDocs, deleteField
} from '@angular/fire/firestore';
import { FirebaseApp } from '@angular/fire/app';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';

import { initializeApp, deleteApp, type FirebaseApp as RawApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';

import { switchMap, from, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastService } from '../../../services/toast.service';
import { PlanService } from '../../../services/plan.service';
import { RoleService, RoleWithId } from '../../../services/role.service';

/** Static role id for Store Admin – full access, no role doc in Firestore */
export const STORE_ADMIN_ROLE_ID = 'store-admin';

/** Store roles only – deprecated in favour of dynamic roleProfileId (except store-admin) */
type Role = 'store-admin' | 'sales-person' | 'inventory-manager';

interface UserDoc {
  name: string;
  email: string;
  phone?: string;
  role?: Role;
  /** Dynamic role: id from stores/{slug}/roles */
  roleProfileId?: string;
  /** Dynamic role: display name */
  roleProfileName?: string;
  /** Business location (from Store Settings → Locations); if not set, treated as main/default */
  locationId?: string;
  locationName?: string;
  active: boolean;
  authUid?: string;
  createdAt?: any;
  updatedAt?: any;
  commissionType?: 'percentage' | 'fixed';
  commissionRate?: number;
  fixedCommissionAmount?: number;
  managerUserId?: string;
  managerUserName?: string;
}

@Component({
  selector: 'app-add-user',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './add-user.component.html',
  styleUrls: ['./add-user.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class AddUserComponent implements OnInit {
  private static readonly UPDATE_USER_AUTH_URL =
    'https://asia-south1-quicklog-f7374.cloudfunctions.net/updateUserAuth';

  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private firestore = inject(Firestore);
  private toast = inject(ToastService);
  private ngApp = inject(FirebaseApp);
  private functions = inject(Functions);
  private planService = inject(PlanService);
  private roleService = inject(RoleService);

  storeSlug = '';
  userId: string | null = null;
  originalEmail = '';
  editAuthUid = '';

  loading = true;
  saving = false;

  /** Edit mode when route has `id` (not a signal — must be a method so the template updates when `userId` changes). */
  isEdit(): boolean {
    return !!this.userId;
  }

  /** Dynamic roles from stores/{slug}/roles */
  rolesList: RoleWithId[] = [];
  salesManagers: Array<{ id: string; name: string; roleLabel: string }> = [];
  /** Business locations from stores/{slug}/locations (same as Settings → Locations) */
  locations: { id: string; name: string; isDefault?: boolean }[] = [];

  /** Toggle visibility for password fields (create + edit). */
  showPassword = false;

  model = {
    name: '',
    email: '',
    phone: '',
    role: 'sales-person' as Role,
    roleProfileId: null as string | null,
    roleProfileName: null as string | null,
    managerUserId: null as string | null,
    managerUserName: null as string | null,
    locationId: null as string | null,
    locationName: null as string | null,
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

    this.roleService.getRoles$(this.storeSlug).subscribe({
      next: (list) => { this.rolesList = list || []; },
      error: () => { this.rolesList = []; }
    });

    await this.loadSalesManagers();
    await this.loadLocations();

    this.route.paramMap
      .pipe(
        switchMap((pm) => {
          const id = pm.get('id');
          this.userId = id;
          if (id) {
            this.loading = true;
            return from(this.loadForEdit(id));
          }
          this.resetModelForAdd();
          this.loading = false;
          return of(undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private resetModelForAdd(): void {
    this.originalEmail = '';
    this.editAuthUid = '';
    this.showPassword = false;
    this.model = {
      name: '',
      email: '',
      phone: '',
      role: 'sales-person',
      roleProfileId: null,
      roleProfileName: null,
      managerUserId: null,
      managerUserName: null,
      locationId: null,
      locationName: null,
      active: true,
      password: '',
      commissionType: 'percentage',
      commissionRate: 0,
      fixedCommissionAmount: 0,
    };
  }

  /** Load business locations from Store Settings → Locations (stores/{slug}/locations) */
  private async loadLocations(): Promise<void> {
    try {
      const colRef = collection(this.firestore, `stores/${this.storeSlug}/locations`);
      const snap = await getDocs(colRef);
      this.locations = snap.docs.map(d => {
        const data = d.data() as { name?: string; isDefault?: boolean };
        const name = (data.name || '').trim() || d.id;
        return { id: d.id, name, isDefault: !!data.isDefault };
      });
    } catch (e) {
      console.error('Failed to load locations', e);
      this.locations = [];
    }
  }

  private async loadSalesManagers(): Promise<void> {
    try {
      const colRef = collection(this.firestore, `stores/${this.storeSlug}/users`);
      const snap = await getDocs(colRef);
      this.salesManagers = snap.docs
        .map((d) => {
          const data: any = d.data() || {};
          return {
            id: d.id,
            name: String(data?.name || data?.fullName || data?.email || d.id).trim(),
            roleLabel: String(data?.roleProfileName || data?.role || '').trim()
          };
        })
        .filter((u) => this.isSalesManagerRoleName(u.roleLabel))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {
      console.error('Failed to load sales managers', e);
      this.salesManagers = [];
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
      if (this.userId !== id) {
        return;
      }
      this.model.name = data.name || '';
      this.model.email = data.email || '';
      this.originalEmail = (data.email || '').trim().toLowerCase();
      this.editAuthUid = String(data.authUid || id || '').trim();
      this.model.phone = data.phone || '';
      this.model.role = (data.role as Role) || 'sales-person';
      if (data.role === 'store-admin' && !data.roleProfileId) {
        this.model.roleProfileId = STORE_ADMIN_ROLE_ID;
        this.model.roleProfileName = 'Store Admin';
      } else {
        this.model.roleProfileId = data.roleProfileId || null;
        this.model.roleProfileName = data.roleProfileName || null;
      }
      this.model.managerUserId = String(data.managerUserId || '').trim() || null;
      this.model.managerUserName = String(data.managerUserName || '').trim() || null;
      this.model.locationId = data.locationId ?? null;
      this.model.locationName = data.locationName ?? null;
      this.model.active = data.active ?? true;
      this.model.commissionType = data.commissionType === 'fixed' ? 'fixed' : 'percentage';
      this.model.commissionRate = Number(data.commissionRate) || 0;
      this.model.fixedCommissionAmount = Number(data.fixedCommissionAmount) || 0;
      this.model.password = '';
      this.showPassword = false;
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to load user', 'error');
    } finally {
      if (this.userId === id) {
        this.loading = false;
      }
    }
  }

  async onSubmit(f: NgForm) {
    if (this.saving) return;
    if (f.invalid) {
      this.toast.show('Please fix the highlighted errors.', 'error');
      return;
    }
    if (this.requiresSalesManagerSelection && !this.model.managerUserId) {
      this.toast.show('Please select a Sales Manager for this Sales Person.', 'error');
      return;
    }
    
    // Check user limit for new users only (when no userId = creating new user)
    if (!this.userId) {
      const canAdd = await this.checkUserLimit();
      if (!canAdd.allowed) {
        this.toast.show(canAdd.reason || 'User limit reached', 'error');
        return;
      }
    }

    this.saving = true;

    try {
      if (this.userId) {
        const nextEmail = this.model.email.trim().toLowerCase();
        const emailChanged = nextEmail !== this.originalEmail;
        const newPassword = this.model.password.trim();
        const passwordChanged = newPassword.length > 0;

        if (emailChanged || passwordChanged) {
          const authUid = this.editAuthUid || this.userId;
          if (!authUid) throw new Error('Missing auth UID for this user.');

          const updateUserAuthFn = httpsCallableFromURL(
            this.functions,
            AddUserComponent.UPDATE_USER_AUTH_URL
          );
          await updateUserAuthFn({
            uid: authUid,
            email: emailChanged ? nextEmail : undefined,
            password: passwordChanged ? newPassword : undefined,
          });
        }

        // Edit: update existing user in Firestore after Auth update succeeds
        await this.saveOrUpdateUser(this.userId);
        this.toast.show('User updated', 'success');
      } else {
        // Create: new auth user + Firestore docs
        const uid = await this.createAuthUserSafely(this.model.email.trim(), this.model.password);
        await this.saveOrUpdateUser(uid);
        this.toast.show('User created', 'success');
      }
      this.router.navigate(['/stores', this.storeSlug, 'users']);
    } catch (e: any) {
      console.error(e);
      const message = String(e?.message || '').toLowerCase();
      const code = String(e?.code || '').toLowerCase();
      let msg = e?.message || 'Something went wrong.';
      if (message.includes('email-already-in-use') || code.includes('email-already-in-use') || code.includes('already-exists')) {
        msg = 'Email is already in use.';
      } else if (code.includes('invalid-argument')) {
        msg = 'Invalid email or password. Password must be at least 6 characters.';
      } else if (code.includes('unauthenticated') || code.includes('permission-denied')) {
        msg = 'You are not authorized to update login credentials.';
      }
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
    // Main store must stay location-less (null) so user is not branch-filtered.
    // Branch users only when an explicit location is selected.
    let locationId = this.model.locationId || null;
    let locationName = this.model.locationName || null;

    const payload: any = {
      name: this.model.name.trim(),
      email: this.model.email.trim().toLowerCase(),
      phone: (this.model.phone || '').trim(),
      active: !!this.model.active,
      authUid: uid,
      updatedAt: serverTimestamp(),
    };
    if (locationId) {
      payload.locationId = locationId;
      payload.locationName = locationName;
    } else {
      payload.locationId = deleteField();
      payload.locationName = deleteField();
    }
    if (this.model.roleProfileId && this.model.roleProfileId !== STORE_ADMIN_ROLE_ID && this.model.roleProfileName) {
      payload.roleProfileId = this.model.roleProfileId;
      payload.roleProfileName = this.model.roleProfileName;
    }
    if (this.requiresSalesManagerSelection && this.model.managerUserId) {
      payload.managerUserId = this.model.managerUserId;
      payload.managerUserName = this.model.managerUserName || '';
    } else {
      payload.managerUserId = deleteField();
      payload.managerUserName = deleteField();
    }
    payload.role = this.model.role ?? (this.showCommissionSection ? 'sales-person' : 'store-admin');
    if (!this.userId) {
      payload.createdAt = serverTimestamp();
    }
    if (this.model.role === 'sales-person') {
      payload.commissionType = this.model.commissionType;
      payload.commissionRate = this.model.commissionType === 'percentage' ? (Number(this.model.commissionRate) || 0) : 0;
      payload.fixedCommissionAmount = this.model.commissionType === 'fixed' ? (Number(this.model.fixedCommissionAmount) || 0) : 0;
    }

    // store-level doc
    await setDoc(doc(this.firestore, `stores/${this.storeSlug}/users/${uid}`), payload, { merge: true });

    // root mirror (for layout: roleProfileId + roleProfileName for nav filtering)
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
    if (this.model.roleProfileId && this.model.roleProfileId !== STORE_ADMIN_ROLE_ID) rootPayload['roleProfileId'] = this.model.roleProfileId;
    if (this.model.roleProfileId !== STORE_ADMIN_ROLE_ID && this.model.roleProfileName) rootPayload['roleProfileName'] = this.model.roleProfileName;
    if (this.requiresSalesManagerSelection && this.model.managerUserId) {
      rootPayload['managerUserId'] = this.model.managerUserId;
      rootPayload['managerUserName'] = this.model.managerUserName || '';
    } else {
      rootPayload['managerUserId'] = deleteField();
      rootPayload['managerUserName'] = deleteField();
    }
    if (locationId) {
      rootPayload['locationId'] = locationId;
      rootPayload['locationName'] = locationName;
    } else {
      rootPayload['locationId'] = deleteField();
      rootPayload['locationName'] = deleteField();
    }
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

  onRoleSelect(roleId: string | null): void {
    if (!roleId) {
      this.model.roleProfileName = null;
      this.model.role = 'sales-person';
      return;
    }
    if (roleId === STORE_ADMIN_ROLE_ID) {
      this.model.roleProfileName = 'Store Admin';
      this.model.role = 'store-admin';
      return;
    }
    const r = this.rolesList.find((x) => x.id === roleId);
    this.model.roleProfileName = r ? r.name : null;
    this.model.role = r ? 'sales-person' : (this.model.role as Role);
    if (!this.requiresSalesManagerSelection) {
      this.model.managerUserId = null;
      this.model.managerUserName = null;
    }
  }

  onManagerSelect(managerId: string | null): void {
    const id = String(managerId || '').trim();
    if (!id) {
      this.model.managerUserId = null;
      this.model.managerUserName = null;
      return;
    }
    const m = this.salesManagers.find((x) => x.id === id);
    this.model.managerUserId = id;
    this.model.managerUserName = m?.name || null;
  }

  private isSalesManagerRoleName(roleName: string): boolean {
    const n = String(roleName || '').trim().toLowerCase();
    return n === 'sales-manager' || n === 'sales manager' || n.includes('sales manager');
  }

  private isSalesPersonRoleName(roleName: string): boolean {
    const n = String(roleName || '').trim().toLowerCase();
    return n === 'sales-person' || n === 'sales person' || n.includes('sales person');
  }

  get requiresSalesManagerSelection(): boolean {
    return this.isSalesPersonRoleName(String(this.model.roleProfileName || this.model.role || ''));
  }

  onLocationSelect(locationId: string | null): void {
    if (!locationId) {
      this.model.locationId = null;
      this.model.locationName = null;
      return;
    }
    const loc = this.locations.find(l => l.id === locationId);
    this.model.locationId = locationId;
    this.model.locationName = loc ? loc.name : null;
  }

  get showCommissionSection(): boolean {
    if (this.model.role === 'sales-person') return true;
    const name = (this.model.roleProfileName || '').toLowerCase();
    return name.includes('sales');
  }

  /** Display label for selected role (Store Admin static or dynamic) */
  get roleDisplayLabel(): string {
    if (this.model.roleProfileId === STORE_ADMIN_ROLE_ID) return 'Store Admin';
    if (this.model.roleProfileName) return this.model.roleProfileName;
    return this.labelFor(this.model.role);
  }

  get isStoreAdmin(): boolean {
    return this.model.roleProfileId === STORE_ADMIN_ROLE_ID;
  }

  /** Expose for template (Store Admin option value) */
  readonly storeAdminRoleId = STORE_ADMIN_ROLE_ID;

  /** Default (main) location for "no selection" fallback and dropdown label */
  get defaultLocation(): { id: string; name: string; isDefault?: boolean } | null {
    return this.locations.find(l => l.isDefault) ?? this.locations[0] ?? null;
  }
}
