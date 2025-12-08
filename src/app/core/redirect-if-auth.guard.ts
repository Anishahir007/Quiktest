import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

export const RedirectIfAuthenticatedGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const firestore = inject(Firestore);

  return new Promise<boolean>((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      if (!user) return resolve(true); // allow /login

      try {
        const snap = await getDoc(doc(firestore, 'Users', user.uid)); // ROOT mirror
        if (!snap.exists()) {
          console.warn('Users/{uid} profile missing'); // add mirror on user create
          router.navigate(['/login'], { queryParams: { reason: 'profile-missing' }});
          return resolve(false);
        }
        const data = snap.data() as any;
        const role = data?.userRole;
        const slug = data?.slug;

        if (role === 'admin') {
          router.navigate(['/admin']);
        } else if (['sales-manager', 'sales-associate'].includes(role)) {
          router.navigate(['/admin/crm']);
        } else if (['store-admin','sales-person','inventory-manager','store-owner'].includes(role) && slug) {
          router.navigate([`/stores/${slug}`]);
        } else {
          router.navigate(['/not-found']);
        }
      } catch (e) {
        console.error('RedirectIfAuthenticatedGuard profile read failed', e);
        router.navigate(['/login'], { queryParams: { reason: 'error' }});
      }

      resolve(false); // block /login when authed
    });
  });
};
