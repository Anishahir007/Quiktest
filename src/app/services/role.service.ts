import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  getDoc,
  deleteDoc,
  setDoc,
  serverTimestamp,
} from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { PlanService } from './plan.service';
import { getModulesForStore, groupModulesForForm, type RoleModuleDef } from './role-modules.config';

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

  private rolesPath(storeSlug: string) {
    return `stores/${storeSlug}/roles`;
  }

  /** List all roles for a store (realtime) */
  getRoles$(storeSlug: string): Observable<RoleWithId[]> {
    const ref = collection(this.firestore, this.rolesPath(storeSlug));
    return collectionData(ref, { idField: 'id' }).pipe(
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
}
