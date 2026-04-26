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
  Timestamp,
  arrayUnion,
  DocumentData,
} from '@angular/fire/firestore';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { AuthService } from '../../services/auth.service';
import { PlanService } from '../../services/plan.service';
import {
  ACCOUNTS_WORKSPACE_KEY,
  LEGACY_ACCOUNTS_MODULE_KEYS,
  expandLegacyRoleModules,
} from '../../services/role-modules.config';

/** Top-level sidebar rows that duplicate entries under Accounts; hidden for manufacturer roles with `accounts.workspace`. */
const ACCOUNTS_WORKSPACE_HIDE_TOP_LEVEL_LABELS = new Set([
  'Products',
  'Orders',
  'Purchases',
  'Manufacture vendors & agents',
  'Job Cards',
  'Expenses',
  'Commission Tracker'
]);
import { FormsModule } from '@angular/forms';
import {
  normalizeStoreUserRole,
  isPaymentApprovalsViewerRole
} from '../payment-approvals/payment-approvals-role.guard';

interface NavItem {
  label: string;
  icon?: string;
  route?: string;
  children?: NavItem[];
  isOpen?: boolean;
  allowedRoles?: string[];
  /** When using dynamic roles, nav is filtered by this key (must be in role.modules) */
  moduleKey?: string;
  manufacturerOnly?: boolean;
  retailerWholesalerOnly?: boolean;
  /** Show only when store type is wholesaler */
  wholesalerOnly?: boolean;
  /** Show for wholesaler or manufacturer store types (e.g. Credit Management) */
  wholesaleOrManufacturerOnly?: boolean;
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
    purchaseId?: string;
    customerId?: string;
    reminderId?: string;
    sampleId?: string;
    isRead: boolean;
    createdAt: any; // Firestore Timestamp
    dismissedByUserIds?: string[];
}

