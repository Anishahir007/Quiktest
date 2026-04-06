import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, signOut } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

export const RedirectIfAuthenticatedGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const firestore = inject(Firestore);

  try {
    await auth.authStateReady();
  } catch {
    return true; // allow login page if auth init fails
  }

  const user = auth.currentUser;
  if (!user) {
    return true; // allow /login
  }

  try {
    const snap = await getDoc(doc(firestore, 'Users', user.uid)); // ROOT mirror
    if (!snap.exists()) {
      console.warn('Users/{uid} profile missing'); // add mirror on user create
      router.navigate(['/login'], { queryParams: { reason: 'profile-missing' } });
      return false;
    }
    const data = snap.data() as any;
    const role = String(data?.userRole ?? '')
      .trim()
      .toLowerCase();
    const slug = data?.slug;

    if (role === 'admin') {
      router.navigate(['/admin']);
    } else if (['sales-manager', 'sales-associate'].includes(role)) {
      router.navigate(['/admin/crm']);
    } else if (
      [
        'store-admin',
        'sales-person',
        'inventory-manager',
        'store-owner',
        'accounts-manager',
        'accounts-executive',
        'account-manager',
        'accounts'
      ].includes(role) &&
      slug
    ) {
      const storeSnap = await getDoc(doc(firestore, 'stores', slug));
      const st = storeSnap.exists()
        ? String(storeSnap.data()?.['status'] ?? '')
            .trim()
            .toLowerCase()
        : '';
      if (st !== 'active') {
        await signOut(auth);
        localStorage.removeItem('token');
        localStorage.removeItem('uid');
        router.navigate(['/login'], { queryParams: { reason: 'store-inactive' } });
        return false;
      }
      router.navigate([`/stores/${slug}`]);
    } else {
      router.navigate(['/not-found']);
    }
  } catch (e) {
    console.error('RedirectIfAuthenticatedGuard profile read failed', e);
    router.navigate(['/login'], { queryParams: { reason: 'error' } });
    return false;
  }

  return false; // block /login when authed
};
