// src/app/store/layout/layout.component.ts
import {
  Component,
  OnInit,
  ElementRef,
  HostListener,
  ViewChild,
  NgZone,
  OnDestroy, // Ensure OnDestroy is imported
  signal, // Ensure signal is imported
  computed, // Ensure computed is imported
} from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute, Data } from '@angular/router';
import { filter, map, mergeMap } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import {
  Firestore,
  doc,
  onSnapshot, // Import onSnapshot for real-time updates
  collection,
  query, // Import query
  where, // Import where
  orderBy, // Import orderBy
  limit, // Import limit
  getDocs,
  getDoc,
  updateDoc, // Import updateDoc for marking as read
  DocumentData,
} from '@angular/fire/firestore';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { AuthService } from '../../services/auth.service';
import { PlanService } from '../../services/plan.service';
import { FormsModule } from '@angular/forms';

interface NavItem {
  label: string;
  icon?: string;
  route?: string;
  children?: NavItem[];
  isOpen?: boolean;
  allowedRoles?: string[];
  manufacturerOnly?: boolean;
  retailerWholesalerOnly?: boolean;
  /** Show only when store type is wholesaler */
  wholesalerOnly?: boolean;
  /** Optional: minimum plan required (starter/classic/pro); used for CRM, AI etc. */
  minPlan?: 'starter' | 'classic' | 'pro';
}

interface ProductRow {
  id: string;
  name?: string;
  sku?: string;
  photos?: string[];
}

// Define the notification type
interface NotificationDoc {
    id: string;
    type: string; // e.g., 'new_order'
    title: string;
    message: string;
    orderId?: string;
    isRead: boolean;
    createdAt: any; // Firestore Timestamp
}

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './layout.component.html',
  styleUrls: ['./layout.component.css']
})
export class LayoutComponent implements OnInit, OnDestroy {
  pageTitle = '';
  breadcrumbs: { label: string; link?: string }[] = [];
  isSidebarCollapsed = false;
  isMobileSidebarOpen = false;

  storeName: string = 'Loading...';
  avatarText: string = 'ST';
  avatarBgColor: string = '#eee';
  slug: string = '';
  currentTheme: string = 'classic'; // Track current store theme

  /** ===== Store public links ===== */
  readonly baseStoreDomain = 'https://quiklog.co';
  storeLinkBySlug: string = '';
  storeLinkByName: string = '';

  /** Profile menu state */
  profileMenuOpen = false;
  @ViewChild('profileMenu') profileMenuRef?: ElementRef<HTMLElement>;
  @ViewChild('avatarBtn') avatarBtnRef?: ElementRef<HTMLButtonElement>;

  /** ===== Notifications state ===== */
  notifications = signal<NotificationDoc[]>([]);
  unreadCount = computed(() => this.notifications().filter(n => !n.isRead).length);
  notificationsOpen = false;
  private notificationsSub: (() => void) | null = null;
  
  /** ===== Theme subscription ===== */
  private themeSub: (() => void) | null = null; 


  /** ===== Search state ===== */
  searchQuery = '';
  searchResults: ProductRow[] = [];
  searchLoading = false;
  private searchTimeout: any;
  products: ProductRow[] = [];

  /** ===== User role info ===== */
  userRole: string | null = null;   // normalized e.g. 'store-admin'
  userSlug: string | null = null;
  isManufacturer = false;
  /** Store type from store doc: retailer, wholesaler, manufacturer */
  storeType: string = '';
  /** Current plan from stores/{slug}/settings/plan (starter, classic, pro, free-trial). Used for retailerWholesalerOnly visibility. */
  currentPlan: string | null = null;

