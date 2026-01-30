import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, ActivatedRouteSnapshot, Router, UrlSegment } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { PlanService } from '../../services/plan.service';

/**
 * Guard for Job Slips and Karigar Khata routes.
 * - Manufacturer: blocked (redirect to manufacturer-dashboard).
 * - Wholesaler: allowed for all plans.
 * - Retailer: allowed only when plan is 'pro'; starter/classic → route does not match, module never loads (redirect to dashboard).
 *
 * canMatch ensures for retailer (starter/classic) the route is not matched at all, so loadChildren is never called.
 */
function getSlugFromRoute(route: ActivatedRouteSnapshot): string | null {
  let slug = route.paramMap.get('slug');
  if (slug) return slug;
  let parent = route.parent;
  while (parent && !slug) {
    slug = parent.paramMap.get('slug');
    parent = parent.parent;
  }
  return slug || null;
}

function getSlugFromUrl(router: Router): string | null {
  const match = router.url.match(/\/stores\/([^\/]+)/);
  return match?.[1] || null;
}

async function checkAccess(
  slug: string,
  firestore: Firestore,
  router: Router,
  planService: PlanService
): Promise<boolean> {
  const storeDoc = await getDoc(doc(firestore, `stores/${slug}`));
  if (!storeDoc.exists()) {
    router.navigate(['/not-found']);
    return false;
  }
  const data = storeDoc.data() as any;
  const storeType = (data?.type || '').toLowerCase();
  const isManufacturer = storeType.includes('manufactur');
  const isWholesaler = storeType.includes('wholesal');
  const isRetailer = !isManufacturer && !isWholesaler;

  if (isManufacturer) {
    router.navigate([`/stores/${slug}/manufacturer-dashboard`], { replaceUrl: true });
    return false;
  }
  if (isWholesaler) return true;
  if (isRetailer) {
    const planData = await planService.getStorePlan(slug);
    const plan = (planData?.plan || '').toLowerCase();
    if (plan === 'pro') return true;
    router.navigate([`/stores/${slug}/dashboard`], { replaceUrl: true });
    return false;
  }
  return true;
}

/** canMatch: route is not matched for retailer (starter/classic), so loadChildren never runs — module does not load. */
export const retailerWholesalerCanMatch: CanMatchFn = (route, segments) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const planService = inject(PlanService);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    checkAccess(slug, firestore, router, planService)
      .then(resolve)
      .catch(() => {
        router.navigate(['/not-found']);
        resolve(false);
      });
  });
};

export const RetailerWholesalerGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const firestore = inject(Firestore);
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromRoute(route) || getSlugFromUrl(router);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    checkAccess(slug, firestore, router, planService)
      .then(resolve)
      .catch(() => {
        router.navigate(['/not-found']);
        resolve(false);
      });
  });
};
