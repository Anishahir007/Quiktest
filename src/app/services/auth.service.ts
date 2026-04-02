import { Injectable } from '@angular/core';
import { Auth, signInWithEmailAndPassword, signOut, user } from '@angular/fire/auth';
import type { User, UserCredential } from 'firebase/auth';
import { Observable, from } from 'rxjs';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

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
  
  /** 🔹 NEW HELPER: Get the current authenticated user's UID */
  async getCurrentUserId(): Promise<string | null> {
    // auth.currentUser is synchronous and holds the current user state
    return this.auth.currentUser ? this.auth.currentUser.uid : null;
  }

  /** 🔹 New helper: fetch current user role from Firestore root mirror */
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

  /** 🔹 Fetch current user's assigned business location id (from Users/{uid}) */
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