function normalizeRoleForSampling(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  headerBackgroundColor = '#0c0c0c';
  headerBackgroundImage = '';
  headerBackgroundImageOpacity = 100;

  /** When set, user is a branch/location admin; show "LocationName (Main store name)" */
  userLocationId: string | null = null;
  /** Branch location name (from stores/{slug}/locations) when userLocationId is set */
  locationName: string = '';
  /** Display label for header/profile: branch → "LocationName (StoreName)", else StoreName */
  get displayStoreLabel(): string {
    if (this.userLocationId && this.locationName) {
      return `${this.locationName} (${this.storeName})`;
    }
    return this.storeName;
  }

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
  private baseNotifications: NotificationDoc[] = [];
  private reminderNotifications: NotificationDoc[] = [];
  private remindersRefreshTimer: any = null;
  currentUserId: string | null = null;
  
  /** ===== Theme subscription ===== */
  private themeSub: (() => void) | null = null;
  /** ===== Store name realtime subscription ===== */
  private storeNameSub: (() => void) | null = null;
  /** ===== Header customisation subscription ===== */
  private headerCustomSub: (() => void) | null = null;
  /** ===== Auth state subscription ===== */
  private authSub: (() => void) | null = null;


  /** ===== Search state ===== */
  searchQuery = '';
  searchResults: ProductRow[] = [];
  searchLoading = false;
  private searchTimeout: any;
  products: ProductRow[] = [];

  /** ===== User role info ===== */
  userRole: string | null = null;   // from Users/{uid}.userRole (lowercase)
  /** stores/{slug}/users/{uid} roleProfileName — e.g. custom role "Accounts Manager" */
  roleProfileNameForNav: string | null = null;
  /** When set, nav is filtered by role's modules (dynamic roles) */
  roleProfileId: string | null = null;
  allowedModules: Set<string> | null = null;
  /** Raw `modules[]` from Firestore (before expansion); used for Accounts workspace sidebar mode */
  roleModulesRaw: string[] | null = null;
  userSlug: string | null = null;
  isManufacturer = false;
  /** Store type from store doc: retailer, wholesaler, manufacturer */
  storeType: string = '';
  /** Current plan from stores/{slug}/settings/plan (starter, classic, pro, free-trial). Used for retailerWholesalerOnly visibility. */
  currentPlan: string | null = null;

  /** ===== Nav items ===== */
  navItems: NavItem[] = [
    { label: 'Dashboard', icon: 'bi-speedometer2', route: '/', moduleKey: 'dashboard', allowedRoles: ['store-admin','sales-person','inventory-manager','store-owner'] },
    {
      label: 'Products', icon: 'bi-box-seam', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner'], children: [
        { label: 'All Products', route: '/products', moduleKey: 'products.view', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'All Collections', route: '/products/collections', moduleKey: 'products.collections.view', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'All Categories', route: '/products/categories', moduleKey: 'products.categories.view', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Size Charts', route: '/products/size-charts', moduleKey: 'products.sizeCharts', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Rack & Row Position', route: '/products/rack-row-position', moduleKey: 'products.rackRow', allowedRoles: ['store-admin','inventory-manager','store-owner'], minPlan: 'classic' },
      ]
    },
    {
      label: 'Orders', icon: 'bi-bag-check', isOpen: false, allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner','accounts-manager','accounts-executive','account-manager','accounts'], children: [
        { label: 'All Orders', route: '/orders', moduleKey: 'orders.view', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] },
        { label: 'Sales Orders', route: '/orders/draft-orders', moduleKey: 'orders.draft', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] },
        { label: 'Credit Notes', route: '/orders/credit-notes', moduleKey: 'orders.creditNotes', allowedRoles: ['store-admin','inventory-manager','sales-person','store-owner'] },
        { label: 'Payment approvals', route: '/payment-approvals', moduleKey: 'orders.paymentApprovals', allowedRoles: ['store-admin','store-owner','accounts-manager','accounts-executive','account-manager','accounts'], manufacturerOnly: true }
      ]
    },
    {
      label: 'Boutique',
      icon: 'bi-scissors',
      isOpen: false,
      moduleKey: 'boutique',
      retailerWholesalerOnly: true,
      allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'],
      minPlan: 'pro',
      children: [
        { label: 'Boutique POS', route: '/boutique/pos', moduleKey: 'boutique', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'], minPlan: 'pro' },
        { label: 'Boutique Orders', route: '/boutique/orders', moduleKey: 'boutique', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'], minPlan: 'pro' }
      ]
    },
    {
      label: 'Customise',
      icon: 'bi-palette',
      isOpen: false,
      moduleKey: 'customise',
      retailerWholesalerOnly: true,
      allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'],
      children: [
        { label: 'T-Shirt Designer', route: '/customise/designer', moduleKey: 'customise', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'] },
        { label: 'Saved Designs', route: '/customise/saved-designs', moduleKey: 'customise', allowedRoles: ['store-admin','sales-person','store-owner','inventory-manager'] }
      ]
    },
    {
      label: 'Purchases', icon: 'bi-truck', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'], children: [
        { label: 'All Purchases', route: '/purchase', moduleKey: 'purchase.view', allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        { label: 'Add Purchase', route: '/purchase/add', moduleKey: 'purchase.create', allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        { label: 'Purchase Returns', route: '/purchase/returns', moduleKey: 'purchase.returns', allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        { label: 'Vendors', route: '/purchase/vendor', moduleKey: 'purchase.vendors', allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'], retailerWholesalerOnly: true },
        { label: 'Agents', route: '/purchase/agent', moduleKey: 'purchase.agents', allowedRoles: ['store-admin','inventory-manager','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'], retailerWholesalerOnly: true }
      ]
    },
    {
      label: 'Accounts',
      icon: 'bi-briefcase',
      isOpen: false,
      
      manufacturerOnly: true,
      allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'],
      children: [
        {
          label: 'Sales & invoice',
          isOpen: false,
          allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'],
          children: [
            { label: 'All Orders', route: '/orders', moduleKey: 'orders.view', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Sales orders', route: '/orders/draft-orders', moduleKey: 'orders.draft', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Tax invoices', route: '/accounts/tax-invoices', moduleKey: 'accounts.orderTaxInvoices', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Delivery challans', route: '/accounts/delivery-challans', moduleKey: 'accounts.orderTaxInvoices', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Debit notes (A/R)', route: '/accounts/debit-notes', moduleKey: 'accounts.receivable', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Debit & credit notes', route: '/orders/credit-notes', moduleKey: 'orders.creditNotes', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Payment receipts', route: '/accounts/total-payments', moduleKey: 'accounts.totalPayments', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Complete payments', route: '/accounts/complete-payments', moduleKey: 'accounts.completePayments', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Payment history', route: '/accounts/payment-history', moduleKey: 'accounts.completePayments', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Payment approvals', route: '/payment-approvals', moduleKey: 'orders.paymentApprovals', allowedRoles: ['store-admin','store-owner','accounts-manager','accounts-executive','account-manager','accounts'], manufacturerOnly: true }
          ]
        },
        { label: 'Payout receipt', route: '/accounts/payout-receipt', moduleKey: 'accounts.vendorLedger', allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        {
          label: 'Banking & payable',
          isOpen: false,
          allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'],
          children: [
            { label: 'Bank master', route: '/manufacture-purchase/bank-master', moduleKey: 'manufacture-purchase.banks', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
            { label: 'A/C payable', route: '/accounts/payables', moduleKey: 'accounts.payable', allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'A/C receivable', route: '/accounts/receivables', moduleKey: 'accounts.receivable', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'TDS / TCS report', route: '/accounts/tds-tcs-report', moduleKey: 'accounts.payable', allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Journal vouchers', route: '/accounts/journal-vouchers', moduleKey: 'accounts.payable', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] }
          ]
        },
        { label: 'Profit & loss', route: '/accounts/profit-loss', moduleKey: 'accounts.profitLoss', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        { label: 'Balance sheet', route: '/accounts/balance-sheet', moduleKey: 'accounts.profitLoss', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        {
          label: 'Ledger',
          isOpen: false,
          allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'],
          children: [
            { label: 'Customer payment ledger', route: '/accounts/customer-payments', moduleKey: 'accounts.customerLedger', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Vendor payment ledger', route: '/accounts/vendor-payments', moduleKey: 'accounts.vendorLedger', allowedRoles: ['store-admin','store-owner','inventory-manager','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
            { label: 'Agent payment ledger', route: '/accounts/agent-payments', moduleKey: 'accounts.vendorLedger', allowedRoles: ['store-admin','store-owner','account-manager','accounts-manager','account-executive','accounts-executive','accounts'], manufacturerOnly: true }
          ]
        },
        { label: 'Sales commission tracker', route: '/sales-person-commission-tracker', moduleKey: 'sales-person-commission-tracker', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'] },
        { label: 'Agent commission tracker', route: '/agent-commission-tracker', moduleKey: 'sales-person-commission-tracker', allowedRoles: ['store-admin','store-owner','inventory-manager','sales-person','account-manager','accounts-manager','account-executive','accounts-executive','accounts'], manufacturerOnly: true },
        { label: 'Vendors', route: '/manufacture-purchase/vendor', moduleKey: 'manufacture-purchase.vendors', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Agents', route: '/manufacture-purchase/agent', moduleKey: 'manufacture-purchase.agents.view', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Add / request agent', route: '/manufacture-purchase/agent/add', moduleKey: 'manufacture-purchase.agents.create', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Expenses', route: '/expenses', moduleKey: 'expenses.view', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Job Cards', route: '/manufacture-job-cards', moduleKey: 'manufacture-job-cards', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        
      ]
    },
    {
      label: 'Manufacture vendors & agents',
      icon: 'bi-building',
      isOpen: false,
      allowedRoles: ['store-admin','store-owner'],
      manufacturerOnly: true,
      children: [
        { label: 'Vendors', route: '/manufacture-purchase/vendor', moduleKey: 'manufacture-purchase.vendors', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Agents', route: '/manufacture-purchase/agent', moduleKey: 'manufacture-purchase.agents.view', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Add / request agent', route: '/manufacture-purchase/agent/add', moduleKey: 'manufacture-purchase.agents.create', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'Bank Master', route: '/manufacture-purchase/bank-master', moduleKey: 'manufacture-purchase.banks', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true }
      ]
    },
    { label: 'Manufacture Inventory', icon: 'bi-box-seam', route: '/manufacture-inventory', moduleKey: 'manufacture-inventory', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Manufacture Master', icon: 'bi-diagram-3', route: '/manufacture-master', moduleKey: 'manufacture-master', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Manufacture Size Chart', icon: 'bi-rulers', route: '/manufacture-size-master', moduleKey: 'manufacture-size-master', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Sampling', icon: 'bi-clipboard-data', route: '/manufacture-sampling', moduleKey: 'manufacture-sampling', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Sampling Approvals', icon: 'bi-patch-check', route: '/manufacture-sampling/approvals', moduleKey: 'manufacture-sampling-approvals', allowedRoles: ['store-admin','store-owner','designer-master','production-master','designer master','production master','desinger-master','desinger master'], manufacturerOnly: true },
    { label: 'Job Requirement', icon: 'bi-list-check', route: '/manufacture-job-requirement', moduleKey: 'manufacture-requirement', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Sales Order', icon: 'bi-file-earmark-text', route: '/manufacture-sales-order', moduleKey: 'manufacture-sales-order', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'T&A Master', icon: 'bi-calendar-check', route: '/manufacture-ta-master', moduleKey: 'manufacture-ta-master', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Requirement Sheets & BOM', icon: 'bi-diagram-3', route: '/manufacture-requirement', moduleKey: 'manufacture-requirement', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Procurement & Sourcing', icon: 'bi-truck', route: '/manufacture-procurement', moduleKey: 'manufacture-procurement', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Job Cards', icon: 'bi-kanban', route: '/manufacture-job-cards', moduleKey: 'manufacture-job-cards', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
    { label: 'Expenses', icon: 'bi-wallet2', route: '/expenses', moduleKey: 'expenses.view', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
    { label: 'Karigar Khata', icon: 'bi-person-badge', route: '/karigar-khata', moduleKey: 'karigar-khata.view', allowedRoles: ['store-admin','store-owner'], retailerWholesalerOnly: true },
    { label: 'Job Slips', icon: 'bi-file-earmark-text', route: '/job-slips', moduleKey: 'job-slips.view', allowedRoles: ['store-admin','store-owner'], retailerWholesalerOnly: true },
    
    { label: 'CRM', icon: 'bi-people', route: '/crm', moduleKey: 'crm.view', allowedRoles: ['store-admin','sales-person','store-owner'], minPlan: 'classic' },
    { label: 'CRM approvals', icon: 'bi-check2-square', route: '/crm/discount-approvals', moduleKey: 'crm.discountApprovals', allowedRoles: ['store-admin','store-owner'], minPlan: 'classic' },
    { label: 'Transport master', icon: 'bi-truck-flatbed', route: '/crm/transport-master', moduleKey: 'crm.transportMaster', allowedRoles: ['store-admin','sales-person','store-owner'], manufacturerOnly: true, minPlan: 'classic' },
    {
      label: 'Credit Management',
      icon: 'bi-credit-card',
      isOpen: false,
      moduleKey: 'credit-management',
      allowedRoles: ['store-admin','store-owner','inventory-manager','accounts-manager','accounts-executive','account-manager','accounts'],
      wholesaleOrManufacturerOnly: true,
      children: [
        {
          label: 'Credit Management',
          route: '/credit-management',
          moduleKey: 'credit-management',
          allowedRoles: ['store-admin','store-owner','inventory-manager','accounts-manager','accounts-executive','account-manager','accounts'],
          wholesaleOrManufacturerOnly: true,
        },
        {
          label: 'Credit Approvals',
          route: '/credit-management/approvals',
          moduleKey: 'credit-management',
          allowedRoles: ['store-admin','store-owner','inventory-manager','accounts-manager','accounts-executive','account-manager','accounts'],
          wholesaleOrManufacturerOnly: true,
        }
      ]
    }, 
    {
      label: 'Reports', icon: 'bi-page', isOpen: false, allowedRoles: ['store-admin','inventory-manager','store-owner'], children: [
        { label: 'All Reports', route: '/reports', moduleKey: 'reports', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Analytics Report', route: '/report', moduleKey: 'report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Store Wise Report', route: '/store-wise-report', moduleKey: 'store-wise-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Sales Person Report', route: '/sales-person-report', moduleKey: 'sales-person-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Stock Chain Report', route: '/stock-chain-report', moduleKey: 'stock-chain-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
        { label: 'Manufacture Agent Report', route: '/manufacture-agent-report', moduleKey: 'manufacture-agent-report', allowedRoles: ['store-admin','store-owner'], manufacturerOnly: true },
        { label: 'GST Report', route: '/gst-report', moduleKey: 'gst-report', allowedRoles: ['store-admin','inventory-manager','store-owner'] },
      ]
    },
    {
      label: 'Users', icon: 'bi-bag-user', isOpen: false, allowedRoles: ['store-admin','store-owner'], children: [
        { label: 'All Users', route: '/users', moduleKey: 'users.view', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Roles', route: '/users/roles', moduleKey: 'users.edit', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Coupons', route: '/users/coupons', moduleKey: 'users.coupons', allowedRoles: ['store-admin','store-owner'] },
      ]
    },
    {
      label: 'Store Settings', icon: 'bi-gear', isOpen: false, moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'], children: [
        { label: 'Profile', route: '/settings/profile', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Theme', route: '/settings/theme', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Catalog PDF', route: '/settings/catalog-pdf', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Barcode labels', route: '/settings/barcode-labels', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Customisation', route: '/settings/customisation', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Domain Connection', route: '/settings/domain', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Shipping', route: '/settings/shipping', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Invoices', route: '/settings/invoices', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Boutique Invoice', route: '/settings/boutique-invoice', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Locations', route: '/settings/locations', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Instagram Posts', route: '/settings/instagram-posts', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Email Broadcast', route: '/settings/email-broadcast', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
        { label: 'Blog', route: '/settings/blog', moduleKey: 'settings', allowedRoles: ['store-admin','store-owner'] },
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
        if (this.roleProfileId) {
          getDoc(doc(this.firestore, `stores/${slug}/roles/${this.roleProfileId}`)).then(roleSnap => {
            if (roleSnap.exists()) {
              const mods = roleSnap.data()['modules'] as string[] | undefined;
              this.roleModulesRaw = Array.isArray(mods) ? mods : null;
              this.allowedModules = this.expandRoleModulesWithLegacyManufacture(mods);
            } else {
              this.roleModulesRaw = null;
              this.allowedModules = null;
            }
            this.ngZone.run(() => this.applyRoleToNav());
          });
        }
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

      // Load custom header color (settings/customisation)
      this.loadHeaderCustomisation(slug);
      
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
              this.baseNotifications = list;
              this.mergeNotifications();
          });
      }, (error) => {
          console.error("Error loading notifications:", error);
      });
  }

  private mergeNotifications(): void {
    const merged = [...this.reminderNotifications, ...this.baseNotifications]
      .filter((n) => this.shouldShowNotificationForCurrentUser(n))
      .sort((a, b) => {
      const aTime = this.notificationMillis(a);
      const bTime = this.notificationMillis(b);
      return bTime - aTime;
    });
    this.notifications.set(merged.slice(0, 200));
  }

  private normalizedCurrentNavRole(): string {
    return normalizeStoreUserRole(this.roleProfileNameForNav || this.userRole || '');
  }

  private isSalesOrSalesManagerRole(): boolean {
    const r = this.normalizedCurrentNavRole();
    return r === 'sales person' || r === 'sales manager' || r === 'sales associate';
  }

  private isSampleNotification(n: NotificationDoc): boolean {
    const t = String(n?.type || '').toLowerCase();
    return !!String(n?.sampleId || '').trim() || t.includes('sample');
  }

  private shouldShowNotificationForCurrentUser(n: NotificationDoc): boolean {
    const uid = String(this.currentUserId || '').trim();
    const dismissedBy = Array.isArray(n?.dismissedByUserIds) ? n.dismissedByUserIds : [];
    if (uid && dismissedBy.includes(uid)) return false;
    if (this.isSampleNotification(n) && !!n?.isRead) return false;

    // Sales roles should focus on CRM reminders; hide sample notifications for them.
    if (this.isSalesOrSalesManagerRole() && this.isSampleNotification(n)) return false;

    return true;
  }

  private notificationMillis(n: NotificationDoc): number {
    const created = (n as any)?.createdAt;
    const dueDate = (n as any)?.dueDate;
    const createdMs = created?.toDate?.()?.getTime?.() ?? (created ? new Date(created).getTime() : 0);
    const dueMs = dueDate?.toDate?.()?.getTime?.() ?? (dueDate ? new Date(dueDate).getTime() : 0);
    return Math.max(createdMs || 0, dueMs || 0);
  }

  private startReminderNotificationsPolling(): void {
    this.stopReminderNotificationsPolling();
    if (!this.slug || !this.currentUserId) {
      this.reminderNotifications = [];
      this.mergeNotifications();
      return;
    }
    // First fetch immediately, then poll.
    this.refreshReminderNotifications();
    this.remindersRefreshTimer = setInterval(() => {
      this.refreshReminderNotifications();
    }, 30000);
  }

  private stopReminderNotificationsPolling(): void {
    if (this.remindersRefreshTimer) {
      clearInterval(this.remindersRefreshTimer);
      this.remindersRefreshTimer = null;
    }
  }

  private async refreshReminderNotifications(): Promise<void> {
    if (!this.slug || !this.currentUserId) {
      this.reminderNotifications = [];
      this.mergeNotifications();
      return;
    }
    try {
      const nowTs = Timestamp.now();
      const customersRef = collection(this.firestore, `stores/${this.slug}/customers`);
      const assignedSnap = await getDocs(query(customersRef, where('assignedToUserId', '==', this.currentUserId), limit(200)));
      const dueRows: NotificationDoc[] = [];

      for (const customerDoc of assignedSnap.docs) {
        const customerId = customerDoc.id;
        const customerData: any = customerDoc.data() || {};
        const customerName = String(
          customerData?.fullName ||
          `${String(customerData?.firstName || '').trim()} ${String(customerData?.lastName || '').trim()}`.trim() ||
          customerData?.phone ||
          'Lead'
        ).trim();
        const remindersRef = collection(this.firestore, `stores/${this.slug}/customers/${customerId}/reminders`);
        const dueSnap = await getDocs(query(remindersRef, where('dueDate', '<=', nowTs), orderBy('dueDate', 'desc'), limit(30)));

        for (const reminderDoc of dueSnap.docs) {
          const reminder: any = reminderDoc.data() || {};
          const dismissedBy: string[] = Array.isArray(reminder?.dismissedByUserIds) ? reminder.dismissedByUserIds : [];
          if (dismissedBy.includes(this.currentUserId)) continue;
          const dueDate = reminder?.dueDate || null;
          dueRows.push({
            id: `crm_reminder_${customerId}_${reminderDoc.id}`,
            type: 'crm_reminder_due',
            title: 'CRM Reminder Due',
            message: `${customerName}: ${String(reminder?.text || 'Reminder').trim()}`,
            customerId,
            reminderId: reminderDoc.id,
            isRead: false,
            createdAt: dueDate || reminder?.createdAt || nowTs
          });
        }
      }
      this.ngZone.run(() => {
        this.reminderNotifications = dueRows;
        this.mergeNotifications();
      });
    } catch (error) {
      console.error('Failed to refresh CRM reminder notifications', error);
    }
  }
  
  toggleNotifications() {
      this.notificationsOpen = !this.notificationsOpen;
      // You can add logic here to mark notifications as read if the menu is closed
  }

  async markNotificationAsRead(notification: NotificationDoc) {
      if (!this.slug) return;
      
      // Close the menu immediately
      this.notificationsOpen = false;

      try {
          if (notification.type === 'crm_reminder_due' && notification.customerId && notification.reminderId && this.currentUserId) {
            const reminderRef = doc(
              this.firestore,
              `stores/${this.slug}/customers/${notification.customerId}/reminders/${notification.reminderId}`
            );
            await updateDoc(reminderRef, {
              dismissedByUserIds: arrayUnion(this.currentUserId),
              lastDismissedAt: Timestamp.now()
            });
            await this.refreshReminderNotifications();
            this.router.navigate([`/stores/${this.slug}/crm/view/${notification.customerId}`]);
            return;
          }

          const isSample = this.isSampleNotification(notification);
          // Mark persisted notification document as read
          const notifRef = doc(this.firestore, `stores/${this.slug}/notifications/${notification.id}`);
          const markPatch: any = {};
          if (!notification.isRead) markPatch.isRead = true;
          if (this.currentUserId && (isSample || !notification.isRead)) {
            markPatch.dismissedByUserIds = arrayUnion(this.currentUserId);
          }
          if (Object.keys(markPatch).length) {
            await updateDoc(notifRef, markPatch);
          }
          if (isSample) {
            this.baseNotifications = this.baseNotifications.filter((x) => x.id !== notification.id);
            this.mergeNotifications();
          }
          if (notification.orderId) {
            this.router.navigate([`/stores/${this.slug}/orders`], { queryParams: { orderId: notification.orderId } });
          } else if (notification.purchaseId) {
            this.router.navigate([`/stores/${this.slug}/purchase/view/${notification.purchaseId}`]);
          } else if (notification.sampleId) {
            this.router.navigate([`/stores/${this.slug}/manufacture-sampling/approvals`], {
              queryParams: { sampleId: notification.sampleId }
            });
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
    if (item.route) {
      updatedItem.route = `/stores/${slug}${item.route}`;
    }
    if (item.children?.length) {
      updatedItem.children = item.children.map((child) => this.updateNavItemRoute(child, slug));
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
    if (this.storeNameSub) this.storeNameSub();
    this.storeNameSub = onSnapshot(storeDocRef, (docSnap) => {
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

  /** Load current user's role and location (for branch admin display) */
  loadCurrentUserRole() {
    if (this.authSub) this.authSub();
    this.authSub = onAuthStateChanged(this.auth, async (user) => {
      if (!user) {
        this.currentUserId = null;
        this.userRole = null;
        this.userSlug = null;
        this.roleProfileId = null;
        this.allowedModules = null;
        this.roleModulesRaw = null;
        this.userLocationId = null;
        this.locationName = '';
        this.roleProfileNameForNav = null;
        this.stopReminderNotificationsPolling();
        this.reminderNotifications = [];
        this.mergeNotifications();
        this.applyRoleToNav();
        return;
      }
      try {
        this.currentUserId = user.uid;
        const snap = await getDoc(doc(this.firestore, 'Users', user.uid));
        if (snap.exists()) {
          const data = snap.data() as any;
          this.userRole = (data?.userRole ?? '').toLowerCase();
          this.userSlug = data?.slug ?? null;
          this.roleProfileId = data?.roleProfileId ?? null;
          this.userLocationId = data?.locationId ?? null;
          if (this.roleProfileId && this.slug) {
            const roleSnap = await getDoc(doc(this.firestore, `stores/${this.slug}/roles/${this.roleProfileId}`));
            if (roleSnap.exists()) {
              const mods = roleSnap.data()['modules'] as string[] | undefined;
              this.roleModulesRaw = Array.isArray(mods) ? mods : null;
              this.allowedModules = this.expandRoleModulesWithLegacyManufacture(mods);
            } else {
              this.roleModulesRaw = null;
              this.allowedModules = null;
            }
          } else {
            this.roleModulesRaw = null;
            this.allowedModules = null;
          }
          this.roleProfileNameForNav = null;
          if (this.slug) {
            try {
              const suSnap = await getDoc(doc(this.firestore, `stores/${this.slug}/users/${user.uid}`));
              if (suSnap.exists()) {
                const su = suSnap.data() as any;
                this.roleProfileNameForNav = su.roleProfileName || su.role || null;
              }
            } catch (e) {
              console.warn('[Layout] Could not read store user for role name', e);
            }
          }
          await this.loadLocationNameIfNeeded();
        } else {
          this.userRole = null;
          this.userSlug = null;
          this.roleProfileId = null;
          this.allowedModules = null;
          this.roleModulesRaw = null;
          this.userLocationId = null;
          this.locationName = '';
          this.roleProfileNameForNav = null;
        }
      } catch (e) {
        console.error('Failed to read user root mirror', e);
        this.userRole = null;
        this.roleProfileId = null;
        this.allowedModules = null;
        this.roleModulesRaw = null;
        this.userLocationId = null;
        this.locationName = '';
        this.roleProfileNameForNav = null;
        this.currentUserId = user.uid;
      } finally {
        this.startReminderNotificationsPolling();
        this.ngZone.run(() => this.applyRoleToNav());
      }
    });
  }

  /** Payment approvals: root userRole, store role profile name, or modules list */
  private canSeePaymentApprovalsNav(): boolean {
    const rootNorm = normalizeStoreUserRole(this.userRole);
    const profileNorm = normalizeStoreUserRole(this.roleProfileNameForNav);
    if (
      (rootNorm && isPaymentApprovalsViewerRole(rootNorm)) ||
      (profileNorm && isPaymentApprovalsViewerRole(profileNorm))
    ) {
      return true;
    }
    if (this.allowedModules && this.allowedModules.size > 0) {
      return this.allowedModules.has('orders.paymentApprovals');
    }
    return false;
  }

  private canSeeSamplingApprovalsNav(): boolean {
    const roleCandidates = [
      normalizeRoleForSampling(this.userRole),
      normalizeRoleForSampling(this.roleProfileNameForNav),
    ];
    return roleCandidates.some((r) =>
      r === 'designer master' ||
      r === 'desinger master' ||
      r === 'production master'
    );
  }

  /**
   * Manufacturer accounts workspace should be visible only when role explicitly has
   * `accounts.workspace` (new) or legacy `accounts.*` module keys.
   */
  private hasExplicitAccountsWorkspaceAccess(): boolean {
    if (!this.isManufacturer) return false;
    if (!this.roleProfileId) return false;
    const raw = Array.isArray(this.roleModulesRaw) ? this.roleModulesRaw : [];
    if (!raw.length) return false;
    return raw.some(
      (k) =>
        k === ACCOUNTS_WORKSPACE_KEY ||
        k.startsWith('accounts.') ||
        LEGACY_ACCOUNTS_MODULE_KEYS.includes(k)
    );
  }

  /** CRM approvals: admin-only visibility in sidebar. */
  private canSeeCrmApprovalsNav(): boolean {
    const rootNorm = normalizeStoreUserRole(this.userRole);
    const profileNorm = normalizeStoreUserRole(this.roleProfileNameForNav);
    return rootNorm === 'store admin' || profileNorm === 'store admin' || rootNorm === 'admin' || profileNorm === 'admin';
  }

  /** Load branch location name when user has userLocationId (for "Location (Main)" display) */
  private async loadLocationNameIfNeeded(): Promise<void> {
    if (!this.slug || !this.userLocationId) {
      this.locationName = '';
      return;
    }
    try {
      const locSnap = await getDoc(doc(this.firestore, `stores/${this.slug}/locations/${this.userLocationId}`));
      const name = locSnap.exists() ? (locSnap.data() as any).name : null;
      this.ngZone.run(() => {
        this.locationName = (name || '').trim() || this.userLocationId || '';
      });
    } catch (e) {
      console.error('Failed to load location name', e);
      this.ngZone.run(() => {
        this.locationName = this.userLocationId || '';
      });
    }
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

  private loadHeaderCustomisation(storeId: string) {
    try {
      if (this.headerCustomSub) this.headerCustomSub();
      const customRef = doc(this.firestore, `stores/${storeId}/settings/customisation`);
      this.headerCustomSub = onSnapshot(customRef, (snap) => {
        if (!snap.exists()) {
          this.headerBackgroundColor = '#0c0c0c';
          return;
        }
        const d = snap.data() as any;
        const manual = String(d?.headerBackgroundColor || '').trim();
        const auto = String(d?.headerBackgroundAutoColor || '').trim();
        const image = String(d?.headerBackgroundImage || '').trim();
        const imageOpacityRaw = Number(d?.headerBackgroundImageOpacity ?? 100);
        const imageOpacity = Number.isFinite(imageOpacityRaw) ? Math.max(0, Math.min(100, imageOpacityRaw)) : 100;
        this.headerBackgroundImage = image;
        this.headerBackgroundImageOpacity = imageOpacity;
        this.headerBackgroundColor = manual || auto || '#0c0c0c';
      }, () => {
        this.headerBackgroundImage = '';
        this.headerBackgroundImageOpacity = 100;
        this.headerBackgroundColor = '#0c0c0c';
      });
    } catch {
      this.headerBackgroundImage = '';
      this.headerBackgroundImageOpacity = 100;
      this.headerBackgroundColor = '#0c0c0c';
    }
  }

  get headerStyles(): Record<string, string> {
    if (this.headerBackgroundImage) {
      const rgb = this.hexToRgb(this.headerBackgroundColor);
      const alpha = Math.max(0, Math.min(1, 1 - (this.headerBackgroundImageOpacity / 100)));
      const overlay = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`;
      return {
        backgroundColor: this.headerBackgroundColor,
        backgroundImage: `linear-gradient(${overlay}, ${overlay}), url(${this.headerBackgroundImage})`,
        // Two background layers: [overlay, image]
        // Ensure image always fills header even when source image is small.
        backgroundSize: '100% 100%, cover',
        backgroundPosition: 'center center, center center',
        backgroundRepeat: 'no-repeat, no-repeat'
      };
    }
    return { background: this.headerBackgroundColor };
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const clean = String(hex || '').trim().replace('#', '');
    const normalized = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padStart(6, '0').slice(0, 6);
    const num = Number.parseInt(normalized, 16);
    if (Number.isNaN(num)) return { r: 12, g: 12, b: 12 };
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  /**
   * Old roles used `manufacture-purchase` for PO/GRN; those screens live under `/purchase` now.
   * Expand so nav + guards still work for legacy role profiles.
   */
  private expandRoleModulesWithLegacyManufacture(mods: string[] | undefined): Set<string> {
    return expandLegacyRoleModules(mods);
  }

  /**
   * Manufacturer dynamic role with `accounts.workspace`: show Products/Orders/Purchases only under Accounts,
   * not as separate top-level rows (avoids duplicate sidebar noise).
   */
  private shouldHideDuplicateTopLevelForAccountsWorkspace(): boolean {
    if (!this.isManufacturer || !this.roleProfileId || !this.roleModulesRaw?.length) {
      return false;
    }
    return this.roleModulesRaw.includes(ACCOUNTS_WORKSPACE_KEY);
  }

  /** Apply role filter */
  applyRoleToNav() {
    const role = this.userRole;
    if (!role && !this.roleProfileId) {
      this.visibleNavItems = [];
      return;
    }

    const filterItem = (it: NavItem): boolean => {
      if (it.label === 'Accounts') {
        if (!this.isManufacturer) return false;
        if (this.roleProfileId) return this.hasExplicitAccountsWorkspaceAccess();
      }
      if (it.moduleKey === 'crm.discountApprovals') {
        return this.canSeeCrmApprovalsNav();
      }
      if (it.label === 'Sampling Approvals') {
        if (!this.isManufacturer) return false;
        if (!this.canSeeSamplingApprovalsNav()) return false;
        if (this.allowedModules && this.allowedModules.size > 0) {
          return this.allowedModules.has('manufacture-sampling-approvals');
        }
        return true;
      }
      // Manufacturer payment queue (see canSeePaymentApprovalsNav + role-modules.config)
      if (it.moduleKey === 'orders.paymentApprovals') {
        if (!this.isManufacturer) return false;
        return this.canSeePaymentApprovalsNav();
      }
      // Retail/wholesale-only nav rows (e.g. purchase vendors on /purchase, Karigar, Job Slips)
      if (it.retailerWholesalerOnly && this.isManufacturer) {
        return false;
      }
      // Karigar Khata & Job Slips:
      if (it.retailerWholesalerOnly) {
        if (!this.isManufacturer) {
          const isWholesaler = this.storeType.includes('wholesal');
          const isRetailer = !this.isManufacturer && !isWholesaler;
          if ((isRetailer || isWholesaler) && this.currentPlan !== 'pro') return false;
        }
      }
      if (it.manufacturerOnly && !this.isManufacturer) {
        return false;
      }
      if (it.wholesaleOrManufacturerOnly) {
        const isWholesaler = this.storeType.includes('wholesal');
        if (!isWholesaler && !this.isManufacturer) {
          return false;
        }
      }
      if (it.wholesalerOnly && !this.storeType.includes('wholesal')) {
        return false;
      }
      if (it.minPlan && this.currentPlan) {
        const order: Record<string, number> = { 'free-trial': 0, starter: 1, classic: 2, pro: 3 };
        const current = order[this.currentPlan as keyof typeof order] ?? 0;
        const required = order[it.minPlan];
        if (current < required) return false;
      }
      // Dynamic role: filter by module key
      if (this.allowedModules && this.allowedModules.size > 0) {
        if (it.children && it.children.length > 0) {
          return it.children.some(c => filterItem(c));
        }
        if (it.moduleKey) {
          if (this.allowedModules.has(it.moduleKey)) return true;
          const collKeys = ['products.collections.view', 'products.collections.create', 'products.collections.edit'];
          if (it.moduleKey === 'products.collections.view' && collKeys.some((k) => this.allowedModules!.has(k))) {
            return true;
          }
          const catKeys = ['products.categories.view', 'products.categories.create', 'products.categories.edit'];
          if (it.moduleKey === 'products.categories.view' && catKeys.some((k) => this.allowedModules!.has(k))) {
            return true;
          }
          // Backward compatibility: old roles with purchase.edit should still see split purchase nav.
          if (
            this.allowedModules.has('purchase.edit') &&
            ['purchase.create', 'purchase.edit', 'purchase.returns', 'purchase.vendors', 'purchase.agents'].includes(it.moduleKey)
          ) {
            return true;
          }
          if (this.allowedModules.has('karigar-khata') && String(it.moduleKey).startsWith('karigar-khata.')) {
            return true;
          }
          if (this.allowedModules.has('job-slips') && String(it.moduleKey).startsWith('job-slips.')) {
            return true;
          }
          // Legacy bundle `manufacture-purchase` granted PO UI; those routes now use purchase.* keys.
          if (
            this.allowedModules.has('manufacture-purchase') &&
            ['purchase.view', 'purchase.create', 'purchase.returns'].includes(it.moduleKey)
          ) {
            return true;
          }
          if (
            this.allowedModules.has('manufacture-purchase.vendor') &&
            (it.moduleKey === 'manufacture-purchase.vendors' ||
              String(it.moduleKey || '').startsWith('manufacture-purchase.agents'))
          ) {
            return true;
          }
          const mfgAgentViewKeys = ['manufacture-purchase.agents.view', 'manufacture-purchase.agents.edit'];
          if (
            it.moduleKey === 'manufacture-purchase.agents.view' &&
            mfgAgentViewKeys.some((k) => this.allowedModules!.has(k))
          ) {
            return true;
          }
          const mfgAgentCreateKeys = ['manufacture-purchase.agents.create', 'manufacture-purchase.agents.edit'];
          if (
            it.moduleKey === 'manufacture-purchase.agents.create' &&
            mfgAgentCreateKeys.some((k) => this.allowedModules!.has(k))
          ) {
            return true;
          }
          if (this.allowedModules.has('crm') && String(it.moduleKey).startsWith('crm.')) {
            return true;
          }
          return false;
        }
        return true;
      }
      // Legacy: allowedRoles
      if (!it.allowedRoles || it.allowedRoles.length === 0) return true;
      return it.allowedRoles.includes(role!);
    };

    const baseNav = this.shouldHideDuplicateTopLevelForAccountsWorkspace()
      ? this.navItems.filter((it) => !ACCOUNTS_WORKSPACE_HIDE_TOP_LEVEL_LABELS.has(it.label))
      : this.navItems;

    const mapVisibleTree = (it: NavItem): NavItem | null => {
      if (it.label === 'Instagram Posts' && this.currentTheme !== 'modern') return null;
      if (it.label === 'Blog' && this.currentTheme !== 'minimal') return null;
      if (!filterItem(it)) return null;

      const clone: NavItem = { ...it };
      if (it.children?.length) {
        const visibleChildren = it.children
          .map((child) => mapVisibleTree(child))
          .filter((child): child is NavItem => !!child);
        clone.children = visibleChildren;
      }
      return clone;
    };

    this.visibleNavItems = baseNav
      .map((it) => mapVisibleTree(it))
      .filter((it): it is NavItem => !!it);
  }

  /** For header buttons like POS (not in sidebar) */
  hasModuleAccess(moduleKey: string): boolean {
    if ((this.userRole || '').toLowerCase() === 'store-admin') return true;
    if (moduleKey === 'orders.paymentApprovals') {
      if (!this.isManufacturer) return false;
      return this.canSeePaymentApprovalsNav();
    }
    if (this.allowedModules && this.allowedModules.size > 0) {
      if (this.allowedModules.has(moduleKey)) return true;
      if (moduleKey.startsWith('crm.') && this.allowedModules.has('crm')) return true;
      if (moduleKey.startsWith('karigar-khata.') && this.allowedModules.has('karigar-khata')) return true;
      if (moduleKey.startsWith('job-slips.') && this.allowedModules.has('job-slips')) return true;
      if (
        moduleKey === 'manufacture-purchase.agents.view' &&
        (this.allowedModules.has('manufacture-purchase.agents.view') ||
          this.allowedModules.has('manufacture-purchase.agents.edit'))
      ) {
        return true;
      }
      if (
        moduleKey === 'manufacture-purchase.agents.create' &&
        (this.allowedModules.has('manufacture-purchase.agents.create') ||
          this.allowedModules.has('manufacture-purchase.agents.edit'))
      ) {
        return true;
      }
      if (moduleKey === 'manufacture-purchase.agents.edit' && this.allowedModules.has('manufacture-purchase.agents.edit')) {
        return true;
      }
      return false;
    }
    return true; // legacy mode: keep existing behavior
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
    if (this.notificationsSub) this.notificationsSub();
    this.stopReminderNotificationsPolling();
    if (this.themeSub) this.themeSub();
    if (this.storeNameSub) this.storeNameSub();
    if (this.headerCustomSub) this.headerCustomSub();
    if (this.authSub) this.authSub();
  }
}