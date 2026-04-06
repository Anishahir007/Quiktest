import { Injectable } from '@angular/core';
import {
  Auth,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  fetchSignInMethodsForEmail,
  user
} from '@angular/fire/auth';
import type { ActionCodeSettings, User, UserCredential } from 'firebase/auth';
import { Observable, from } from 'rxjs';
import { Firestore, collection, doc, getDoc, getDocs, limit, query, where } from '@angular/fire/firestore';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  user$: Observable<User | null>;

  constructor(private auth: Auth, private firestore: Firestore) {
    this.user$ = user(this.auth);
  }

  login(email: string, password: string): Observable<UserCredential> {
    const normalizedEmail = email.trim().toLowerCase();
    return from(signInWithEmailAndPassword(this.auth, normalizedEmail, password));
  }

  logout(): Observable<void> {
    return from(signOut(this.auth));
  }

  /**
   * Password reset for any Email/Password account (admin, store-admin, sales, etc.).
   * If `fetchSignInMethodsForEmail` returns empty (edge cases with secondary-app user creation),
   * we still allow sending when a matching `Users/{uid}` document exists (store owners).
   */
  sendPasswordResetEmail(email: string): Observable<void> {
    const normalizedEmail = email.trim().toLowerCase();
    return from(this.sendPasswordResetEmailInner(normalizedEmail));
  }

  private async sendPasswordResetEmailInner(normalizedEmail: string): Promise<void> {
    const methods = await fetchSignInMethodsForEmail(this.auth, normalizedEmail).catch(() => [] as string[]);
    const hasProfile = await this.hasUserProfileWithEmail(normalizedEmail);

    if ((!methods || methods.length === 0) && !hasProfile) {
      const e: any = new Error('Firebase: Error (auth/user-not-found).');
      e.code = 'auth/user-not-found';
      throw e;
    }

    if (methods && methods.length > 0 && !methods.includes('password')) {
      const e: any = new Error(
        'This email is registered with a different sign-in method (not password). Use that method to sign in.'
      );
      e.code = 'auth/no-email-password-provider';
      throw e;
    }

    const continueUrl = this.getPasswordResetContinueUrl();
    const settings: ActionCodeSettings | undefined = continueUrl
      ? { url: continueUrl, handleCodeInApp: false }
      : undefined;

    try {
      if (settings) {
        await firebaseSendPasswordResetEmail(this.auth, normalizedEmail, settings);
      } else {
        await firebaseSendPasswordResetEmail(this.auth, normalizedEmail);
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/user-not-found' && hasProfile) {
        const e: any = new Error(
          'This store email is in our records but Firebase has no password account. Contact support to repair the login.'
        );
        e.code = 'auth/user-not-found';
        throw e;
      }
      throw err;
    }
  }

  /** True if root `Users` mirror lists this email (store-admin, admin, sales, etc.). */
  private async hasUserProfileWithEmail(normalizedEmail: string): Promise<boolean> {
    try {
      const q = query(
        collection(this.firestore, 'Users'),
        where('email', '==', normalizedEmail),
        limit(1)
      );
      const snap = await getDocs(q);
      return !snap.empty;
    } catch {
      return false;
    }
  }

  private getPasswordResetContinueUrl(): string | undefined {
    const envAny = environment as { passwordResetContinueUrl?: string };
    const fromEnv = envAny.passwordResetContinueUrl?.trim();
    if (fromEnv) return fromEnv;

    try {
      const origin = (globalThis as unknown as Window).location?.origin;
      if (origin && origin !== 'null' && !origin.startsWith('file:')) {
        return `${origin.replace(/\/$/, '')}/login`;
      }
    } catch {
      /* no window */
    }

    const domain = environment.firebaseConfig?.authDomain;
    return domain ? `https://${domain}/login` : undefined;
  }

  async getCurrentUserId(): Promise<string | null> {
    return this.auth.currentUser ? this.auth.currentUser.uid : null;
  }

  async getCurrentUserRole(): Promise<string | null> {
    const u = this.auth.currentUser;
    if (!u) return null;

    try {
      const snap = await getDoc(doc(this.firestore, 'Users', u.uid));
      if (snap.exists()) {
        return (snap.data() as any).userRole || null;
      }
    } catch (err) {
      console.error('Failed to fetch user role', err);
    }
    return null;
  }

  async getCurrentUserLocationId(): Promise<string | null> {
    const u = this.auth.currentUser;
    if (!u) return null;
    try {
      const snap = await getDoc(doc(this.firestore, 'Users', u.uid));
      if (snap.exists()) {
        return (snap.data() as any).locationId || null;
      }
    } catch (err) {
      console.error('Failed to fetch user location', err);
    }
    return null;
  }
}
