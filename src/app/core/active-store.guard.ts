import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { Auth, signOut } from '@angular/fire/auth';

/** Blocks store dashboard when `stores/{slug}.status` is not `active`. */
export const ActiveStoreGuard: CanActivateFn = async (route) => {
  const slug = route.paramMap.get('slug');
  if (!slug) return true;

  const firestore = inject(Firestore);
  const router = inject(Router);
  const auth = inject(Auth);

  try {
    const snap = await getDoc(doc(firestore, 'stores', slug));
    if (!snap.exists()) return true;

    const raw = String((snap.data() as { status?: string })?.status ?? '')
      .trim()
      .toLowerCase();
    if (raw !== 'active') {
      await signOut(auth);
      localStorage.removeItem('token');
      localStorage.removeItem('uid');
      await router.navigate(['/login'], { queryParams: { reason: 'store-inactive' } });
      return false;
    }
  } catch (e) {
    console.error('ActiveStoreGuard', e);
  }
  return true;
};
