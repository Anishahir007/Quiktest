import { inject } from '@angular/core';
import { CanMatchFn, Router, UrlSegment } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

type StoreType = 'retailer' | 'wholesaler' | 'manufacturer';

function getSlugFromUrl(router: Router, segments: UrlSegment[]): string | null {
  // 1) Preferred: current router URL
  const fromRouterUrl = router.url.match(/\/stores\/([^\/]+)/)?.[1];
  if (fromRouterUrl) return fromRouterUrl;

  // 2) CanMatch segments (on some refresh flows router.url may still be empty)
  const paths = (segments || []).map((s) => s.path);
  const storesIdx = paths.indexOf('stores');
  if (storesIdx >= 0 && paths[storesIdx + 1]) {
    return paths[storesIdx + 1];
  }

  // 3) Browser path fallback
  const fromLocation = globalThis?.location?.pathname?.match(/\/stores\/([^\/]+)/)?.[1];
  if (fromLocation) return fromLocation;

  return null;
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
  const slug = getSlugFromUrl(router, _segments);
  if (!slug) return true;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'retailer'))
      .catch(() => resolve(false));
  });
};

export const WholesalerPosCanMatch: CanMatchFn = (_route, _segments: UrlSegment[]) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlugFromUrl(router, _segments);
  if (!slug) return false;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'wholesaler'))
      .catch(() => resolve(false));
  });
};

export const ManufacturerPosCanMatch: CanMatchFn = (_route, _segments: UrlSegment[]) => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  const slug = getSlugFromUrl(router, _segments);
  if (!slug) return false;

  return new Promise<boolean>((resolve) => {
    getStoreType(slug, firestore)
      .then((type) => resolve(type === 'manufacturer'))
      .catch(() => resolve(false));
  });
};

// Product module matchers (same store-type logic, named separately for clarity)
export const RetailerProductCanMatch: CanMatchFn = RetailerPosCanMatch;
export const WholesalerProductCanMatch: CanMatchFn = WholesalerPosCanMatch;
export const ManufacturerProductCanMatch: CanMatchFn = ManufacturerPosCanMatch;

// Orders matchers (same logic, exported separately)
export const RetailerOrdersCanMatch: CanMatchFn = RetailerPosCanMatch;
export const WholesalerOrdersCanMatch: CanMatchFn = WholesalerPosCanMatch;
export const ManufacturerOrdersCanMatch: CanMatchFn = ManufacturerPosCanMatch;

