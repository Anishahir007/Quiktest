import { Firestore, collection, getDocs, query, limit } from '@angular/fire/firestore';

/** Default page size for ledger tables (Firestore reads are capped by one-shot fetch per open; UI shows 10 rows per page). */
export const LEDGER_PAGE_SIZE = 10;

/**
 * Single read of a store subcollection (no realtime listener → avoids repeated snapshot reads / quota churn).
 */
export async function fetchStoreSubcollectionOnce(
  firestore: Firestore,
  storeId: string,
  collectionName: string
): Promise<any[]> {
  const snap = await getDocs(query(collection(firestore, 'stores', storeId, collectionName), limit(2000)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
