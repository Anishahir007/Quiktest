import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { expandLegacyRoleModules } from '../../services/role-modules.config';

/**
 * Route guard for dynamic role modules.
 *
 * Usage:
 *   canActivate: [moduleAccessGuard],
 *   data: { moduleKey: 'products.edit' }
 *
 * Or require any one of several keys (e.g. manufacture agents list: view OR edit):
 *   data: { moduleKeysAnyOf: ['manufacture-purchase.agents.view', 'manufacture-purchase.agents.edit'] }
 */
export const moduleAccessGuard: CanActivateFn = async (route) => {
  const auth = inject(Auth);
  const firestore = inject(Firestore);
  const router = inject(Router);

  const requiredKey = (route.data?.['moduleKey'] as string | undefined) || '';
  const keysAnyRaw = route.data?.['moduleKeysAnyOf'] as string[] | undefined;
  const keysAnyOf = Array.isArray(keysAnyRaw) ? keysAnyRaw.filter((k) => String(k || '').trim()) : [];

  try {
    await auth.authStateReady();
  } catch {
    router.navigate(['/login']);
    return false;
  }

  const user = auth.currentUser;
  if (!user) {
    router.navigate(['/login']);
    return false;
  }

  try {
    const userSnap = await getDoc(doc(firestore, 'Users', user.uid));
    if (!userSnap.exists()) {
      router.navigate(['/login']);
      return false;
    }

    const userData = userSnap.data() as any;
    const userRole = (userData?.userRole || '').toLowerCase();
    const storeSlug = (route.paramMap.get('slug') || userData?.slug || '').toString();
    const roleProfileId = (userData?.roleProfileId || '').toString();

    // CRM approvals are admin-only regardless of dynamic module mapping.
    if (requiredKey === 'crm.discountApprovals' || keysAnyOf.includes('crm.discountApprovals')) {
      if (userRole !== 'store-admin') {
        router.navigate(['/stores', storeSlug || route.paramMap.get('slug') || '', 'no-access']);
        return false;
      }
      return true;
    }

    // Static store-admin: full access
    if (userRole === 'store-admin') {
      return true;
    }

    const keysToCheck =
      keysAnyOf.length > 0 ? keysAnyOf : requiredKey ? [requiredKey] : [];

    // If route doesn't declare required module(s), allow
    if (keysToCheck.length === 0) {
      return true;
    }

    // If no dynamic role assigned, deny
    if (!storeSlug || !roleProfileId) {
      router.navigate(['/stores', storeSlug || route.paramMap.get('slug') || '', 'no-access']);
      return false;
    }

    const roleSnap = await getDoc(doc(firestore, `stores/${storeSlug}/roles/${roleProfileId}`));
    if (!roleSnap.exists()) {
      router.navigate(['/stores', storeSlug, 'no-access']);
      return false;
    }

    const modules = (roleSnap.data() as any)?.modules as string[] | undefined;
    const moduleList = Array.isArray(modules) ? modules : [];
    const expanded = expandLegacyRoleModules(moduleList);
    const hasLegacyProductsEdit = moduleList.includes('products.edit');
    const productsLegacyMapped = new Set(['products.create', 'products.edit', 'products.delete']);
    const hasLegacyPurchaseCreate = moduleList.includes('purchase.create');
    const purchaseCreateLegacyMapped = new Set(['purchase.edit']);
    const hasLegacyKarigarKhata = moduleList.includes('karigar-khata');
    const hasLegacyJobSlips = moduleList.includes('job-slips');
    const hasLegacyPurchaseEdit = moduleList.includes('purchase.edit');
    const purchaseLegacyMapped = new Set([
      'purchase.create',
      'purchase.edit',
      'purchase.returns',
      'purchase.vendors',
      'purchase.agents'
    ]);
    const hasLegacyManufacturePurchase = moduleList.includes('manufacture-purchase');
    const hasLegacyManufactureVendor = moduleList.includes('manufacture-purchase.vendor');
    const hasLegacyCrm = moduleList.includes('crm');
    /** Legacy manufacture PO module keys → `/purchase` routes (same Firestore as retail). */
    const legacyManufactureGrantsRetailPurchase = (key: string): boolean => {
      if (!['purchase.view', 'purchase.create', 'purchase.edit', 'purchase.returns'].includes(key)) return false;
      if (hasLegacyManufacturePurchase) return true;
      const granular: Record<string, string> = {
        'purchase.view': 'manufacture-purchase.view',
        'purchase.create': 'manufacture-purchase.create',
        'purchase.edit': 'manufacture-purchase.create',
        'purchase.returns': 'manufacture-purchase.returns'
      };
      const legacy = granular[key];
      return legacy ? moduleList.includes(legacy) : false;
    };

    const keyAllowed = (key: string): boolean =>
      expanded.has(key) ||
      (hasLegacyProductsEdit && productsLegacyMapped.has(key)) ||
      (hasLegacyPurchaseCreate && purchaseCreateLegacyMapped.has(key)) ||
      (hasLegacyKarigarKhata && key.startsWith('karigar-khata.')) ||
      (hasLegacyJobSlips && key.startsWith('job-slips.')) ||
      (hasLegacyPurchaseEdit && purchaseLegacyMapped.has(key)) ||
      legacyManufactureGrantsRetailPurchase(key) ||
      (hasLegacyManufactureVendor &&
        (key === 'manufacture-purchase.vendors' || key.startsWith('manufacture-purchase.agents'))) ||
      (hasLegacyCrm && key.startsWith('crm.'));

    const allowed = keysToCheck.some(keyAllowed);
    if (!allowed) {
      router.navigate(['/stores', storeSlug, 'no-access']);
      return false;
    }

    return true;
  } catch (e) {
    console.error('moduleAccessGuard error', e);
    const slug = route.paramMap.get('slug') || '';
    router.navigate(['/stores', slug, 'no-access']);
    return false;
  }
};
