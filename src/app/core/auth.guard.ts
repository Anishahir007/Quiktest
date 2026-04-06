import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';

/**
 * Wait until Firebase has finished restoring the session from persistence.
 * Using only the first `onAuthStateChanged` emit can incorrectly see `null` and
 * redirect to login right after a successful sign-in.
 */
export const AuthGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);

  try {
    await auth.authStateReady();
  } catch {
    router.navigate(['/login']);
    return false;
  }

  if (auth.currentUser) {
    return true;
  }
  router.navigate(['/login']);
  return false;
};