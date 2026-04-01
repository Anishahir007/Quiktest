import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { expandLegacyRoleModules } from '../../services/role-modules.config';

/**
 * Route guard for dynamic role modules.
 *
 * Usage:
 *   canActivate: [moduleAccessGuard],
 *   data: { moduleKey: 'products.edit' }
 */
export const moduleAccessGuard: CanActivateFn = (route) => {
  const auth = inject(Auth);
  const firestore = inject(Firestore);
  const router = inject(Router);

  const requiredKey = (route.data?.['moduleKey'] as string | undefined) || '';

  return new Promise<boolean>((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.navigate(['/login']);
        return resolve(false);
      }

      try {
        const userSnap = await getDoc(doc(firestore, 'Users', user.uid));
        if (!userSnap.exists()) {
          router.navigate(['/login']);
          return resolve(false);
        }

        const userData = userSnap.data() as any;
        const userRole = (userData?.userRole || '').toLowerCase();
        const storeSlug = (route.paramMap.get('slug') || userData?.slug || '').toString();
        const roleProfileId = (userData?.roleProfileId || '').toString();

        // Static store-admin: full access
        if (userRole === 'store-admin') {
          return resolve(true);
        }

        // If route doesn't declare required module, allow
        if (!requiredKey) {
          return resolve(true);
        }

        // If no dynamic role assigned, deny
        if (!storeSlug || !roleProfileId) {
          router.navigate(['/stores', storeSlug || route.paramMap.get('slug') || '', 'no-access']);
          return resolve(false);
        }

        const roleSnap = await getDoc(doc(firestore, `stores/${storeSlug}/roles/${roleProfileId}`));
        if (!roleSnap.exists()) {
          router.navigate(['/stores', storeSlug, 'no-access']);
          return resolve(false);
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
        const manufactureVendorLegacyMapped = new Set([
          'manufacture-purchase.vendors',
          'manufacture-purchase.agents'
        ]);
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
        const allowed =
          expanded.has(requiredKey) ||
          (hasLegacyProductsEdit && productsLegacyMapped.has(requiredKey)) ||
          (hasLegacyPurchaseCreate && purchaseCreateLegacyMapped.has(requiredKey)) ||
          (hasLegacyKarigarKhata && requiredKey.startsWith('karigar-khata.')) ||
          (hasLegacyJobSlips && requiredKey.startsWith('job-slips.')) ||
          (hasLegacyPurchaseEdit && purchaseLegacyMapped.has(requiredKey)) ||
          legacyManufactureGrantsRetailPurchase(requiredKey) ||
          (hasLegacyManufactureVendor && manufactureVendorLegacyMapped.has(requiredKey)) ||
          (hasLegacyCrm && requiredKey.startsWith('crm.'));
        if (!allowed) {
          router.navigate(['/stores', storeSlug, 'no-access']);
          return resolve(false);
        }

        resolve(true);
      } catch (e) {
        console.error('moduleAccessGuard error', e);
        const slug = route.paramMap.get('slug') || '';
        router.navigate(['/stores', slug, 'no-access']);
        resolve(false);
      }
    });
  });
};

