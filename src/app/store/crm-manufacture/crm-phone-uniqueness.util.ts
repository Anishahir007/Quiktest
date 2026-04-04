import { collection, getDocs, Firestore } from '@angular/fire/firestore';

/**
 * Normalize phone for duplicate checks: digits only; last 10 digits when longer (e.g. +91 / leading 0).
 */
export function normalizeLeadPhoneForUniqueness(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

/**
 * Returns an existing customer document id if another lead already uses this phone, else null.
 */
export async function findExistingLeadIdWithPhone(
  firestore: Firestore,
  storeId: string,
  phone: string,
  excludeCustomerId?: string | null
): Promise<string | null> {
  const norm = normalizeLeadPhoneForUniqueness(phone);
  if (!norm || norm.length < 10) return null;
  const ref = collection(firestore, 'stores', storeId, 'customers');
  const snap = await getDocs(ref);
  for (const d of snap.docs) {
    if (excludeCustomerId && d.id === excludeCustomerId) continue;
    const p = (d.data() as any)?.phone;
    if (normalizeLeadPhoneForUniqueness(p) === norm) return d.id;
  }
  return null;
}

/** Normalized 10-digit keys already stored for the store (only valid-length phones). */
export async function fetchExistingNormalizedPhones(
  firestore: Firestore,
  storeId: string
): Promise<Set<string>> {
  const ref = collection(firestore, 'stores', storeId, 'customers');
  const snap = await getDocs(ref);
  const set = new Set<string>();
  for (const d of snap.docs) {
    const n = normalizeLeadPhoneForUniqueness((d.data() as any)?.phone);
    if (n.length >= 10) set.add(n);
  }
  return set;
}
