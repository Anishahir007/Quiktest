import { inject } from '@angular/core';
import { CanMatchFn, Router, UrlSegment, UrlTree } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

type StoreType = 'retailer' | 'wholesaler' | 'manufacturer';

// ✅ Cache — same slug ke liye Firestore baar baar hit nahi hogi
const storeTypeCache = new Map<string, Promise<StoreType>>();

function getSlugFromUrl(router: Router, segments: UrlSegment[]): string | null {
  const fromRouterUrl = router.url.match(/\/stores\/([^/]+)/)?.[1];
  if (fromRouterUrl) return fromRouterUrl;

  const paths = (segments || []).map((s) => s.path);
  const storesIdx = paths.indexOf('stores');
  if (storesIdx >= 0 && paths[storesIdx + 1]) return paths[storesIdx + 1];

  const fromLocation = globalThis?.location?.pathname?.match(/\/stores\/([^/]+)/)?.[1];
  if (fromLocation) return fromLocation;

  return null;
}

// ✅ Exact match — substring match hataya
function resolveType(data: any): StoreType {
  const t = String(data?.type || '').toLowerCase().trim();
  if (t === 'manufacturer') return 'manufacturer';
  if (t === 'wholesaler') return 'wholesaler';
  return 'retailer';
}

function getStoreType(slug: string, firestore: Firestore): Promise<StoreType> {
  if (!storeTypeCache.has(slug)) {
    const promise = getDoc(doc(firestore, `stores/${slug}`))
      .then((snap) => resolveType(snap.data() || {}));
    storeTypeCache.set(slug, promise);
  }
  return storeTypeCache.get(slug)!;
}

// ✅ Factory — 9 aliases ek jagah se
function makeCanMatch(type: StoreType): CanMatchFn {
  return (_route, segments: UrlSegment[]) => {
    const router = inject(Router);
    const firestore = inject(Firestore);
    const slug = getSlugFromUrl(router, segments);

    // ✅ Retailer bug fix — null slug pe true nahi, false
    if (!slug) return false;

    return getStoreType(slug, firestore)
      .then((t) => t === type)
      .catch((err) => {
        // ✅ Error log + redirect — silently retailer pe nahi jayega
        console.error(`[CanMatch] store type fetch failed for "${slug}":`, err);
        return router.createUrlTree(['/not-found']) as UrlTree;
      });
  };
}

export const RetailerPosCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerPosCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerPosCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerProductCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerProductCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerProductCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerOrdersCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerOrdersCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerOrdersCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerPurchaseCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerPurchaseCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerPurchaseCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerCrmCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerCrmCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerCrmCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerUsersCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerUsersCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerUsersCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerKarigarKhataCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerKarigarKhataCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerKarigarKhataCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerJobSlipsCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerJobSlipsCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerJobSlipsCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerExpensesCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerExpensesCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerExpensesCanMatch: CanMatchFn = makeCanMatch('manufacturer');

export const RetailerCreditManagementCanMatch: CanMatchFn = makeCanMatch('retailer');
export const WholesalerCreditManagementCanMatch: CanMatchFn = makeCanMatch('wholesaler');
export const ManufacturerCreditManagementCanMatch: CanMatchFn = makeCanMatch('manufacturer');