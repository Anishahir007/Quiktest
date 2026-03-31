import { Firestore, collection, getDocs, query, orderBy } from '@angular/fire/firestore';

export interface CrmTransportMasterRow {
  id: string;
  name: string;
  phone: string;
  gstNumber: string;
  mode: string;
  city: string;
  state: string;
  address: string;
}

export async function fetchTransportMastersForStore(
  firestore: Firestore,
  storeId: string
): Promise<CrmTransportMasterRow[]> {
  const ref = collection(firestore, `stores/${storeId}/transportMasters`);
  const q = query(ref, orderBy('name'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    return {
      id: d.id,
      name: String(data['name'] || ''),
      phone: String(data['phone'] || ''),
      gstNumber: String(data['gstNumber'] || ''),
      mode: String(data['mode'] || ''),
      city: String(data['city'] || ''),
      state: String(data['state'] || ''),
      address: String(data['address'] || '')
    };
  });
}
