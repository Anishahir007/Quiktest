// src/app/store/layout/layout.component.ts
import {
  Component,
  OnInit,
  ElementRef,
  HostListener,
  ViewChild,
  NgZone,
  OnDestroy,
  AfterViewInit,
  signal,
  computed,
  ViewEncapsulation,
} from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute, Data } from '@angular/router';
import { filter, map, mergeMap } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import {
  Firestore,
  doc,
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getDoc,
  updateDoc,
  Timestamp,
  arrayUnion,
} from '@angular/fire/firestore';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { AuthService } from '../../services/auth.service';
import { PlanService } from '../../services/plan.service';
import {
  ACCOUNTS_WORKSPACE_KEY,
  LEGACY_ACCOUNTS_MODULE_KEYS,
  expandLegacyRoleModules,
} from '../../services/role-modules.config';
import { FormsModule } from '@angular/forms';
import {
  normalizeStoreUserRole,
  isPaymentApprovalsViewerRole,
} from '../payment-approvals/payment-approvals-role.guard';

/** Top-level sidebar rows hidden for manufacturer roles with accounts.workspace. */
const ACCOUNTS_WORKSPACE_HIDE_TOP_LEVEL_LABELS = new Set([
  'Products',
  'Orders',
  'Purchases',
  'Vendors & Agents',
  'Job Cards',
  'Expenses',
  'Commission Tracker',
]);

interface NavItem {
  label: string;
  icon?: string;
  route?: string;
  children?: NavItem[];
  isOpen?: boolean;
  allowedRoles?: string[];
  moduleKey?: string;
  manufacturerOnly?: boolean;
  retailerWholesalerOnly?: boolean;
  wholesalerOnly?: boolean;
  wholesaleOrManufacturerOnly?: boolean;
  minPlan?: 'starter' | 'classic' | 'pro';
  sectionLabel?: string;
  shortcut?: string;
  sectionShortcut?: string;
}

interface ProductRow { id: string; name?: string; sku?: string; photos?: string[]; }

interface NotificationDoc {
  id: string; type: string; title: string; message: string;
  orderId?: string; purchaseId?: string; customerId?: string;
  reminderId?: string; sampleId?: string; isRead: boolean;
  createdAt: any; dismissedByUserIds?: string[];
}

