import { Injectable } from '@angular/core';
import { Firestore, collection, getDocs, query, limit } from '@angular/fire/firestore';
import { Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  currentUser$: any;

  constructor(private firestore: Firestore) { }

  getUsers(): Observable<any[]> {
    const usersRef = collection(this.firestore, 'Users');
    return from(getDocs(query(usersRef, limit(500)))).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any }))),
      map(users => users.filter(u =>
        (u as any).userRole === 'sales-manager' || (u as any).userRole === 'sales-associate'
      ))
    );
  }
}
