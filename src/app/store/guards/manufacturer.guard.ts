import { inject } from '@angular/core';
import { CanActivateFn, ActivatedRouteSnapshot, Router } from '@angular/router';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

export const ManufacturerGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const firestore = inject(Firestore);
  const router = inject(Router);

  return new Promise<boolean>((resolve) => {
    // Get slug from URL first (most reliable for lazy-loaded routes)
    const url = router.url;
    let slug: string | null = null;
    const match = url.match(/\/stores\/([^\/]+)/);
    if (match && match[1]) {
      slug = match[1];
    }
    
    // Fallback: try to get from route params
    if (!slug) {
      slug = route.paramMap.get('slug');
    }
    
    // Fallback: try to get from parent route
    if (!slug) {
      let parent = route.parent;
      while (parent && !slug) {
        slug = parent.paramMap.get('slug');
        parent = parent.parent;
      }
    }
    
    if (!slug) {
      console.error('ManufacturerGuard: No slug found', { 
        url: router.url,
        routePath: route.routeConfig?.path,
        parentRoute: route.parent?.routeConfig?.path
      });
      // Don't block the route if slug not found - let other guards handle it
      // Just allow access and let the component handle the error
      return resolve(true);
    }

    console.log('ManufacturerGuard: Found slug', slug);

    getDoc(doc(firestore, `stores/${slug}`))
      .then((storeDoc) => {
        if (!storeDoc.exists()) {
          console.error('ManufacturerGuard: Store not found', slug);
          router.navigate(['/not-found']);
          return resolve(false);
        }

        const data = storeDoc.data() as any;
        const storeType = (data?.type || '').toLowerCase();
        const isManufacturer = storeType.includes('manufactur');

        // Get current path from route - check both url segments and route config
        const currentPath = route.url.map(segment => segment.path).join('/');
        const routePath = route.routeConfig?.path || '';
        
        console.log('ManufacturerGuard:', { slug, isManufacturer, currentPath, routePath });
        
        // Check if this is a manufacturer-only route (check current path and route path, and parent routes)
        let isManufacturerOnlyRoute = false;
        
        // Manufacturer-only routes: manufacture-purchase, manufacture-size-master, manufacture-sampling
        // (karigar-khata & job-slips are retailer/wholesaler only)
        if (currentPath.startsWith('manufacture-purchase') || 
            routePath === 'manufacture-purchase' ||
            currentPath.startsWith('manufacture-size-master') ||
            routePath === 'manufacture-size-master' ||
            currentPath.startsWith('manufacture-sampling') ||
            routePath === 'manufacture-sampling' ||
            currentPath.startsWith('manufacture-sales-order') ||
            routePath === 'manufacture-sales-order') {
          isManufacturerOnlyRoute = true;
        }
        
        // Also check parent routes for lazy-loaded modules
        let parent = route.parent;
        while (parent && !isManufacturerOnlyRoute) {
          const parentPath = parent.routeConfig?.path || '';
          if (
            parentPath === 'manufacture-purchase' ||
            parentPath === 'manufacture-size-master' ||
            parentPath === 'manufacture-sampling' ||
            parentPath === 'manufacture-sales-order'
          ) {
            isManufacturerOnlyRoute = true;
          }
          parent = parent.parent;
        }

        // Block non-manufacturers from accessing manufacturer-only routes
        if (isManufacturerOnlyRoute && !isManufacturer) {
          console.log('ManufacturerGuard: Non-manufacturer trying to access manufacturer-only route, redirecting');
          router.navigate([`/stores/${slug}/dashboard`], { replaceUrl: true });
          return resolve(false);
        }

        // Handle root redirect for manufacturer
        if (isManufacturer) {
          // Check if we're inside a manufacturer-only route module (lazy-loaded)
          let isInsideManufacturerModule = isManufacturerOnlyRoute;
          let parent = route.parent;
          while (parent && !isInsideManufacturerModule) {
            const parentPath = parent.routeConfig?.path || '';
            if (parentPath === 'manufacture-purchase' || parentPath === 'manufacture-size-master' || parentPath === 'manufacture-sampling' || parentPath === 'manufacture-sales-order') {
              isInsideManufacturerModule = true;
            }
            parent = parent.parent;
          }
          
          // If manufacturer trying to access root (empty path), but NOT inside a manufacturer module, redirect to manufacturer dashboard
          if (currentPath === '' && routePath === '' && !isInsideManufacturerModule) {
            console.log('ManufacturerGuard: Redirecting root to manufacturer-dashboard');
            router.navigate([`/stores/${slug}/manufacturer-dashboard`], { replaceUrl: true });
            return resolve(false);
          }
          // If manufacturer trying to access regular dashboard, redirect to manufacturer dashboard
          if (currentPath === 'dashboard' || routePath === 'dashboard') {
            console.log('ManufacturerGuard: Redirecting dashboard to manufacturer-dashboard');
            router.navigate([`/stores/${slug}/manufacturer-dashboard`], { replaceUrl: true });
            return resolve(false);
          }
          // Allow access to manufacturer dashboard
          if (currentPath === 'manufacturer-dashboard' || routePath === 'manufacturer-dashboard') {
            console.log('ManufacturerGuard: Allowing access to manufacturer-dashboard');
            return resolve(true);
          }
          // Allow access to other routes (products, orders, manufacture-purchase, etc.) for manufacturers
          console.log('ManufacturerGuard: Allowing access to other route');
          return resolve(true);
        } else {
          // If not manufacturer but trying to access manufacturer dashboard, redirect to regular dashboard
          if (currentPath === 'manufacturer-dashboard' || routePath === 'manufacturer-dashboard') {
            console.log('ManufacturerGuard: Non-manufacturer trying to access manufacturer-dashboard, redirecting');
            router.navigate([`/stores/${slug}/dashboard`], { replaceUrl: true });
            return resolve(false);
          }
          // Allow access to regular dashboard and other routes
          console.log('ManufacturerGuard: Allowing access for non-manufacturer');
          return resolve(true);
        }
      })
      .catch((e) => {
        console.error('ManufacturerGuard error', e);
        router.navigate(['/not-found']);
        resolve(false);
      });
  });
};

