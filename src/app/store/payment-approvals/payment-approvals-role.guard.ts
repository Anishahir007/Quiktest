import { inject } from '@angular/core';
import { CanActivateFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

/** Normalize role strings: "accounts-manager" / "Accounts Manager" → "accounts manager" */
export function normalizeStoreUserRole(r: string | null | undefined): string {
  return String(r || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same visibility as payment approval actions on order detail */
export function isPaymentApprovalsViewerRole(normalized: string): boolean {
  return (
    normalized === 'admin' ||
    normalized === 'store admin' ||
    normalized === 'store owner' ||
    normalized === 'accounts manager' ||
    normalized === 'account manager' ||
    normalized === 'account executive' ||
    normalized === 'accounts' ||
    normalized === 'accounts executive'
  );
}

function findStoreSlug(route: ActivatedRouteSnapshot, router: Router): string | null {
  let r: ActivatedRouteSnapshot | null = route;
  for (let i = 0; i < 12 && r; i++) {
    const s = r.paramMap.get('slug');
    if (s) return s;
    r = r.parent;
  }
  const match = router.url.match(/\/stores\/([^/]+)/);
  return match?.[1] ?? null;
}

/** Manufacturer-only screen: admin / store owner / accounts manager / accounts executive (and related). */
export const paymentApprovalsRoleGuard: CanActivateFn = async (route) => {
  const auth = inject(Auth);
  const firestore = inject(Firestore);
  const router = inject(Router);
  const u = auth.currentUser;
  if (!u) {
    router.navigate(['/login']);
    return false;
  }

  const slug = findStoreSlug(route, router);
  if (!slug) {
    router.navigate(['/not-found']);
    return false;
  }

  let resolved = '';
  try {
    const rootSnap = await getDoc(doc(firestore, 'Users', u.uid));
    if (rootSnap.exists()) {
      resolved = String((rootSnap.data() as any).userRole || '');
    }
    const storeUserSnap = await getDoc(doc(firestore, `stores/${slug}/users/${u.uid}`));
    if (storeUserSnap.exists()) {
      const d: any = storeUserSnap.data();
      resolved = String(d.roleProfileName || d.role || resolved || '');
    }
  } catch {
    router.navigate(['/not-found']);
    return false;
  }

  const normalized = normalizeStoreUserRole(resolved);
  if (!isPaymentApprovalsViewerRole(normalized)) {
    router.navigate([`/stores/${slug}/manufacturer-dashboard`], { replaceUrl: true });
    return false;
  }
  return true;
};
