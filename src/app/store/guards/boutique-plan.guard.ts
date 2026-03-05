import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, ActivatedRouteSnapshot, Router, UrlSegment } from '@angular/router';
import { PlanService } from '../../services/plan.service';

function getSlugFromUrl(router: Router): string | null {
  const match = router.url.match(/\/stores\/([^\/]+)/);
  return match?.[1] || null;
}

async function canUseBoutique(slug: string, planService: PlanService, router: Router): Promise<boolean> {
  try {
    const planData = await planService.getStorePlan(slug);
    const plan = (planData?.plan || '').toLowerCase();
    // Only Pro plan can access Boutique POS & Orders
    if (plan === 'pro') {
      return true;
    }

    // Starter/classic/free-trial: block and redirect
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  } catch {
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  }
}

export const BoutiquePlanGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseBoutique(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

export const BoutiquePlanCanMatch: CanMatchFn = (route, segments) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseBoutique(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

