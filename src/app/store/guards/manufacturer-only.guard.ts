import { inject } from '@angular/core';
import { CanActivateFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

function resolveSlug(route: ActivatedRouteSnapshot): string | null {
  let r: ActivatedRouteSnapshot | null = route;
  while (r) {
    const slug = r.paramMap.get('slug');
    if (slug) return slug;
    r = r.parent;
  }
  return null;
}

/** Route allowed only when `stores/{slug}.type` indicates manufacturer. */
export const manufacturerOnlyGuard: CanActivateFn = async (route) => {
  const firestore = inject(Firestore);
  const router = inject(Router);

  let slug = resolveSlug(route);
  if (!slug) {
    const m = router.url.match(/\/stores\/([^/]+)/);
    slug = m?.[1] ?? null;
  }
  if (!slug) {
    return true;
  }

  try {
    const snap = await getDoc(doc(firestore, 'stores', slug));
    if (!snap.exists()) {
      return true;
    }
    const type = String((snap.data() as { type?: string })?.type || '').toLowerCase();
    if (!type.includes('manufactur')) {
      router.navigate(['/stores', slug, 'crm'], { replaceUrl: true });
      return false;
    }
    return true;
  } catch {
    return true;
  }
};