function normalizeRoleForSampling(value: string | null | undefined): string {
  return String(value || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './layout.component.html',
  styleUrls: ['./layout.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class LayoutComponent implements OnInit, AfterViewInit, OnDestroy {

  pageTitle = '';
  breadcrumbs: { label: string; link?: string }[] = [];
  isSidebarCollapsed = false;
  isMobileSidebarOpen = false;

  mobileSearchOpen = false;
  mobileNotifOpen = false;
  @ViewChild('mobileSearchInput') mobileSearchInputRef?: ElementRef<HTMLInputElement>;

  storeName = 'Loading...'; avatarText = 'ST'; avatarBgColor = '#eee';
  slug = ''; currentTheme = 'classic';
  headerBackgroundColor = '#0c0c0c'; headerBackgroundImage = ''; headerBackgroundImageOpacity = 100;
  userLocationId: string | null = null; locationName = '';

  get displayStoreLabel(): string {
    return this.userLocationId && this.locationName
      ? `${this.locationName} (${this.storeName})` : this.storeName;
  }

  readonly baseStoreDomain = 'https://quiklog.co';
  storeLinkBySlug = ''; storeLinkByName = '';

  profileMenuOpen = false;
  @ViewChild('profileMenu') profileMenuRef?: ElementRef<HTMLElement>;
  @ViewChild('avatarBtn')   avatarBtnRef?:  ElementRef<HTMLButtonElement>;

  notifications  = signal<NotificationDoc[]>([]);
  unreadCount    = computed(() => this.notifications().filter(n => !n.isRead).length);
  notificationsOpen = false;
  private notificationsSub: (() => void) | null = null;
  private baseNotifications: NotificationDoc[] = [];
  private reminderNotifications: NotificationDoc[] = [];
  private remindersRefreshTimer: any = null;
  currentUserId: string | null = null;

  private themeSub:        (() => void) | null = null;
  private storeNameSub:    (() => void) | null = null;
  private headerCustomSub: (() => void) | null = null;
  private authSub:         (() => void) | null = null;

  searchQuery = ''; searchResults: ProductRow[] = []; searchLoading = false;
  private searchTimeout: any;
  products: ProductRow[] = [];

  userRole: string | null = null; roleProfileNameForNav: string | null = null;
  roleProfileId: string | null = null; allowedModules: Set<string> | null = null;
  roleModulesRaw: string[] | null = null; userSlug: string | null = null;
  isManufacturer = false; storeType = ''; currentPlan: string | null = null;

  private touchStartX = 0; private touchStartY = 0;
  private readonly SWIPE_THRESHOLD = 60; private readonly SWIPE_Y_MAX = 80;
  private boundTouchStart!: (e: TouchEvent) => void;
  private boundTouchEnd!:   (e: TouchEvent) => void;

  private readonly ITEM_SHORTCUT_MAP: Record<string, string> = {
    KeyD: 'Dashboard', KeyP: 'Products', KeyO: 'Orders', KeyC: 'CRM', KeyR: 'Reports',
  };
  private readonly SECTION_SHORTCUT_MAP: Record<string, string> = {
    Digit1: 'Catalogue',   Digit2: 'Sales',       Digit3: 'Storefront',
    Digit4: 'Supply Chain',Digit5: 'Manufacture',  Digit6: 'Finance',
    Digit7: 'Marketing',   Digit8: 'Insights',     Digit9: 'Admin',
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // NAV ITEMS — clean module-first structure
  // ═══════════════════════════════════════════════════════════════════════════
  navItems: NavItem[] = [

    // ─────────────────────────────────────────────────────────────────────
    // HOME
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Dashboard', icon: 'bi-speedometer2', route: '/',
      moduleKey: 'dashboard', shortcut: 'D',
      allowedRoles: ['store-admin', 'sales-person', 'inventory-manager', 'store-owner'],
    },

    // ─────────────────────────────────────────────────────────────────────
    // CATALOGUE — everything about products
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Products', icon: 'bi-box-seam', isOpen: false, shortcut: 'P',
      sectionLabel: 'Catalogue', sectionShortcut: 'Shift+1',
      allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'],
      children: [
        { label: 'All Products',       route: '/products',                   moduleKey: 'products.view',             allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Collections',        route: '/products/collections',       moduleKey: 'products.collections.view', allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Categories',         route: '/products/categories',        moduleKey: 'products.categories.view',  allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Size Charts',        route: '/products/size-charts',       moduleKey: 'products.sizeCharts',       allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Rack & Row Position',route: '/products/rack-row-position', moduleKey: 'products.rackRow',          allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'], minPlan: 'classic' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    // SALES — orders, CRM, credit
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Orders', icon: 'bi-bag-check', isOpen: false, shortcut: 'O',
      sectionLabel: 'Sales', sectionShortcut: 'Shift+2',
      allowedRoles: ['store-admin', 'inventory-manager', 'sales-person', 'store-owner',
                     'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'],
      children: [
        { label: 'All Orders',        route: '/orders',             moduleKey: 'orders.view',             allowedRoles: ['store-admin', 'inventory-manager', 'sales-person', 'store-owner'] },
        { label: 'Sales Orders',      route: '/orders/draft-orders',moduleKey: 'orders.draft',            allowedRoles: ['store-admin', 'inventory-manager', 'sales-person', 'store-owner'] },
        { label: 'Credit Notes',      route: '/orders/credit-notes',moduleKey: 'orders.creditNotes',      allowedRoles: ['store-admin', 'inventory-manager', 'sales-person', 'store-owner'] },
        { label: 'Payment Approvals', route: '/payment-approvals',  moduleKey: 'orders.paymentApprovals', allowedRoles: ['store-admin', 'store-owner', 'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'], manufacturerOnly: true },
      ],
    },
    {
      label: 'CRM', icon: 'bi-people', isOpen: false, shortcut: 'C',
      sectionLabel: 'Sales', minPlan: 'classic',
      allowedRoles: ['store-admin', 'sales-person', 'store-owner'],
      children: [
        { label: 'All Leads',         route: '/crm',                       moduleKey: 'crm.view',              allowedRoles: ['store-admin', 'sales-person', 'store-owner'] },
        { label: 'Discount Approvals',route: '/crm/discount-approvals',    moduleKey: 'crm.discountApprovals', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Transport Master',  route: '/crm/transport-master',      moduleKey: 'crm.transportMaster',   allowedRoles: ['store-admin', 'sales-person', 'store-owner'], manufacturerOnly: true },
      ],
    },
    {
      label: 'Credit Management', icon: 'bi-credit-card', isOpen: false,
      sectionLabel: 'Sales', moduleKey: 'credit-management',
      allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'],
      wholesaleOrManufacturerOnly: true,
      children: [
        { label: 'Credit Accounts',  route: '/credit-management',           moduleKey: 'credit-management', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'], wholesaleOrManufacturerOnly: true },
        { label: 'Credit Approvals', route: '/credit-management/approvals', moduleKey: 'credit-management', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'], wholesaleOrManufacturerOnly: true },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    // STOREFRONT — public-facing retail features
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Boutique', icon: 'bi-scissors', isOpen: false,
      sectionLabel: 'Storefront', sectionShortcut: 'Shift+3',
      moduleKey: 'boutique', retailerWholesalerOnly: true, minPlan: 'pro',
      allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'],
      children: [
        { label: 'Boutique POS',    route: '/boutique/pos',    moduleKey: 'boutique', allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'], minPlan: 'pro' },
        { label: 'Boutique Orders', route: '/boutique/orders', moduleKey: 'boutique', allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'], minPlan: 'pro' },
      ],
    },
    {
      label: 'Customise', icon: 'bi-palette', isOpen: false,
      sectionLabel: 'Storefront',
      moduleKey: 'customise', retailerWholesalerOnly: true,
      allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'],
      children: [
        { label: 'T-Shirt Designer', route: '/customise/designer',      moduleKey: 'customise', allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'] },
        { label: 'Saved Designs',    route: '/customise/saved-designs', moduleKey: 'customise', allowedRoles: ['store-admin', 'sales-person', 'store-owner', 'inventory-manager'] },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    // SUPPLY CHAIN — purchasing, artisans, job slips (retailer/wholesaler)
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Purchases', icon: 'bi-truck', isOpen: false,
      sectionLabel: 'Supply Chain', sectionShortcut: 'Shift+4',
      allowedRoles: ['store-admin', 'inventory-manager', 'store-owner',
                     'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
      children: [
        { label: 'All Purchases',    route: '/purchase',          moduleKey: 'purchase.view',    allowedRoles: ['store-admin', 'inventory-manager', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        { label: 'Add Purchase',     route: '/purchase/add',      moduleKey: 'purchase.create',  allowedRoles: ['store-admin', 'inventory-manager', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        { label: 'Purchase Returns', route: '/purchase/returns',  moduleKey: 'purchase.returns', allowedRoles: ['store-admin', 'inventory-manager', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        { label: 'Vendors',          route: '/purchase/vendor',   moduleKey: 'purchase.vendors', allowedRoles: ['store-admin', 'inventory-manager', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'], retailerWholesalerOnly: true },
        { label: 'Agents',           route: '/purchase/agent',    moduleKey: 'purchase.agents',  allowedRoles: ['store-admin', 'inventory-manager', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'], retailerWholesalerOnly: true },
      ],
    },
    {
      label: 'Karigar Khata', icon: 'bi-person-badge', route: '/karigar-khata',
      sectionLabel: 'Supply Chain',
      moduleKey: 'karigar-khata.view', retailerWholesalerOnly: true,
      allowedRoles: ['store-admin', 'store-owner'],
    },
    {
      label: 'Job Slips', icon: 'bi-file-earmark-ruled', route: '/job-slips',
      sectionLabel: 'Supply Chain',
      moduleKey: 'job-slips.view', retailerWholesalerOnly: true,
      allowedRoles: ['store-admin', 'store-owner'],
    },

    // ─────────────────────────────────────────────────────────────────────
    // MANUFACTURE — all manufacturing modules grouped logically
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Vendors & Agents', icon: 'bi-building', isOpen: false,
      sectionLabel: 'Manufacture', sectionShortcut: 'Shift+5',
      manufacturerOnly: true,
      allowedRoles: ['store-admin', 'store-owner'],
      children: [
        { label: 'Vendors',           route: '/manufacture-purchase/vendor',       moduleKey: 'manufacture-purchase.vendors',       allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Agents',            route: '/manufacture-purchase/agent',        moduleKey: 'manufacture-purchase.agents.view',   allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Add Agent',         route: '/manufacture-purchase/agent/add',   moduleKey: 'manufacture-purchase.agents.create', allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Bank Master',       route: '/manufacture-purchase/bank-master', moduleKey: 'manufacture-purchase.banks',         allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
      ],
    },
    {
      // Planning covers all design/timeline/structural setup before production
      label: 'Planning', icon: 'bi-diagram-3', isOpen: false,
      sectionLabel: 'Manufacture',
      manufacturerOnly: true,
      allowedRoles: ['store-admin', 'store-owner'],
      children: [
        { label: 'Manufacture Master',    route: '/manufacture-master',      moduleKey: 'manufacture-master',      allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Size Chart',            route: '/manufacture-size-master', moduleKey: 'manufacture-size-master', allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'T&A Master',            route: '/manufacture-ta-master',   moduleKey: 'manufacture-ta-master',   allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Requirement & BOM',     route: '/manufacture-requirement', moduleKey: 'manufacture-requirement', allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
      ],
    },
    {
      // Production covers the actual making — floor operations
      label: 'Production', icon: 'bi-gear-wide-connected', isOpen: false,
      sectionLabel: 'Manufacture',
      manufacturerOnly: true,
      allowedRoles: ['store-admin', 'store-owner', 'designer-master', 'production-master',
                     'designer master', 'production master', 'desinger-master', 'desinger master'],
      children: [
        { label: 'Inventory',          route: '/manufacture-inventory',             moduleKey: 'manufacture-inventory',        allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Sampling',           route: '/manufacture-sampling',              moduleKey: 'manufacture-sampling',         allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Sampling Approvals', route: '/manufacture-sampling/approvals',   moduleKey: 'manufacture-sampling-approvals',allowedRoles: ['store-admin', 'store-owner', 'designer-master', 'production-master', 'designer master', 'production master', 'desinger-master', 'desinger master'], manufacturerOnly: true },
        { label: 'Sampling Job Card',  route: '/manufacture-job-requirement',       moduleKey: 'manufacture-job-cards',        allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Procurement',        route: '/manufacture-procurement',           moduleKey: 'manufacture-procurement',      allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'Job Cards',          route: '/manufacture-job-cards',             moduleKey: 'manufacture-job-cards',        allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
      ],
    },
    {
      label: 'Sales Order', icon: 'bi-file-earmark-text', route: '/manufacture-sales-order',
      sectionLabel: 'Manufacture',
      moduleKey: 'manufacture-sales-order', manufacturerOnly: true,
      allowedRoles: ['store-admin', 'store-owner'],
    },

    // ─────────────────────────────────────────────────────────────────────
    // FINANCE — expenses, accounts, ledger, commissions
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Expenses', icon: 'bi-wallet2', route: '/expenses',
      sectionLabel: 'Finance', sectionShortcut: 'Shift+6',
      moduleKey: 'expenses.view',
      allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'],
    },
    {
      // Accounts workspace — manufacturer-only, role-gated via hasExplicitAccountsWorkspaceAccess
      label: 'Accounts', icon: 'bi-briefcase', isOpen: false,
      sectionLabel: 'Finance', manufacturerOnly: true,
      allowedRoles: ['store-admin', 'store-owner', 'inventory-manager',
                     'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
      children: [
        {
          label: 'Sales & Invoices', isOpen: false,
          allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person',
                         'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
          children: [
            { label: 'All Orders',         route: '/orders',                    moduleKey: 'orders.view',             allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Sales Orders',       route: '/orders/draft-orders',       moduleKey: 'orders.draft',            allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Tax Invoices',       route: '/accounts/tax-invoices',     moduleKey: 'accounts.orderTaxInvoices',allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Delivery Challans',  route: '/accounts/delivery-challans',moduleKey: 'accounts.orderTaxInvoices',allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Debit Notes (A/R)',  route: '/accounts/debit-notes',      moduleKey: 'accounts.receivable',     allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Credit Notes',       route: '/orders/credit-notes',       moduleKey: 'orders.creditNotes',      allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Payment Receipts',   route: '/accounts/total-payments',   moduleKey: 'accounts.totalPayments',  allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Complete Payments',  route: '/accounts/complete-payments',moduleKey: 'accounts.completePayments',allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Payment History',    route: '/accounts/payment-history',  moduleKey: 'accounts.completePayments',allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Payment Approvals',  route: '/payment-approvals',         moduleKey: 'orders.paymentApprovals', allowedRoles: ['store-admin', 'store-owner', 'accounts-manager', 'accounts-executive', 'account-manager', 'accounts'], manufacturerOnly: true },
          ],
        },
        {
          label: 'Banking & Payable', isOpen: false,
          allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person',
                         'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
          children: [
            { label: 'Bank Master',       route: '/manufacture-purchase/bank-master', moduleKey: 'manufacture-purchase.banks', allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
            { label: 'A/C Payable',       route: '/accounts/payables',               moduleKey: 'accounts.payable',           allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'A/C Receivable',    route: '/accounts/receivables',            moduleKey: 'accounts.receivable',        allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'TDS / TCS Report',  route: '/accounts/tds-tcs-report',         moduleKey: 'accounts.payable',           allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Journal Vouchers',  route: '/accounts/journal-vouchers',       moduleKey: 'accounts.payable',           allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
          ],
        },
        { label: 'Payout Receipt', route: '/accounts/payout-receipt', moduleKey: 'accounts.vendorLedger', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        { label: 'Profit & Loss',  route: '/accounts/profit-loss',    moduleKey: 'accounts.profitLoss',   allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        { label: 'Balance Sheet',  route: '/accounts/balance-sheet',  moduleKey: 'accounts.profitLoss',   allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
        {
          label: 'Ledger', isOpen: false,
          allowedRoles: ['store-admin', 'store-owner', 'inventory-manager',
                         'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
          children: [
            { label: 'Customer Ledger', route: '/accounts/customer-payments', moduleKey: 'accounts.customerLedger', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Vendor Ledger',   route: '/accounts/vendor-payments',   moduleKey: 'accounts.vendorLedger',   allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Agent Ledger',    route: '/accounts/agent-payments',    moduleKey: 'accounts.vendorLedger',   allowedRoles: ['store-admin', 'store-owner', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'], manufacturerOnly: true },
          ],
        },
        {
          label: 'Commission', isOpen: false,
          allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person',
                         'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'],
          children: [
            { label: 'Sales Commission', route: '/sales-person-commission-tracker', moduleKey: 'sales-person-commission-tracker', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'] },
            { label: 'Agent Commission', route: '/agent-commission-tracker',        moduleKey: 'sales-person-commission-tracker', allowedRoles: ['store-admin', 'store-owner', 'inventory-manager', 'sales-person', 'account-manager', 'accounts-manager', 'account-executive', 'accounts-executive', 'accounts'], manufacturerOnly: true },
          ],
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    // MARKETING — promotions, broadcasts, social
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Coupons', icon: 'bi-ticket-perforated', route: '/users/coupons',
      sectionLabel: 'Marketing', sectionShortcut: 'Shift+7',
      moduleKey: 'users.coupons',
      allowedRoles: ['store-admin', 'store-owner'],
    },
    {
      label: 'Email Broadcast', icon: 'bi-envelope-paper', route: '/settings/email-broadcast',
      sectionLabel: 'Marketing',
      moduleKey: 'settings',
      allowedRoles: ['store-admin', 'store-owner'],
    },
    {
      label: 'Instagram Posts', icon: 'bi-instagram', route: '/settings/instagram-posts',
      sectionLabel: 'Marketing',
      moduleKey: 'settings',
      allowedRoles: ['store-admin', 'store-owner'],
    },

    // ─────────────────────────────────────────────────────────────────────
    // INSIGHTS — all reports
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Reports', icon: 'bi-bar-chart-line', isOpen: false, shortcut: 'R',
      sectionLabel: 'Insights', sectionShortcut: 'Shift+8',
      allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'],
      children: [
        { label: 'All Reports',              route: '/reports',                  moduleKey: 'reports',                allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Analytics',               route: '/report',                   moduleKey: 'report',                 allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Store Wise',              route: '/store-wise-report',        moduleKey: 'store-wise-report',      allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Sales Person',           route: '/sales-person-report',      moduleKey: 'sales-person-report',    allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Stock Chain',            route: '/stock-chain-report',       moduleKey: 'stock-chain-report',     allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
        { label: 'Manufacture Agent',      route: '/manufacture-agent-report', moduleKey: 'manufacture-agent-report',allowedRoles: ['store-admin', 'store-owner'], manufacturerOnly: true },
        { label: 'GST',                    route: '/gst-report',               moduleKey: 'gst-report',             allowedRoles: ['store-admin', 'inventory-manager', 'store-owner'] },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    // ADMIN — users, roles, store settings
    // ─────────────────────────────────────────────────────────────────────
    {
      label: 'Users & Roles', icon: 'bi-person-gear', isOpen: false,
      sectionLabel: 'Admin', sectionShortcut: 'Shift+9',
      allowedRoles: ['store-admin', 'store-owner'],
      children: [
        { label: 'All Users', route: '/users',       moduleKey: 'users.view', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Roles',     route: '/users/roles', moduleKey: 'users.edit', allowedRoles: ['store-admin', 'store-owner'] },
      ],
    },
    {
      label: 'Store Settings', icon: 'bi-gear', isOpen: false,
      sectionLabel: 'Admin', moduleKey: 'settings',
      allowedRoles: ['store-admin', 'store-owner'],
      children: [
        { label: 'Profile',           route: '/settings/profile',         moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Theme',             route: '/settings/theme',           moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Catalog PDF',       route: '/settings/catalog-pdf',     moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Barcode Labels',    route: '/settings/barcode-labels',  moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Customisation',     route: '/settings/customisation',   moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Domain',            route: '/settings/domain',          moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Shipping',          route: '/settings/shipping',        moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Invoices',          route: '/settings/invoices',        moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Boutique Invoice',  route: '/settings/boutique-invoice',moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Locations',         route: '/settings/locations',       moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
        { label: 'Blog',              route: '/settings/blog',            moduleKey: 'settings', allowedRoles: ['store-admin', 'store-owner'] },
      ],
    },
  ];

  visibleNavItems: NavItem[] = [];

  constructor(
    private router: Router, private route: ActivatedRoute,
    private firestore: Firestore, private authSvc: AuthService,
    private auth: Auth, private hostEl: ElementRef<HTMLElement>,
    private ngZone: NgZone, private planService: PlanService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // LIFECYCLE
  // ═══════════════════════════════════════════════════════════════════════════

  ngOnInit(): void {
    this.setRouteData(this.route);

    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(() => this.route),
      map(r => { while (r.firstChild) r = r.firstChild; return r; }),
      mergeMap(r => r.data),
    ).subscribe((data: Data) => {
      this.pageTitle = data['title'] || '';
      const slug = this.route.snapshot.paramMap.get('slug');
      if (slug) {
        localStorage.setItem('storeSlug', slug);
        this.slug = slug;
        this.buildPublicLinks();
        if (this.roleProfileId) {
          getDoc(doc(this.firestore, `stores/${slug}/roles/${this.roleProfileId}`)).then(rs => {
            if (rs.exists()) {
              const mods = rs.data()['modules'] as string[] | undefined;
              this.roleModulesRaw = Array.isArray(mods) ? mods : null;
              this.allowedModules = this.expandRoleModulesWithLegacyManufacture(mods);
            } else { this.roleModulesRaw = null; this.allowedModules = null; }
            this.ngZone.run(() => this.applyRoleToNav());
          });
        }
      }
      this.breadcrumbs = (data['breadcrumb'] || []).map((bc: any) => ({
        label: bc.label,
        link: bc.link !== undefined ? `/stores/${slug}/${bc.link}` : undefined,
      }));
      this.closeAllPanels();
      this.isFullscreenPage = this.router.url.split('?')[0].match(/\/pos$|\/boutique\/pos$/) !== null;
    });

    this.loadStoreNameRealtime();
    const slug = this.route.snapshot.paramMap.get('slug');
    if (slug) {
      this.slug = slug;
      this.navItems = this.navItems.map(item => this.updateNavItemRoute(item, slug));
      this.buildPublicLinks();
      this.loadNotifications(slug);
      this.checkStoreType(slug);
      this.loadHeaderCustomisation(slug);
      this.loadCurrentTheme(slug);
    }
    this.isFullscreenPage = this.router.url.split('?')[0].match(/\/pos$|\/boutique\/pos$/) !== null;
    this.visibleNavItems = [];
    this.loadProducts();
    this.loadCurrentUserRole();
    const saved = localStorage.getItem('ql-sidebar-collapsed');
    if (saved !== null) this.isSidebarCollapsed = saved === 'true';

  }

  ngAfterViewInit(): void {
    this.boundTouchStart = this.onTouchStart.bind(this);
    this.boundTouchEnd   = this.onTouchEnd.bind(this);
    const host = this.hostEl.nativeElement;
    host.addEventListener('touchstart', this.boundTouchStart, { passive: true });
    host.addEventListener('touchend',   this.boundTouchEnd,   { passive: true });
  }

  ngOnDestroy(): void {
    if (this.notificationsSub) this.notificationsSub();
    this.stopReminderNotificationsPolling();
    [this.themeSub, this.storeNameSub, this.headerCustomSub, this.authSub].forEach(u => u?.());
    const host = this.hostEl.nativeElement;
    host.removeEventListener('touchstart', this.boundTouchStart);
    host.removeEventListener('touchend',   this.boundTouchEnd);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PANEL MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════

  private closeAllPanels(): void {
    this.isMobileSidebarOpen = false; this.mobileSearchOpen = false;
    this.mobileNotifOpen = false; this.profileMenuOpen = false;
    this.notificationsOpen = false; this.clearSearch();
  }

  isFullscreenPage = false;

  toggleMobileSearch(): void {
    if (this.mobileSearchOpen) { this.mobileSearchOpen = false; this.clearSearch(); return; }
    this.closeAllPanels(); this.mobileSearchOpen = true;
    setTimeout(() => this.mobileSearchInputRef?.nativeElement?.focus(), 80);
  }
  closeMobileSearch(event: MouseEvent): void {
    if (!(event.target as HTMLElement).closest('.ql-mobile-search-inner')) { this.mobileSearchOpen = false; this.clearSearch(); }
  }
  closeMobileSearchFull(): void { this.mobileSearchOpen = false; this.clearSearch(); }

  toggleMobileNotif(): void {
    if (this.mobileNotifOpen) { this.mobileNotifOpen = false; return; }
    this.closeAllPanels(); this.mobileNotifOpen = true;
  }
  closeMobileNotif(): void { this.mobileNotifOpen = false; }
  onMobileNotifBackdropClick(event: MouseEvent): void {
    if (!(event.target as HTMLElement).closest('.ql-mobile-notif-sheet')) this.mobileNotifOpen = false;
  }

  toggleNotifications(): void {
    this.notificationsOpen = !this.notificationsOpen;
    if (this.notificationsOpen) this.profileMenuOpen = false;
  }
  toggleMobileSidebar(): void {
    if (this.isMobileSidebarOpen) { this.isMobileSidebarOpen = false; return; }
    this.closeAllPanels(); this.isMobileSidebarOpen = true;
  }
  closeMobileSidebar(): void { this.isMobileSidebarOpen = false; }
  toggleSidebar(): void {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
    localStorage.setItem('ql-sidebar-collapsed', String(this.isSidebarCollapsed));
  }
  toggleProfileMenu(): void { this.profileMenuOpen = !this.profileMenuOpen; if (this.profileMenuOpen) this.notificationsOpen = false; }
  closeProfileMenu(): void { this.profileMenuOpen = false; }

  // ═══════════════════════════════════════════════════════════════════════════
  // SWIPE
  // ═══════════════════════════════════════════════════════════════════════════

  private onTouchStart(ev: TouchEvent): void { this.touchStartX = ev.touches[0].clientX; this.touchStartY = ev.touches[0].clientY; }
  private onTouchEnd(ev: TouchEvent): void {
    const dx = ev.changedTouches[0].clientX - this.touchStartX;
    const dy = Math.abs(ev.changedTouches[0].clientY - this.touchStartY);
    if (dy > this.SWIPE_Y_MAX || window.innerWidth > 768) return;
    if (dx > this.SWIPE_THRESHOLD && this.touchStartX < 30) { this.ngZone.run(() => { this.closeAllPanels(); this.isMobileSidebarOpen = true; }); }
    else if (dx < -this.SWIPE_THRESHOLD && this.isMobileSidebarOpen) { this.ngZone.run(() => { this.isMobileSidebarOpen = false; }); }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // KEYBOARD
  // ═══════════════════════════════════════════════════════════════════════════

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      if (this.mobileSearchOpen) { this.closeMobileSearchFull(); return; }
      if (this.mobileNotifOpen)  { this.mobileNotifOpen = false; return; }
      if (this.isMobileSidebarOpen) { this.isMobileSidebarOpen = false; return; }
      this.closeProfileMenu(); this.notificationsOpen = false; return;
    }
    const tag = (ev.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const code = ev.code;
    if (this.SECTION_SHORTCUT_MAP[code]) { ev.preventDefault(); this.scrollSidebarToSection(this.SECTION_SHORTCUT_MAP[code]); this.navigateToFirstItemInSection(this.SECTION_SHORTCUT_MAP[code]); return; }
    if (this.ITEM_SHORTCUT_MAP[code]) { ev.preventDefault(); this.navigateToItem(this.ITEM_SHORTCUT_MAP[code]); }
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (!this.profileMenuOpen && !this.notificationsOpen) return;
    const target = ev.target as Node;
    if (!this.hostEl.nativeElement.contains(target)) { this.closeProfileMenu(); this.notificationsOpen = false; return; }
    const profileMenu = this.profileMenuRef?.nativeElement;
    if (this.profileMenuOpen && profileMenu && !profileMenu.contains(target)) this.closeProfileMenu();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SEARCH
  // ═══════════════════════════════════════════════════════════════════════════

  onSearchChange(): void {
    clearTimeout(this.searchTimeout);
    const raw = this.searchQuery.trim();
    if (!raw) { this.searchResults = []; this.searchLoading = false; return; }
    this.searchLoading = true;
    this.searchTimeout = setTimeout(() => {
      const q = raw.toLowerCase();
      this.searchResults = this.products.filter(p => p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)).slice(0, 8);
      this.searchLoading = false;
    }, 250);
  }

  onResultClick(r: ProductRow): void {
    if (!r?.id) return;
    const canEdit = ['store-admin', 'inventory-manager', 'store-owner'].includes(this.userRole ?? '');
    this.router.navigateByUrl(canEdit ? `/stores/${this.slug}/products/edit/${r.id}` : `/stores/${this.slug}/products/${r.id}`);
    this.clearSearch();
  }

  clearSearch(): void { this.searchQuery = ''; this.searchResults = []; this.searchLoading = false; clearTimeout(this.searchTimeout); }

  // ═══════════════════════════════════════════════════════════════════════════
  // NOTIFICATIONS
  // ═══════════════════════════════════════════════════════════════════════════

  loadNotifications(slug: string): void {
    if (this.notificationsSub) this.notificationsSub();
    const q = query(collection(this.firestore, `stores/${slug}/notifications`), orderBy('createdAt', 'desc'), limit(100));
    this.notificationsSub = onSnapshot(q, snap => {
      this.ngZone.run(() => {
        const list: NotificationDoc[] = [];
        snap.forEach(d => list.push({ id: d.id, ...(d.data() as any) } as NotificationDoc));
        this.baseNotifications = list;
        this.mergeNotifications();
      });
    }, err => console.error('Error loading notifications:', err));
  }

  private mergeNotifications(): void {
    const merged = [...this.reminderNotifications, ...this.baseNotifications]
      .filter(n => this.shouldShowNotificationForCurrentUser(n))
      .sort((a, b) => this.notificationMillis(b) - this.notificationMillis(a));
    this.notifications.set(merged.slice(0, 200));
  }

  private normalizedCurrentNavRole(): string { return normalizeStoreUserRole(this.roleProfileNameForNav || this.userRole || ''); }
  private isSalesOrSalesManagerRole(): boolean { const r = this.normalizedCurrentNavRole(); return r === 'sales person' || r === 'sales manager' || r === 'sales associate'; }
  private isSampleNotification(n: NotificationDoc): boolean { return !!String(n?.sampleId || '').trim() || String(n?.type || '').toLowerCase().includes('sample'); }
  private shouldShowNotificationForCurrentUser(n: NotificationDoc): boolean {
    const uid = String(this.currentUserId || '').trim();
    const dismissed = Array.isArray(n?.dismissedByUserIds) ? n.dismissedByUserIds : [];
    if (uid && dismissed.includes(uid)) return false;
    if (this.isSampleNotification(n) && !!n?.isRead) return false;
    if (this.isSalesOrSalesManagerRole() && this.isSampleNotification(n)) return false;
    return true;
  }
  private notificationMillis(n: NotificationDoc): number {
    const c = (n as any)?.createdAt, d = (n as any)?.dueDate;
    return Math.max(c?.toDate?.()?.getTime?.() ?? (c ? new Date(c).getTime() : 0), d?.toDate?.()?.getTime?.() ?? (d ? new Date(d).getTime() : 0));
  }

  private startReminderNotificationsPolling(): void {
    this.stopReminderNotificationsPolling();
    if (!this.slug || !this.currentUserId) { this.reminderNotifications = []; this.mergeNotifications(); return; }
    this.refreshReminderNotifications();
    this.remindersRefreshTimer = setInterval(() => this.refreshReminderNotifications(), 30000);
  }
  private stopReminderNotificationsPolling(): void { if (this.remindersRefreshTimer) { clearInterval(this.remindersRefreshTimer); this.remindersRefreshTimer = null; } }

  private async refreshReminderNotifications(): Promise<void> {
    if (!this.slug || !this.currentUserId) { this.reminderNotifications = []; this.mergeNotifications(); return; }
    try {
      const nowTs = Timestamp.now();
      const assignedSnap = await getDocs(query(collection(this.firestore, `stores/${this.slug}/customers`), where('assignedToUserId', '==', this.currentUserId), limit(200)));
      const dueRows: NotificationDoc[] = [];
      for (const customerDoc of assignedSnap.docs) {
        const customerId = customerDoc.id;
        const cd: any = customerDoc.data() || {};
        const customerName = String(cd?.fullName || `${String(cd?.firstName || '').trim()} ${String(cd?.lastName || '').trim()}`.trim() || cd?.phone || 'Lead').trim();
        const dueSnap = await getDocs(query(collection(this.firestore, `stores/${this.slug}/customers/${customerId}/reminders`), where('dueDate', '<=', nowTs), orderBy('dueDate', 'desc'), limit(30)));
        for (const rd of dueSnap.docs) {
          const r: any = rd.data() || {};
          const dismissed: string[] = Array.isArray(r?.dismissedByUserIds) ? r.dismissedByUserIds : [];
          if (dismissed.includes(this.currentUserId!)) continue;
          dueRows.push({ id: `crm_reminder_${customerId}_${rd.id}`, type: 'crm_reminder_due', title: 'CRM Reminder Due', message: `${customerName}: ${String(r?.text || 'Reminder').trim()}`, customerId, reminderId: rd.id, isRead: false, createdAt: r?.dueDate || r?.createdAt || nowTs });
        }
      }
      this.ngZone.run(() => { this.reminderNotifications = dueRows; this.mergeNotifications(); });
    } catch (e) { console.error('Failed to refresh CRM reminder notifications', e); }
  }

  async markNotificationAsRead(notification: NotificationDoc): Promise<void> {
    if (!this.slug) return;
    this.notificationsOpen = false; this.mobileNotifOpen = false;
    try {
      if (notification.type === 'crm_reminder_due' && notification.customerId && notification.reminderId && this.currentUserId) {
        await updateDoc(doc(this.firestore, `stores/${this.slug}/customers/${notification.customerId}/reminders/${notification.reminderId}`), { dismissedByUserIds: arrayUnion(this.currentUserId), lastDismissedAt: Timestamp.now() });
        await this.refreshReminderNotifications();
        this.router.navigate([`/stores/${this.slug}/crm/view/${notification.customerId}`]); return;
      }
      const isSample = this.isSampleNotification(notification);
      const patch: any = {};
      if (!notification.isRead) patch.isRead = true;
      if (this.currentUserId && (isSample || !notification.isRead)) patch.dismissedByUserIds = arrayUnion(this.currentUserId);
      if (Object.keys(patch).length) await updateDoc(doc(this.firestore, `stores/${this.slug}/notifications/${notification.id}`), patch);
      if (isSample) { this.baseNotifications = this.baseNotifications.filter(x => x.id !== notification.id); this.mergeNotifications(); }
      if (notification.orderId) this.router.navigate([`/stores/${this.slug}/orders`], { queryParams: { orderId: notification.orderId } });
      else if (notification.purchaseId) this.router.navigate([`/stores/${this.slug}/purchase/view/${notification.purchaseId}`]);
      else if (notification.sampleId) this.router.navigate([`/stores/${this.slug}/manufacture-sampling/approvals`], { queryParams: { sampleId: notification.sampleId } });
    } catch (e) { console.error('Failed to mark notification as read:', e); }
  }

  async markAllNotificationsRead(): Promise<void> {
    if (!this.slug) return;
    const unread = this.notifications().filter(n => !n.isRead);
    this.notifications.update(list => list.map(n => ({ ...n, isRead: true })));
    await Promise.all(unread.map(n => updateDoc(doc(this.firestore, `stores/${this.slug}/notifications/${n.id}`), { isRead: true }).catch(console.error)));
  }

  notifTimeLabel(createdAt: any): string {
    if (!createdAt) return '';
    try {
      const d: Date = createdAt?.toDate ? createdAt.toDate() : new Date(createdAt);
      const diff = Math.floor((Date.now() - d.getTime()) / 1000);
      if (diff < 60) return 'Just now';
      if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    } catch { return ''; }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STORE / ROLE / PLAN / THEME
  // ═══════════════════════════════════════════════════════════════════════════

  private setRouteData(route: ActivatedRoute): void {
    let child = route; while (child.firstChild) child = child.firstChild;
    const data = child.snapshot.data;
    this.pageTitle = data['title'] || '';
    const slug = route.snapshot.paramMap.get('slug') || '';
    this.slug = slug;
    this.breadcrumbs = (data['breadcrumb'] || []).map((bc: any) => ({ label: bc.label, link: bc.link !== undefined ? `/stores/${slug}/${bc.link}` : undefined }));
  }

  updateNavItemRoute(item: NavItem, slug: string): NavItem {
    const clone: NavItem = { ...item };
    if (item.route) clone.route = `/stores/${slug}${item.route}`;
    if (item.children?.length) clone.children = item.children.map(c => this.updateNavItemRoute(c, slug));
    return clone;
  }

  loadStoreNameRealtime(): void {
    const slug = this.route.snapshot.paramMap.get('slug');
    if (!slug) { this.storeName = 'Store Not Found'; this.avatarText = 'ST'; this.buildPublicLinks(); return; }
    this.storeNameSub?.();
    this.storeNameSub = onSnapshot(doc(this.firestore, 'stores', slug), snap => {
      if (snap.exists()) { const d = snap.data() as any; this.storeName = d['name'] || 'quiklog'; this.avatarText = this.storeName.substring(0, 2).toUpperCase(); this.avatarBgColor = this.getRandomSoftColor(); }
      else { this.storeName = 'Store Not Found'; this.avatarText = 'ST'; }
      this.buildPublicLinks();
    });
  }

  async loadProducts(): Promise<void> {
    if (!this.slug) return;
    try { const snap = await getDocs(collection(this.firestore, `stores/${this.slug}/products`)); this.products = snap.docs.map(d => ({ id: d.id, ...d.data() } as ProductRow)); }
    catch (err) { console.error('Failed to load products for search', err); }
  }

  loadCurrentUserRole(): void {
    this.authSub?.();
    this.authSub = onAuthStateChanged(this.auth, async user => {
      if (!user) {
        this.currentUserId = null; this.userRole = null; this.userSlug = null;
        this.roleProfileId = null; this.allowedModules = null; this.roleModulesRaw = null;
        this.userLocationId = null; this.locationName = ''; this.roleProfileNameForNav = null;
        this.stopReminderNotificationsPolling(); this.reminderNotifications = []; this.mergeNotifications();
        this.applyRoleToNav(); return;
      }
      try {
        this.currentUserId = user.uid;
        const snap = await getDoc(doc(this.firestore, 'Users', user.uid));
        if (snap.exists()) {
          const d = snap.data() as any;
          this.userRole = (d?.userRole ?? '').toLowerCase(); this.userSlug = d?.slug ?? null;
          this.roleProfileId = d?.roleProfileId ?? null; this.userLocationId = d?.locationId ?? null;
          if (this.roleProfileId && this.slug) {
            const rs = await getDoc(doc(this.firestore, `stores/${this.slug}/roles/${this.roleProfileId}`));
            if (rs.exists()) { const mods = rs.data()['modules'] as string[] | undefined; this.roleModulesRaw = Array.isArray(mods) ? mods : null; this.allowedModules = this.expandRoleModulesWithLegacyManufacture(mods); }
            else { this.roleModulesRaw = null; this.allowedModules = null; }
          } else { this.roleModulesRaw = null; this.allowedModules = null; }
          this.roleProfileNameForNav = null;
          if (this.slug) { try { const su = await getDoc(doc(this.firestore, `stores/${this.slug}/users/${user.uid}`)); if (su.exists()) { const sd = su.data() as any; this.roleProfileNameForNav = sd.roleProfileName || sd.role || null; } } catch (e) { console.warn('[Layout] Could not read store user for role name', e); } }
          await this.loadLocationNameIfNeeded();
        } else {
          this.userRole = null; this.userSlug = null; this.roleProfileId = null;
          this.allowedModules = null; this.roleModulesRaw = null;
          this.userLocationId = null; this.locationName = ''; this.roleProfileNameForNav = null;
        }
      } catch (e) {
        console.error('Failed to read user root mirror', e);
        this.userRole = null; this.roleProfileId = null; this.allowedModules = null; this.roleModulesRaw = null;
        this.userLocationId = null; this.locationName = ''; this.roleProfileNameForNav = null; this.currentUserId = user.uid;
      } finally { this.startReminderNotificationsPolling(); this.ngZone.run(() => this.applyRoleToNav()); }
    });
  }

  private canSeePaymentApprovalsNav(): boolean {
    const r = normalizeStoreUserRole(this.userRole), p = normalizeStoreUserRole(this.roleProfileNameForNav);
    if ((r && isPaymentApprovalsViewerRole(r)) || (p && isPaymentApprovalsViewerRole(p))) return true;
    return this.allowedModules?.has('orders.paymentApprovals') ?? false;
  }

  private canSeeSamplingApprovalsNav(): boolean {
    return [normalizeRoleForSampling(this.userRole), normalizeRoleForSampling(this.roleProfileNameForNav)]
      .some(r => r === 'designer master' || r === 'desinger master' || r === 'production master');
  }

  private hasExplicitAccountsWorkspaceAccess(): boolean {
    if (!this.isManufacturer || !this.roleProfileId) return false;
    const raw = Array.isArray(this.roleModulesRaw) ? this.roleModulesRaw : [];
    if (!raw.length) return false;
    return raw.some(k => k === ACCOUNTS_WORKSPACE_KEY || k.startsWith('accounts.') || LEGACY_ACCOUNTS_MODULE_KEYS.includes(k));
  }

  private canSeeCrmApprovalsNav(): boolean {
    const r = normalizeStoreUserRole(this.userRole), p = normalizeStoreUserRole(this.roleProfileNameForNav);
    return r === 'store admin' || p === 'store admin' || r === 'admin' || p === 'admin';
  }

  private async loadLocationNameIfNeeded(): Promise<void> {
    if (!this.slug || !this.userLocationId) { this.locationName = ''; return; }
    try { const snap = await getDoc(doc(this.firestore, `stores/${this.slug}/locations/${this.userLocationId}`)); const name = snap.exists() ? (snap.data() as any).name : null; this.ngZone.run(() => { this.locationName = (name || '').trim() || this.userLocationId || ''; }); }
    catch (e) { console.error('Failed to load location name', e); this.ngZone.run(() => { this.locationName = this.userLocationId || ''; }); }
  }

  loadCurrentTheme(storeId: string): void {
    this.themeSub?.(); this.themeSub = null;
    try {
      this.themeSub = onSnapshot(doc(this.firestore, `stores/${storeId}/settings/theme`), snap => {
        if (snap.exists()) { this.currentTheme = (snap.data() as any)['theme'] || 'classic'; }
        else { getDoc(doc(this.firestore, `stores/${storeId}`)).then(s => { this.currentTheme = s.exists() ? ((s.data() as any)['theme'] || 'classic') : 'classic'; if (this.userRole) this.ngZone.run(() => this.applyRoleToNav()); }); return; }
        if (this.userRole) this.ngZone.run(() => this.applyRoleToNav());
      }, () => { getDoc(doc(this.firestore, `stores/${storeId}`)).then(s => { this.currentTheme = s.exists() ? ((s.data() as any)['theme'] || 'classic') : 'classic'; if (this.userRole) this.ngZone.run(() => this.applyRoleToNav()); }); });
    } catch { this.currentTheme = 'classic'; }
  }

  private loadHeaderCustomisation(storeId: string): void {
    this.headerCustomSub?.();
    try {
      this.headerCustomSub = onSnapshot(doc(this.firestore, `stores/${storeId}/settings/customisation`), snap => {
        if (!snap.exists()) { this.headerBackgroundColor = '#0c0c0c'; return; }
        const d = snap.data() as any;
        const op = Number(d?.headerBackgroundImageOpacity ?? 100);
        this.headerBackgroundImage = String(d?.headerBackgroundImage || '').trim();
        this.headerBackgroundImageOpacity = Number.isFinite(op) ? Math.max(0, Math.min(100, op)) : 100;
        this.headerBackgroundColor = String(d?.headerBackgroundColor || d?.headerBackgroundAutoColor || '').trim() || '#0c0c0c';
      }, () => { this.headerBackgroundImage = ''; this.headerBackgroundImageOpacity = 100; this.headerBackgroundColor = '#0c0c0c'; });
    } catch { this.headerBackgroundImage = ''; this.headerBackgroundImageOpacity = 100; this.headerBackgroundColor = '#0c0c0c'; }
  }

  get headerStyles(): Record<string, string> {
    if (this.headerBackgroundImage) {
      const { r, g, b } = this.hexToRgb(this.headerBackgroundColor);
      const a = Math.max(0, Math.min(1, 1 - this.headerBackgroundImageOpacity / 100));
      const overlay = `rgba(${r},${g},${b},${a.toFixed(3)})`;
      return { backgroundColor: this.headerBackgroundColor, backgroundImage: `linear-gradient(${overlay},${overlay}),url(${this.headerBackgroundImage})`, backgroundSize: '100% 100%,cover', backgroundPosition: 'center,center', backgroundRepeat: 'no-repeat,no-repeat' };
    }
    return { background: this.headerBackgroundColor };
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const c = String(hex || '').trim().replace('#', '');
    const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c.padStart(6, '0').slice(0, 6), 16);
    if (isNaN(n)) return { r: 12, g: 12, b: 12 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  private expandRoleModulesWithLegacyManufacture(mods: string[] | undefined): Set<string> { return expandLegacyRoleModules(mods); }

  private shouldHideDuplicateTopLevelForAccountsWorkspace(): boolean {
    if (!this.isManufacturer || !this.roleProfileId || !this.roleModulesRaw?.length) return false;
    return this.roleModulesRaw.includes(ACCOUNTS_WORKSPACE_KEY);
  }

  applyRoleToNav(): void {
    const role = this.userRole;
    if (!role && !this.roleProfileId) { this.visibleNavItems = []; return; }

    const filterItem = (it: NavItem): boolean => {
      if (it.label === 'Accounts') {
        if (!this.isManufacturer) return false;
        if (this.roleProfileId) return this.hasExplicitAccountsWorkspaceAccess();
      }
      if (it.moduleKey === 'crm.discountApprovals') return this.canSeeCrmApprovalsNav();
      if (it.label === 'Discount Approvals') return this.canSeeCrmApprovalsNav();
      if (it.label === 'Sampling Approvals') {
        if (!this.isManufacturer) return false;
        if (!this.canSeeSamplingApprovalsNav()) return false;
        if (this.allowedModules?.size) return this.allowedModules.has('manufacture-sampling-approvals');
        return true;
      }
      if (it.moduleKey === 'orders.paymentApprovals') { if (!this.isManufacturer) return false; return this.canSeePaymentApprovalsNav(); }
      if (it.retailerWholesalerOnly && this.isManufacturer) return false;
      if (it.retailerWholesalerOnly && !this.isManufacturer) { const isW = this.storeType.includes('wholesal'); if ((isW || !this.storeType.includes('manufactur')) && this.currentPlan !== 'pro') return false; }
      if (it.manufacturerOnly && !this.isManufacturer) return false;
      if (it.wholesaleOrManufacturerOnly && !this.storeType.includes('wholesal') && !this.isManufacturer) return false;
      if (it.wholesalerOnly && !this.storeType.includes('wholesal')) return false;
      if (it.minPlan && this.currentPlan) {
        const ord: Record<string, number> = { 'free-trial': 0, starter: 1, classic: 2, pro: 3 };
        if ((ord[this.currentPlan] ?? 0) < (ord[it.minPlan] ?? 0)) return false;
      }
      if (this.allowedModules?.size) {
        if (it.children?.length) return it.children.some(c => filterItem(c));
        if (!it.moduleKey) return true;
        if (this.allowedModules.has(it.moduleKey)) return true;
        if (it.moduleKey === 'products.collections.view' && ['products.collections.view', 'products.collections.create', 'products.collections.edit'].some(k => this.allowedModules!.has(k))) return true;
        if (it.moduleKey === 'products.categories.view' && ['products.categories.view', 'products.categories.create', 'products.categories.edit'].some(k => this.allowedModules!.has(k))) return true;
        if (this.allowedModules.has('purchase.edit') && ['purchase.create', 'purchase.edit', 'purchase.returns', 'purchase.vendors', 'purchase.agents'].includes(it.moduleKey)) return true;
        if (this.allowedModules.has('karigar-khata') && it.moduleKey.startsWith('karigar-khata.')) return true;
        if (this.allowedModules.has('job-slips') && it.moduleKey.startsWith('job-slips.')) return true;
        if (this.allowedModules.has('manufacture-purchase') && ['purchase.view', 'purchase.create', 'purchase.returns'].includes(it.moduleKey)) return true;
        if (this.allowedModules.has('manufacture-purchase.vendor') && (it.moduleKey === 'manufacture-purchase.vendors' || it.moduleKey.startsWith('manufacture-purchase.agents'))) return true;
        if (it.moduleKey === 'manufacture-purchase.agents.view'   && ['manufacture-purchase.agents.view',   'manufacture-purchase.agents.edit'].some(k => this.allowedModules!.has(k))) return true;
        if (it.moduleKey === 'manufacture-purchase.agents.create' && ['manufacture-purchase.agents.create', 'manufacture-purchase.agents.edit'].some(k => this.allowedModules!.has(k))) return true;
        if (this.allowedModules.has('crm') && it.moduleKey.startsWith('crm.')) return true;
        return false;
      }
      if (!it.allowedRoles?.length) return true;
      return it.allowedRoles.includes(role!);
    };

    const baseNav = this.shouldHideDuplicateTopLevelForAccountsWorkspace()
      ? this.navItems.filter(it => !ACCOUNTS_WORKSPACE_HIDE_TOP_LEVEL_LABELS.has(it.label))
      : this.navItems;

    const mapTree = (it: NavItem): NavItem | null => {
      if (it.label === 'Instagram Posts' && this.currentTheme !== 'modern') return null;
      if (it.label === 'Blog'            && this.currentTheme !== 'minimal') return null;
      if (!filterItem(it)) return null;
      const clone: NavItem = { ...it };
      if (it.children?.length) clone.children = it.children.map(c => mapTree(c)).filter((c): c is NavItem => !!c);
      return clone;
    };

    this.visibleNavItems = baseNav.map(it => mapTree(it)).filter((it): it is NavItem => !!it);
  }

  hasModuleAccess(moduleKey: string): boolean {
    if ((this.userRole || '').toLowerCase() === 'store-admin') return true;
    if (moduleKey === 'orders.paymentApprovals') return this.isManufacturer && this.canSeePaymentApprovalsNav();
    if (this.allowedModules?.size) {
      if (this.allowedModules.has(moduleKey)) return true;
      if (moduleKey.startsWith('crm.')          && this.allowedModules.has('crm')) return true;
      if (moduleKey.startsWith('karigar-khata.') && this.allowedModules.has('karigar-khata')) return true;
      if (moduleKey.startsWith('job-slips.')     && this.allowedModules.has('job-slips')) return true;
      if (moduleKey === 'manufacture-purchase.agents.view'   && (this.allowedModules.has('manufacture-purchase.agents.view')   || this.allowedModules.has('manufacture-purchase.agents.edit'))) return true;
      if (moduleKey === 'manufacture-purchase.agents.create' && (this.allowedModules.has('manufacture-purchase.agents.create') || this.allowedModules.has('manufacture-purchase.agents.edit'))) return true;
      if (moduleKey === 'manufacture-purchase.agents.edit'   && this.allowedModules.has('manufacture-purchase.agents.edit')) return true;
      return false;
    }
    return true;
  }

  // ─── Sidebar nav helpers ──────────────────────────────────────────────────

  private scrollSidebarToSection(label: string): void {
    const sidebar = this.hostEl.nativeElement.querySelector('.ql-sidebar');
    if (!sidebar) return;
    for (const el of Array.from(sidebar.querySelectorAll<HTMLElement>('.ql-nav-section'))) {
      if (el.querySelector('.ql-nav-section__text')?.textContent?.trim().toLowerCase() === label.toLowerCase()) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    }
  }

  private navigateToFirstItemInSection(sectionLabel: string): void {
    const first = this.visibleNavItems.find(i => i.sectionLabel === sectionLabel);
    if (!first) return;
    if (first.route) { this.router.navigateByUrl(first.route); return; }
    if (first.children?.length) { first.isOpen = true; const r = this.findFirstRoute(first.children); if (r) this.router.navigateByUrl(r); }
  }

  private navigateToItem(label: string): void {
    const item = this.visibleNavItems.find(i => i.label === label);
    if (!item) return;
    if (item.route) { this.router.navigateByUrl(item.route); return; }
    if (item.children?.length) { item.isOpen = true; const r = this.findFirstRoute(item.children); if (r) this.router.navigateByUrl(r); }
  }

  private findFirstRoute(children: NavItem[]): string | null {
    for (const c of children) { if (c.route) return c.route; if (c.children?.length) { const r = this.findFirstRoute(c.children); if (r) return r; } }
    return null;
  }

  // ─── Misc ─────────────────────────────────────────────────────────────────

  private buildPublicLinks(): void {
    const s = (this.slug || '').trim(), n = this.slugifyName(this.storeName);
    this.storeLinkBySlug = s ? `${this.baseStoreDomain}/${encodeURIComponent(s)}` : this.baseStoreDomain;
    this.storeLinkByName = n ? `${this.baseStoreDomain}/${encodeURIComponent(n)}` : this.baseStoreDomain;
  }

  private slugifyName(name: string): string {
    return (name || '').toString().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').toLowerCase();
  }

  isLast(index: number): boolean { return index === this.breadcrumbs.length - 1; }
  toggleSubmenu(item: NavItem): void { item.isOpen = !item.isOpen; }

  logout(): void { this.closeProfileMenu(); this.authSvc.logout().subscribe(() => this.router.navigate(['/login'])); }
  getRandomSoftColor(): string { return `hsl(${Math.floor(Math.random() * 360)},60%,80%)`; }

  getStoreNavLink(route: string | undefined): string | string[] {
    if (!route) return '#';
    if (route.startsWith('/stores/')) return route;
    if (!this.slug) return route;
    return ['/stores', this.slug, route.replace(/^\//, '')];
  }

  isRouteActive(item: NavItem): boolean {
    const url = this.router.url.split('?')[0];
    if (item.route) { const full = `/stores/${this.slug}/${(item.route || '').replace(/^\//, '')}`; return url === full || url === item.route; }
    return item.children?.some(c => { const full = `/stores/${this.slug}/${(c.route || '').replace(/^\//, '')}`; return url === full || url === c.route; }) ?? false;
  }

  private async checkStoreType(slug: string): Promise<void> {
    try {
      const snap = await getDoc(doc(this.firestore, `stores/${slug}`));
      if (snap.exists()) {
        const d = snap.data() as any;
        const typeRaw = (d?.type || '').toLowerCase();
        this.storeType = typeRaw; this.isManufacturer = typeRaw.includes('manufactur');
        if (!this.isManufacturer) { const plan = await this.planService.getStorePlan(slug); this.currentPlan = (plan?.plan || '').toLowerCase() || null; }
        else { this.currentPlan = null; }
        const isW = typeRaw.includes('wholesal');
        this.navItems = this.navItems.map(item => {
          if (item.label !== 'Dashboard') return item;
          const suffix = this.isManufacturer ? 'manufacturer-dashboard' : isW ? 'wholesaler-dashboard' : 'dashboard';
          return { ...item, route: `/stores/${slug}/${suffix}` };
        });
        this.applyRoleToNav();
      }
    } catch (e) { console.error('checkStoreType failed', e); }
  }
}