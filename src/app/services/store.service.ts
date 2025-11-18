import { Injectable } from '@angular/core';
import { Firestore, collectionData, collection } from '@angular/fire/firestore';
import { Observable } from 'rxjs';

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
    return collectionData(storeRef, { idField: 'id' }) as Observable<Store[]>;
  }
}