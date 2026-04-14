import { Injectable } from '@angular/core';
import { Firestore, getDocs, collection } from '@angular/fire/firestore';
import { Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';

export interface Store {
  id: string;
  name: string;
  email: string;
  plan: string;
  status: string;
  createdAt: any;
}

@Injectable({ providedIn: 'root' })
export class StoreService {
  constructor(private firestore: Firestore) {}

  getStores(): Observable<Store[]> {
    const storeRef = collection(this.firestore, 'stores');
    return from(getDocs(storeRef)).pipe(
      map(snap => snap.docs.map(d => ({ id: d.id, ...d.data() as any })) as Store[])
    );
  }
}