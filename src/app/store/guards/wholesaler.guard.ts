import { inject } from '@angular/core';
import { CanActivateFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

/**
 * Guard for wholesaler-only dashboard (path: wholesaler-dashboard).
 * - Wholesaler: allow.
 * - Retailer: redirect to dashboard.
 * - Manufacturer: redirect to manufacturer-dashboard.
 */
function getSlug(route: ActivatedRouteSnapshot, router: Router): string | null {
  let slug = route.paramMap.get('slug');
  if (slug) return slug;
  let parent = route.parent;
  while (parent && !slug) {
    slug = parent.paramMap.get('slug');
    parent = parent.parent;
  }
  if (slug) return slug;
  const match = router.url.match(/\/stores\/([^\/]+)/);
  return match?.[1] || null;
}

export const WholesalerGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlug(route, router);
  if (!slug) return true;

  return new Promise<boolean>((resolve) => {
    getDoc(doc(firestore, `stores/${slug}`))
      .then((storeDoc) => {
        if (!storeDoc.exists()) {
          router.navigate(['/not-found']);
          return resolve(false);
        }
        const data = storeDoc.data() as any;
        const storeType = (data?.type || '').toLowerCase();
        const isManufacturer = storeType.includes('manufactur');
        const isWholesaler = storeType.includes('wholesal');

        if (isManufacturer) {
          router.navigate([`/stores/${slug}/manufacturer-dashboard`], { replaceUrl: true });
          resolve(false);
        } else if (isWholesaler) {
          resolve(true);
        } else {
          router.navigate([`/stores/${slug}/dashboard`], { replaceUrl: true });
          resolve(false);
        }
      })
      .catch(() => {
        router.navigate(['/not-found']);
        resolve(false);
      });
  });
};
