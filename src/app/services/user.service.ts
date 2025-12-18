import { Injectable } from '@angular/core';
import { Firestore, collection, collectionData } from '@angular/fire/firestore';
import { Observable, map } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  currentUser$: any;

  constructor(private firestore: Firestore) { }

  getUsers(): Observable<any[]> {
    const usersRef = collection(this.firestore, 'Users');
    return collectionData(usersRef, { idField: 'id' }).pipe(
      map(users => users.filter(u => 
        (u as any).userRole === 'sales-manager' || (u as any).userRole === 'sales-associate'
      ))
    );
  }
}
