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
  if (segments.length >= 2) {
    return segments[1].path || null;
  }
  return null;
}

async function canUseRackRow(slug: string, planService: PlanService, router: Router): Promise<boolean> {
  try {
    const planData = await planService.getStorePlan(slug);
    const plan = (planData?.plan || '').toLowerCase();
    // Allow only classic & pro for rack/row
    if (plan === 'classic' || plan === 'pro') {
      return true;
    }
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  } catch {
    router.navigate([`/stores/${slug}`], { replaceUrl: true });
    return false;
  }
}

export const RackRowPlanGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromRoute(route);
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseRackRow(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

export const RackRowPlanCanMatch: CanMatchFn = (route, segments) => {
  const router = inject(Router);
  const planService = inject(PlanService);
  const slug = getSlugFromSegments(segments) || null;
  if (!slug) return true;
  return new Promise<boolean>((resolve) => {
    canUseRackRow(slug, planService, router)
      .then(resolve)
      .catch(() => resolve(false));
  });
};

