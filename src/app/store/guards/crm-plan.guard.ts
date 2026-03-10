import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { PlanService } from '../../services/plan.service';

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

/** Get store slug from current URL. CanMatch receives only remaining segments (e.g. ['crm','view',id]), not the full path, so we must parse the URL. */
function getSlugFromUrl(router: Router): string | null {
  const url = router.url.split('?')[0];
  const parts = url.split('/').filter(Boolean);
  const idx = parts.indexOf('stores');
  if (idx !== -1 && parts[idx + 1]) {
    return parts[idx + 1];
  }
  return null;
}

async function canUseCrm(slug: string, planService: PlanService, router: Router): Promise<boolean> {
  try {
    const planData = await planService.getStorePlan(slug);
    const plan = (planData?.plan || '').toLowerCase();
    // Allow only classic & pro plans to access CRM
    if (plan === 'classic' || plan === 'pro') {
      return true;
    }
    // Redirect back to store root/dashboard for starter/free-trial/no-plan
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  } catch {
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  }
}

export const CrmPlanGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromRoute(route);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseCrm(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

export const CrmPlanCanMatch: CanMatchFn = () => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromUrl(router) || null;
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseCrm(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