  /** ===== Nav items ===== */
  navItems: NavItem[] = [
    { label: 'Dashboard', icon: 'bi-speedometer2', route: '/', allowedRoles: ['store-admin','sales-person','inventory-manager','store-owner'] },
    {
      label: 'Products', icon: 'bi-box-seam', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner'], children: [
        { label: 'All Products', route: '/products', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'All Collections', route: '/products/collections', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'All Categories', route: '/products/categories', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Size Charts', route: '/products/size-charts', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        // Rack & Row Position: Classic & Pro only (starter/free-trial hide)
        { label: 'Rack & Row Position', route: '/products/rack-row-position', allowedRoles: ['store-admin','inventory-manager','store-owner'], minPlan: 'classic' },
      ]
    },
    {
      label: 'Orders', icon: 'bi-bag-check', isOpen: false, allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'], children: [
        { label: 'All Orders', route: '/orders', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] },
        { label: 'Draft Orders', route: '/orders/draft-orders', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] },
        { label: 'Credit Notes', route: '/orders/credit-notes', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] }
      ]
    },
    {
      // Boutique POS & Orders: only for retailer/wholesaler on Pro plan (hidden for starter/classic/free-trial)
      label: 'Boutique',
      icon: 'bi-scissors',
      isOpen: false,
      allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'],
      minPlan: 'pro',
      children: [
        { label: 'Boutique POS', route: '/boutique/pos', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'], minPlan: 'pro' },
        { label: 'Boutique Orders', route: '/boutique/orders', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'], minPlan: 'pro' }
      ]
    },
    {
      label: 'Customise',
      icon: 'bi-palette',
      isOpen: false,
      allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'],
      children: [
        { label: 'T-Shirt Designer', route: '/customise/designer', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'] },
        { label: 'Saved Designs', route: '/customise/saved-designs', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'] }
      ]
    },
    {
      label: 'Purchases', icon: 'bi-truck', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner'], children: [
        { label: 'All Purchases', route: '/purchase', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Purchase Returns', route: '/purchase/returns', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Vendors', route: '/purchase/vendor', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Agents', route: '/purchase/agent', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
      ]
    },
    {
      label: 'Manufacture Purchase', icon: 'bi-truck', isOpen: false, allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true, children: [
        { label: 'All Purchases', route: '/manufacture-purchase', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Vendors', route: '/manufacture-purchase/vendor', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Agents', route: '/manufacture-purchase/agent', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
      ]
    },
    {
      label: 'Manufacture Inventory', icon: 'bi-box-seam', route: '/manufacture-inventory', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'Manufacture Master', icon: 'bi-rulers', route: '/manufacture-size-master', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'Sampling', icon: 'bi-clipboard-data', route: '/manufacture-sampling', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'Sales Order', icon: 'bi-file-earmark-text', route: '/manufacture-sales-order', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'T&A Master', icon: 'bi-calendar-check', route: '/manufacture-ta-master', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'Requirement Sheets & BOM', icon: 'bi-diagram-3', route: '/manufacture-requirement', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    {
      label: 'Procurement & Sourcing', icon: 'bi-truck', route: '/manufacture-procurement', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true
    },
    { label: 'Karigar Khata', icon: 'bi-person-badge', route: '/karigar-khata', allowedRoles: ['store-admin','store-owner'], retailerWholesalerOnly: true },
    { label: 'Job Slips', icon: 'bi-file-earmark-text', route: '/job-slips', allowedRoles: ['store-admin','store-owner'], retailerWholesalerOnly: true },
    // CRM: only classic/pro plans; hidden for starter/free-trial
    { label: 'CRM', icon: 'bi-people', route: '/crm', allowedRoles: ['store-admin','sales-person','store-owner'], minPlan: 'classic' },
    { label: 'Credit Management', icon: 'bi-credit-card', route: '/credit-management', allowedRoles: ['store-admin','store-owner','inventory-manager'], wholesalerOnly: true },
    {
      label: 'Reports', icon: 'bi-page', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner'], children: [
        { label: 'All Reports', route: '/reports', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Analytics Report', route: '/report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Store Wise Report', route: '/store-wise-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Sales Person Report', route: '/sales-person-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'GST Report', route: '/gst-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
      ]
    },
    {
      label: 'Users', icon: 'bi-bag-user', isOpen: false, allowedRoles: ['store-admin','store-owner'], children: [
        { label: 'All Users', route: '/users', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Coupons', route: '/users/coupons', allowedRoles: ['store-admin','store-owner'] },
      ]
    },
    {
      label: 'Store Settings', icon: 'bi-gear', isOpen: false, allowedRoles: ['store-admin','store-owner'], children: [
        { label: 'Profile', route: '/settings/profile', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Theme', route: '/settings/theme', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Customisation', route: '/settings/customisation', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Domain Connection', route: '/settings/domain', allowedRoles: ['store-admin','store-owner'] },
        // { label: 'Taxation', route: '/settings/taxation', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Shipping', route: '/settings/shipping', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Invoices', route: '/settings/invoices', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Boutique Invoice', route: '/settings/boutique-invoice', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Locations', route: '/settings/locations', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Instagram Posts', route: '/settings/instagram-posts', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Email Broadcast', route: '/settings/email-broadcast', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Blog', route: '/settings/blog', allowedRoles: ['store-admin','store-owner'] },
      ]
    }
  ];

  visibleNavItems: NavItem[] = []; // filtered according to current userRole

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private firestore: Firestore,
    private authSvc: AuthService,
    private auth: Auth,
    private hostEl: ElementRef<HTMLElement>,
    private ngZone: NgZone,
    private planService: PlanService
  ) {}

  ngOnInit(): void {
    this.setRouteData(this.route);

    // Update breadcrumbs on navigation
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.route),
      map(r => {
        while (r.firstChild) r = r.firstChild;
        return r;
      }),
      mergeMap(r => r.data)
    ).subscribe((data: Data) => {
      this.pageTitle = data['title'] || '';
      const slug = this.route.snapshot.paramMap.get('slug');
      if (slug) {
        localStorage.setItem('storeSlug', slug);
        this.slug = slug;
        this.buildPublicLinks();
      }
      this.breadcrumbs = (data['breadcrumb'] || []).map((bc: any) => ({
        label: bc.label,
        link: bc.link !== undefined ? `/stores/${slug}/${bc.link}` : undefined
      }));
    });

    this.loadStoreNameRealtime();

    // Inject slug into nav routes
    const slug = this.route.snapshot.paramMap.get('slug');
    if (slug) {
      this.slug = slug;
      this.navItems = this.navItems.map(item => this.updateNavItemRoute(item, slug));
      this.buildPublicLinks();
      
      // 💡 Load notifications
      this.loadNotifications(slug);
      
      // Check if store is manufacturer
      this.checkStoreType(slug);
      
      // Load current theme
      this.loadCurrentTheme(slug);
    }

    this.visibleNavItems = [];
    this.loadProducts();
    this.loadCurrentUserRole();
  }

  // 💡 NEW: Notification Handlers
  loadNotifications(slug: string) {
      if (this.notificationsSub) this.notificationsSub(); // Clean up existing subscription

      const notifRef = collection(this.firestore, `stores/${slug}/notifications`);
      // Query for the latest 100 notifications
      const notifQuery = query(
          notifRef,
          orderBy('createdAt', 'desc'),
          limit(100) 
      );
      
      // Real-time listener
      this.notificationsSub = onSnapshot(notifQuery, (snapshot) => {
          this.ngZone.run(() => { 
              const list: NotificationDoc[] = [];
              snapshot.forEach(doc => {
                  list.push({ id: doc.id, ...(doc.data() as any) } as NotificationDoc);
              });
              this.notifications.set(list);
          });
      }, (error) => {
          console.error("Error loading notifications:", error);
      });
  }
  
  toggleNotifications() {
      this.notificationsOpen = !this.notificationsOpen;
      // You can add logic here to mark notifications as read if the menu is closed
  }

  async markNotificationAsRead(notification: NotificationDoc) {
      if (!this.slug || notification.isRead) return;
      
      // Close the menu immediately
      this.notificationsOpen = false;

      // Mark document as read
      const notifRef = doc(this.firestore, `stores/${this.slug}/notifications/${notification.id}`);
      try {
          await updateDoc(notifRef, { isRead: true });

          // Optional: Navigate to the order details page
          if (notification.orderId) {
             this.router.navigate([`/stores/${this.slug}/orders`], { queryParams: { orderId: notification.orderId } });
          }
      } catch(e) {
          console.error("Failed to mark notification as read:", e);
      }
  }


  private setRouteData(route: ActivatedRoute) {
    let child = route;
    while (child.firstChild) child = child.firstChild;
    const snapshotData = child.snapshot.data;
    this.pageTitle = snapshotData['title'] || '';
    const slug = route.snapshot.paramMap.get('slug') || '';
    this.slug = slug;

    this.breadcrumbs = (snapshotData['breadcrumb'] || []).map((bc: any) => ({
      label: bc.label,
      link: bc.link !== undefined ? `/stores/${slug}/${bc.link}` : undefined
    }));
  }

  updateNavItemRoute(item: NavItem, slug: string): NavItem {
    const updatedItem: NavItem = { ...item };
    if (item.route) updatedItem.route = `/stores/${slug}${item.route}`;
    if (item.children) {
      updatedItem.children = item.children.map(child => ({
        ...child,
        route: `/stores/${slug}${child.route}`,
        allowedRoles: child.allowedRoles
      }));
    }
    return updatedItem;
  }

  /** ====== Store realtime name + avatar + links ====== */
  loadStoreNameRealtime() {
    const slug = this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.storeName = 'Store Not Found';
      this.avatarText = 'ST';
      this.buildPublicLinks();
      return;
    }

    const storeDocRef = doc(this.firestore, 'stores', slug);
    onSnapshot(storeDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as any;
        this.storeName = data['name'] || 'quiklog';
        this.avatarText = this.storeName.substring(0, 2).toUpperCase();
        this.avatarBgColor = this.getRandomSoftColor();
      } else {
        this.storeName = 'Store Not Found';
        this.avatarText = 'ST';
      }
      this.buildPublicLinks();
    });
  }

  /** Load products for search */
  async loadProducts() {
    try {
      const colRef = collection(this.firestore, `stores/${this.slug}/products`);
      const snap = await getDocs(colRef);
      this.products = snap.docs.map(d => ({
        id: d.id,
        ...(d.data() as any)
      }));
    } catch (err) {
      console.error('Failed to load products for search', err);
    }
  }

  /** Load current user's role */
  loadCurrentUserRole() {
    onAuthStateChanged(this.auth, async (user) => {
      if (!user) {
        this.userRole = null;
        this.userSlug = null;
        this.applyRoleToNav();
        return;
      }
      try {
        const snap = await getDoc(doc(this.firestore, 'Users', user.uid));
        if (snap.exists()) {
          const data = snap.data() as any;
          this.userRole = (data?.userRole ?? '').toLowerCase(); // ✅ normalize
          this.userSlug = data?.slug ?? null;
        } else {
          this.userRole = null;
          this.userSlug = null;
        }
      } catch (e) {
        console.error('Failed to read user root mirror', e);
        this.userRole = null;
      } finally {
        this.ngZone.run(() => this.applyRoleToNav()); // ✅ trigger Angular change
      }
    });
  }

  /** Load current store theme with real-time updates */
  loadCurrentTheme(storeId: string) {
    // Clean up existing subscription
    if (this.themeSub) {
      this.themeSub();
      this.themeSub = null;
    }

    try {
      // First try settings subcollection with real-time listener
      const themeRef = doc(this.firestore, `stores/${storeId}/settings/theme`);
      
      this.themeSub = onSnapshot(themeRef, (themeSnap) => {
        if (themeSnap.exists()) {
          const themeData = themeSnap.data() as any;
          this.currentTheme = themeData['theme'] || 'classic';
        } else {
          // Fallback to store document
          const storeRef = doc(this.firestore, `stores/${storeId}`);
          getDoc(storeRef).then(storeSnap => {
            if (storeSnap.exists()) {
              const storeData = storeSnap.data() as any;
              this.currentTheme = storeData['theme'] || 'classic';
            } else {
              this.currentTheme = 'classic';
            }
            // Re-apply navigation filter after theme is loaded
            if (this.userRole) {
              this.ngZone.run(() => this.applyRoleToNav());
            }
          });
          return;
        }
        
        // Re-apply navigation filter after theme is loaded
        if (this.userRole) {
          this.ngZone.run(() => this.applyRoleToNav());
        }
      }, (error) => {
        console.error('Error in theme listener:', error);
        // Fallback to store document on error
        const storeRef = doc(this.firestore, `stores/${storeId}`);
        getDoc(storeRef).then(storeSnap => {
          if (storeSnap.exists()) {
            const storeData = storeSnap.data() as any;
            this.currentTheme = storeData['theme'] || 'classic';
          } else {
            this.currentTheme = 'classic';
          }
          if (this.userRole) {
            this.ngZone.run(() => this.applyRoleToNav());
          }
        });
      });
    } catch (error) {
      console.error('Error setting up theme listener:', error);
      this.currentTheme = 'classic';
    }
  }

  /** Apply role filter */
  applyRoleToNav() {
    const role = this.userRole;
    if (!role) {
      this.visibleNavItems = [];
      return;
    }

    const filterItem = (it: NavItem): boolean => {
      // Hide "Purchases" menu if store is a manufacturer (they should use "Manufacture Purchase" instead)
      if (this.isManufacturer && it.label === 'Purchases') {
        return false;
      }
      // Karigar Khata & Job Slips:
      // - Manufacturer: always visible
      // - Retailer/Wholesaler: only visible on Pro plan
      if (it.retailerWholesalerOnly) {
        if (!this.isManufacturer) {
          const isWholesaler = this.storeType.includes('wholesal');
          const isRetailer = !this.isManufacturer && !isWholesaler;
          if ((isRetailer || isWholesaler) && this.currentPlan !== 'pro') return false;
        }
      }
      // Check if manufacturer-only and store is not manufacturer
      if (it.manufacturerOnly && !this.isManufacturer) {
        return false;
      }
      // Credit Management: only for wholesaler stores
      if (it.wholesalerOnly && !this.storeType.includes('wholesal')) {
        return false;
      }
      // Plan-based visibility: if minPlan is set, hide for lower plans (starter/free-trial)
      if (it.minPlan && this.currentPlan) {
        const order: Record<string, number> = { 'free-trial': 0, starter: 1, classic: 2, pro: 3 };
        const current = order[this.currentPlan as keyof typeof order] ?? 0;
        const required = order[it.minPlan];
        if (current < required) return false;
      }
      // Check role-based access
      if (!it.allowedRoles || it.allowedRoles.length === 0) return true;
      return it.allowedRoles.includes(role);
    };

    this.visibleNavItems = this.navItems
      .filter(it => {
        // Hide "Purchases" if manufacturer (they use "Manufacture Purchase")
        if (this.isManufacturer && it.label === 'Purchases') {
          return false;
        }
        return true;
      })
      .map(it => {
        if (!it.children) return { ...it };
        // Filter children based on role and theme
        const children = (it.children || []).filter(c => {
          // Hide Instagram Posts if theme is not 'modern'
          if (c.label === 'Instagram Posts' && this.currentTheme !== 'modern') {
            return false;
          }
          // Hide Blog if theme is not 'minimal'
          if (c.label === 'Blog' && this.currentTheme !== 'minimal') {
            return false;
          }
          return filterItem(c);
        });
        return { ...it, children };
      })
      .filter(it => filterItem(it) || (it.children && it.children.length > 0));
  }

  /** ===== Search handlers ===== */
  onSearchChange() {
    clearTimeout(this.searchTimeout);
    if (!this.searchQuery.trim()) {
      this.searchResults = [];
      return;
    }

    this.searchLoading = true;
    this.searchTimeout = setTimeout(() => {
      const q = this.searchQuery.toLowerCase();
      this.searchResults = this.products
        .filter(p =>
          (p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q))
        )
        .slice(0, 8);
      this.searchLoading = false;
    }, 300);
  }

  onResultClick(r: ProductRow) {
    if (!r?.id) return;
    const canEditProducts = ['store-admin','inventory-manager','store-owner'].includes(this.userRole || '');
    const url = canEditProducts
      ? `/stores/${this.slug}/products/edit/${r.id}`
      : `/stores/${this.slug}/products/${r.id}`;
    this.router.navigateByUrl(url);
    this.clearSearch();
  }

  clearSearch() {
    this.searchQuery = '';
    this.searchResults = [];
  }

  /** ====== Public store links ====== */
  private buildPublicLinks(): void {
    const safeSlug = (this.slug || '').trim();
    const nameSlug = this.slugifyName(this.storeName);

    this.storeLinkBySlug = safeSlug
      ? `${this.baseStoreDomain}/${encodeURIComponent(safeSlug)}`
      : `${this.baseStoreDomain}`;

    this.storeLinkByName = nameSlug
      ? `${this.baseStoreDomain}/${encodeURIComponent(nameSlug)}`
      : `${this.baseStoreDomain}`;
  }

  private slugifyName(name: string): string {
    return (name || '')
      .toString()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .toLowerCase();
  }

  /** ====== Profile menu ====== */
  toggleProfileMenu(): void {
    this.profileMenuOpen = !this.profileMenuOpen;
  }
  closeProfileMenu(): void {
    this.profileMenuOpen = false;
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent) {
    if (!this.profileMenuOpen && !this.notificationsOpen) return;

    const target = ev.target as Node;
    const host = this.hostEl.nativeElement;

    if (!host.contains(target)) {
      this.closeProfileMenu();
      this.notificationsOpen = false; // Close notifications too
      return;
    }
    
    // Check if click is outside profile menu but inside the header area
    const profileMenu = this.profileMenuRef?.nativeElement;
    if (this.profileMenuOpen && profileMenu && !profileMenu.contains(target)) {
        // If click is not inside the menu, close it
        this.closeProfileMenu();
    }
  }

  /** ====== UI helpers ====== */
  isLast(index: number): boolean {
    return index === this.breadcrumbs.length - 1;
  }

  toggleSidebar() {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
  }

  toggleMobileSidebar() {
    this.isMobileSidebarOpen = !this.isMobileSidebarOpen;
  }

  closeMobileSidebar() {
    this.isMobileSidebarOpen = false;
  }

  toggleSubmenu(item: NavItem): void {
    item.isOpen = !item.isOpen;
  }

  logout(): void {
    this.closeProfileMenu();
    this.authSvc.logout().subscribe(() => {
      this.router.navigate(['/login']);
    });
  }

  getRandomSoftColor(): string {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 60%, 80%)`;
  }

  /** Build full URL for store nav: use as-is if already /stores/..., else prepend /stores/slug */
  getStoreNavLink(route: string | undefined): string | string[] {
    if (!route) return '#';
    if (route.startsWith('/stores/')) return route;
    if (!this.slug) return route;
    const path = route.replace(/^\//, '');
    return ['/stores', this.slug, path];
  }

  isRouteActive(item: NavItem): boolean {
    const currentUrl = this.router.url.split('?')[0];
    if (item.route) {
      const full = '/stores/' + this.slug + '/' + (item.route || '').replace(/^\//, '');
      return currentUrl === full || currentUrl === item.route;
    }
    if (item.children) return item.children.some(child => {
      const full = '/stores/' + this.slug + '/' + (child.route || '').replace(/^\//, '');
      return currentUrl === full || currentUrl === child.route;
    });
    return false;
  }

  private async checkStoreType(slug: string) {
    try {
      const storeDoc = await getDoc(doc(this.firestore, `stores/${slug}`));
      if (storeDoc.exists()) {
        const data = storeDoc.data() as any;
        const typeRaw = (data?.type || '').toLowerCase();
        this.storeType = typeRaw;
        this.isManufacturer = typeRaw.includes('manufactur');

        if (!this.isManufacturer) {
          const planData = await this.planService.getStorePlan(slug);
          this.currentPlan = (planData?.plan || '').toLowerCase() || null;
        } else {
          this.currentPlan = null;
        }
        
        // Update dashboard route by store type: retailer → dashboard, wholesaler → wholesaler-dashboard, manufacturer → manufacturer-dashboard
        const isWholesaler = typeRaw.includes('wholesal');
        this.navItems = this.navItems.map(item => {
          if (item.label === 'Dashboard') {
            if (this.isManufacturer) {
              return { ...item, route: `/stores/${slug}/manufacturer-dashboard` };
            }
            if (isWholesaler) {
              return { ...item, route: `/stores/${slug}/wholesaler-dashboard` };
            }
            return { ...item, route: `/stores/${slug}/dashboard` };
          }
          return item;
        });
        
        // Apply navigation filter after checking store type and plan
        this.applyRoleToNav();
      }
    } catch (e) {
      console.error('Failed to check store type', e);
    }
  }

  ngOnDestroy(): void {
    if (this.notificationsSub) this.notificationsSub(); // Clean up notification listener
    if (this.themeSub) this.themeSub(); // Clean up theme listener
  }
}