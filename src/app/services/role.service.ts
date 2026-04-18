import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import {
  Firestore,
  collection,
  getDocs,
  doc,
  getDoc,
  deleteDoc,
  setDoc,
  serverTimestamp,
  query,
  limit,
} from '@angular/fire/firestore';
import { Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';
import { PlanService } from './plan.service';
import {
  expandLegacyRoleModules,
  getModulesForStore,
  groupModulesForForm,
  type RoleModuleDef
} from './role-modules.config';

export interface RoleDoc {
  id?: string;
  name: string;
  modules: string[];
  createdAt?: any;
  updatedAt?: any;
}

export interface RoleWithId extends RoleDoc {
  id: string;
}

@Injectable({ providedIn: 'root' })
export class RoleService {
  private firestore = inject(Firestore);
  private planService = inject(PlanService);
  private auth = inject(Auth);

  private rolesPath(storeSlug: string) {
    return `stores/${storeSlug}/roles`;
  }

  private normalizeRoleName(value: string): string {
    return String(value || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** List all roles for a store (one-time read) */
  getRoles$(storeSlug: string): Observable<RoleWithId[]> {
    const ref = collection(this.firestore, this.rolesPath(storeSlug));
    return from(getDocs(query(ref, limit(100)))).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any })) as RoleWithId[]),
      map((rows: any[]) => (rows || []).map((r) => ({ ...r, id: r.id } as RoleWithId)))
    );
  }

  /** Get a single role by id */
  async getRole(storeSlug: string, roleId: string): Promise<RoleDoc | null> {
    const ref = doc(this.firestore, this.rolesPath(storeSlug), roleId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as RoleDoc;
  }

  /** Create or update a role. Pass id for update. */
  async saveRole(storeSlug: string, payload: { name: string; modules: string[] }, roleId?: string): Promise<string> {
    const normalizedName = this.normalizeRoleName(payload.name);
    if (!normalizedName) {
      throw new Error('Role name is required');
    }

    // Prevent duplicate role names (case-insensitive) for same store.
    const rolesRef = collection(this.firestore, this.rolesPath(storeSlug));
    const rolesSnap = await getDocs(rolesRef);
    const duplicate = rolesSnap.docs.find((d) => {
      if (roleId && d.id === roleId) return false; // ignore self while editing
      const data: any = d.data();
      return this.normalizeRoleName(data?.name || '') === normalizedName;
    });
    if (duplicate) {
      throw new Error('Role name already exists. Please choose a different name.');
    }

    const id = roleId || `role_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const ref = doc(this.firestore, this.rolesPath(storeSlug), id);
    const data: Record<string, unknown> = {
      name: payload.name.trim(),
      modules: payload.modules || [],
      updatedAt: serverTimestamp(),
    };
    if (!roleId) data['createdAt'] = serverTimestamp();
    await setDoc(ref, data, { merge: true });
    return id;
  }

  /** Delete a role */
  async deleteRole(storeSlug: string, roleId: string): Promise<void> {
    const ref = doc(this.firestore, this.rolesPath(storeSlug), roleId);
    await deleteDoc(ref);
  }

  /**
   * Get modules available for the store's plan and type, grouped for the role form.
   */
  async getModulesForRoleForm(storeSlug: string): Promise<{ group: string; modules: RoleModuleDef[] }[]> {
    const planData = await this.planService.getStorePlan(storeSlug);
    const plan = (planData?.plan || '').toLowerCase() || null;
    let storeType = '';
    try {
      const storeRef = doc(this.firestore, 'stores', storeSlug);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) {
        storeType = (storeSnap.data() as Record<string, unknown>)?.['type'] as string || '';
      }
    } catch {}
    const modules = getModulesForStore(plan, storeType);
    return groupModulesForForm(modules);
  }

  /** Get flat list of module defs for store (e.g. for view page labels) */
  async getModuleDefsForStore(storeSlug: string): Promise<RoleModuleDef[]> {
    const planData = await this.planService.getStorePlan(storeSlug);
    const plan = (planData?.plan || '').toLowerCase() || null;
    let storeType = '';
    try {
      const storeRef = doc(this.firestore, 'stores', storeSlug);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) storeType = (storeSnap.data() as Record<string, unknown>)?.['type'] as string || '';
    } catch {}
    return getModulesForStore(plan, storeType);
  }

  /**
   * Expanded module keys for the current user in a store (matches layout + route guards).
   * Returns `null` when no role-based module filter applies (store-admin, or no role profile).
   */
  async getExpandedModulesForStoreUser(storeSlug: string): Promise<Set<string> | null> {
    try {
      await this.auth.authStateReady();
    } catch {
      return new Set();
    }
    const user = this.auth.currentUser;
    if (!user) return new Set();
    try {
      const userSnap = await getDoc(doc(this.firestore, 'Users', user.uid));
      if (!userSnap.exists()) return new Set();
      const userData = userSnap.data() as any;
      const userRole = (userData?.userRole || '').toLowerCase();
      if (userRole === 'store-admin') return null;
      const roleProfileId = String(userData?.roleProfileId || '').trim();
      if (!roleProfileId || !storeSlug) return null;
      const roleSnap = await getDoc(doc(this.firestore, `stores/${storeSlug}/roles/${roleProfileId}`));
      if (!roleSnap.exists()) return new Set();
      const modules = (roleSnap.data() as any)?.modules as string[] | undefined;
      return expandLegacyRoleModules(Array.isArray(modules) ? modules : []);
    } catch {
      return new Set();
    }
  }
}
