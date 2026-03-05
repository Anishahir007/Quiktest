import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, ActivatedRouteSnapshot, Router, UrlSegment } from '@angular/router';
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

function getSlugFromSegments(segments: UrlSegment[]): string | null {
  // URL is /stores/:slug/..., segments: ['stores', ':slug', '...']
  if (segments.length >= 2) {
    return segments[1].path || null;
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

export const CrmPlanCanMatch: CanMatchFn = (route, segments) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromSegments(segments) || null;
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseCrm(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

