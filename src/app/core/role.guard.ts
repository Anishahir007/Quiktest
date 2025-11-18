import { inject } from '@angular/core';
import { CanActivateFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

export function RoleGuard(required: string | string[], checkSlug = false): CanActivateFn {
  return (route: ActivatedRouteSnapshot) => {
    const auth = inject(Auth);
    const firestore = inject(Firestore);
    const router = inject(Router);
    const requiredRoles = Array.isArray(required) ? required : [required];

    return new Promise<boolean>((resolve) => {
      onAuthStateChanged(auth, async (user) => {
        if (!user) { router.navigate(['/login']); return resolve(false); }

        try {
          const snap = await getDoc(doc(firestore, 'Users', user.uid)); // ROOT mirror
          if (!snap.exists()) { router.navigate(['/login']); return resolve(false); }
          const data = snap.data() as any;
          const role = data?.userRole;
          const profileSlug = data?.slug;

          if (!role || !requiredRoles.includes(role)) {
            router.navigate(['/not-found']); // avoid /unauthorized if route doesn’t exist
            return resolve(false);
          }

          if (checkSlug) {
            const urlSlug = route.paramMap.get('slug');
            if (!urlSlug || !profileSlug || urlSlug !== profileSlug) {
              router.navigate(['/not-found']);
              return resolve(false);
            }
          }

          resolve(true);
        } catch (e) {
          console.error('RoleGuard error', e);
          router.navigate(['/login'], { queryParams: { reason: 'guard-error' }});
          resolve(false);
        }
      });
    });
  };
}
