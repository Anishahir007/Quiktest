import { inject } from '@angular/core';
import { CanMatchFn, Router, UrlSegment } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

type StoreType = 'retailer' | 'wholesaler' | 'manufacturer';

function getSlugFromUrl(router: Router): string | null {
  const match = router.url.match(/\/stores\/([^\/]+)/);
  return match?.[1] || null;
}

async function getStoreType(
  slug: string,
  firestore: Firestore
): Promise<StoreType> {
  const snap = await getDoc(doc(firestore, `stores/${slug}`));
  const data = (snap.data() || {}) as any;
  const t = String(data?.type || '').toLowerCase();
  const isManufacturer = t.includes('manufactur');
  const isWholesaler = t.includes('wholesal');
  if (isManufacturer) return 'manufacturer';
  if (isWholesaler) return 'wholesaler';
  return 'retailer';
}

export const RetailerPosCanMatch: CanMatchFn = (_route, _segments: UrlSegment[]) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'retailer'))
      .catch(() => resolve(true)); // fallback: allow loading
  });
};

export const WholesalerPosCanMatch: CanMatchFn = (_route, _segments: UrlSegment[]) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'wholesaler'))
      .catch(() => resolve(false));
  });
};

export const ManufacturerPosCanMatch: CanMatchFn = (_route, _segments: UrlSegment[]) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlugFromUrl(router);
  if (!slug) return true;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'manufacturer'))
      .catch(() => resolve(false));
  });
};

