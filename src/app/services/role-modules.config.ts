/**
 * Plan-based module definitions for dynamic roles.
 * Used when creating/editing a role: only modules available for the store's plan (and type) are shown.
 * Layout uses moduleKey on nav items and filters by role's modules[] when user has roleProfileId.
 */
export type PlanLevel = 'starter' | 'classic' | 'pro';
export type StoreTypeFilter = 'retailer' | 'wholesaler' | 'manufacturer' | 'all';

export interface RoleModuleDef {
  key: string;
  label: string;
  /** Minimum plan for this module (starter = all plans, classic = classic+pro, pro = pro only) */
  minPlan?: PlanLevel;
  /** Only show for manufacturer stores */
  manufacturerOnly?: boolean;
  /** Only show for wholesaler stores */
  wholesalerOnly?: boolean;
  /** Wholesaler or manufacturer only (e.g. Credit Management) */
  wholesaleOrManufacturerOnly?: boolean;
  /** For retailer/wholesaler only (e.g. Karigar Khata, Job Slips on Pro) */
  retailerWholesalerOnly?: boolean;
  /** Optional group for UI (e.g. "Products", "Orders") */
  group?: string;
}

/**
 * Manufacturer: one role tick grants the entire Accounts sidebar (all sub-items).
 * Replaces separate checkboxes for each ledger/report.
 */
export const ACCOUNTS_WORKSPACE_KEY = 'accounts.workspace';

/** Old roles may still have these; normalized to ACCOUNTS_WORKSPACE_KEY in the manufacturer role form. */
export const LEGACY_ACCOUNTS_MODULE_KEYS: readonly string[] = [
  'accounts.customerLedger',
  'accounts.vendorLedger',
  'accounts.orderTaxInvoices',
  'accounts.totalPayments',
  'accounts.completePayments',
  'accounts.receivable',
  'accounts.payable',
  'accounts.profitLoss'
];

/**
 * All module keys required for the Accounts menu + full product/order/purchase access for that workflow.
 */
export const ACCOUNTS_WORKSPACE_EXPAND_KEYS: readonly string[] = [
  'products.view',
  'products.create',
  'products.edit',
  'products.collections.view',
  'products.collections.create',
  'products.collections.edit',
  'products.categories.view',
  'products.categories.create',
  'products.categories.edit',
  'products.sizeCharts',
  'products.rackRow',
  'purchase.view',
  'purchase.create',
  'purchase.edit',
  'purchase.returns',
  'orders.view',
  'orders.create',
  'orders.modify',
  'orders.return',
  'orders.draft',
  'orders.creditNotes',
  'orders.paymentApprovals',
  'accounts.receivable',
  'accounts.payable',
  'accounts.profitLoss',
  'accounts.customerLedger',
  'accounts.orderTaxInvoices',
  'accounts.totalPayments',
  'accounts.completePayments',
  'accounts.vendorLedger',
  'manufacture-purchase.vendors',
  'manufacture-purchase.agents.view',
  'manufacture-purchase.agents.create',
  'manufacture-purchase.agents.edit',
  'manufacture-purchase.banks',
  'expenses.view',
  'expenses.edit',
  'expenses.delete',
  'manufacture-job-cards',
  'sales-person-commission-tracker'
];

/** Order for plan comparison */
const planOrder: Record<string, number> = { 'free-trial': 0, starter: 1, classic: 2, pro: 3 };

function planLevel(plan: string | null): number {
  if (!plan) return 0;
  const p = plan.toLowerCase();
  if (p === 'free-trial') return planOrder['starter'];
  return planOrder[p] ?? 0;
}

/**
 * Expand legacy / bundled keys so nav + route guards stay consistent with older role documents.
 * Call this when loading `modules[]` from Firestore before checking access.
 */
export function expandLegacyRoleModules(mods: string[] | undefined): Set<string> {
  const s = new Set(mods || []);
  if (s.has('products.edit')) s.add('products.create');
  if (s.has('orders.edit')) {
    s.add('orders.create');
    s.add('orders.modify');
    s.add('orders.return');
  }
  if (s.has('purchase.create')) s.add('purchase.edit');
  if (s.has('karigar-khata')) {
    s.add('karigar-khata.view');
    s.add('karigar-khata.edit');
  }
  if (s.has('job-slips')) {
    s.add('job-slips.view');
    s.add('job-slips.create');
    s.add('job-slips.edit');
  }
  if (s.has('manufacture-purchase')) {
    s.add('purchase.view');
    s.add('purchase.create');
    s.add('purchase.edit');
    s.add('purchase.returns');
  }
  if (s.has('manufacture-purchase.view')) s.add('purchase.view');
  if (s.has('manufacture-purchase.create')) {
    s.add('purchase.create');
    s.add('purchase.edit');
  }
  if (s.has('manufacture-purchase.returns')) s.add('purchase.returns');
  /** Legacy single checkbox: grant full manufacture agent access. */
  if (s.has('manufacture-purchase.agents')) {
    s.add('manufacture-purchase.agents.view');
    s.add('manufacture-purchase.agents.create');
    s.add('manufacture-purchase.agents.edit');
  }
  /** Edit implies view + add (full agent maintenance). */
  if (s.has('manufacture-purchase.agents.edit')) {
    s.add('manufacture-purchase.agents.view');
    s.add('manufacture-purchase.agents.create');
  }
  if (s.has('products.collections')) {
    s.add('products.collections.view');
    s.add('products.collections.create');
    s.add('products.collections.edit');
  }
  if (s.has('products.categories')) {
    s.add('products.categories.view');
    s.add('products.categories.create');
    s.add('products.categories.edit');
  }
  // Older roles used products.edit / products.create for collection & category screens (routes used those keys).
  if (s.has('products.edit')) {
    s.add('products.collections.view');
    s.add('products.collections.create');
    s.add('products.collections.edit');
    s.add('products.categories.view');
    s.add('products.categories.create');
    s.add('products.categories.edit');
  }
  if (s.has('products.create')) {
    s.add('products.collections.view');
    s.add('products.collections.create');
    s.add('products.categories.view');
    s.add('products.categories.create');
  }
  if (s.has('orders.view')) s.add('accounts.customerLedger');
  if (s.has('orders.paymentApprovals')) s.add('accounts.customerLedger');
  if (s.has('purchase.view')) s.add('accounts.vendorLedger');
  /** Accounts workspace: payment approvals role can open commission tracker without a separate module tick. */
  if (s.has('orders.paymentApprovals')) s.add('sales-person-commission-tracker');
  if (s.has('orders.view')) s.add('accounts.orderTaxInvoices');
  if (s.has('orders.paymentApprovals')) s.add('accounts.orderTaxInvoices');
  if (s.has('accounts.customerLedger')) s.add('accounts.orderTaxInvoices');
  if (s.has('gst-report')) s.add('accounts.orderTaxInvoices');
  if (s.has('accounts.customerLedger')) s.add('accounts.totalPayments');
  if (s.has('accounts.orderTaxInvoices')) s.add('accounts.totalPayments');
  if (s.has('accounts.totalPayments')) s.add('accounts.completePayments');
  if (s.has('accounts.customerLedger')) s.add('accounts.receivable');
  if (s.has('accounts.orderTaxInvoices')) s.add('accounts.receivable');
  if (s.has('accounts.vendorLedger')) s.add('accounts.payable');
  if (s.has('purchase.view')) s.add('accounts.payable');
  if (s.has('accounts.receivable')) s.add('accounts.profitLoss');
  if (s.has('accounts.payable')) s.add('accounts.profitLoss');
  if (s.has('accounts.totalPayments')) s.add('accounts.profitLoss');
  if (s.has(ACCOUNTS_WORKSPACE_KEY)) {
    for (const k of ACCOUNTS_WORKSPACE_EXPAND_KEYS) s.add(k);
  }
  return s;
}

/**
 * All assignable modules. Plan and store-type filtering is applied when building the list for a store.
 */
export const ROLE_MODULE_DEFS: RoleModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'General', minPlan: 'starter' },
  { key: 'pos', label: 'POS (Point of Sale)', group: 'General', minPlan: 'starter' },

  { key: 'products.view', label: 'View Products', group: 'Products', minPlan: 'starter' },
  { key: 'products.create', label: 'Add Products', group: 'Products', minPlan: 'starter' },
  { key: 'products.edit', label: 'Edit Products', group: 'Products', minPlan: 'starter' },
  { key: 'products.collections.view', label: 'Collections — View', group: 'Products', minPlan: 'starter' },
  { key: 'products.collections.create', label: 'Collections — Add', group: 'Products', minPlan: 'starter' },
  { key: 'products.collections.edit', label: 'Collections — Edit', group: 'Products', minPlan: 'starter' },
  { key: 'products.categories.view', label: 'Categories — View', group: 'Products', minPlan: 'starter' },
  { key: 'products.categories.create', label: 'Categories — Add', group: 'Products', minPlan: 'starter' },
  { key: 'products.categories.edit', label: 'Categories — Edit', group: 'Products', minPlan: 'starter' },
  { key: 'products.sizeCharts', label: 'Size Charts', group: 'Products', minPlan: 'starter' },
  { key: 'products.rackRow', label: 'Rack & Row Position', group: 'Products', minPlan: 'classic' },

  { key: 'orders.view', label: 'View Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.create', label: 'Create Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.modify', label: 'Edit Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.return', label: 'Return Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.draft', label: 'Draft Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.creditNotes', label: 'Credit Notes', group: 'Orders', minPlan: 'starter' },
  {
    key: 'orders.paymentApprovals',
    label: 'Payment approvals (pending payments queue)',
    group: 'Orders',
    minPlan: 'starter',
    manufacturerOnly: true
  },
  {
    key: ACCOUNTS_WORKSPACE_KEY,
    label:
      'Accounts (full menu: products, purchases, orders, all finance screens, expenses, job cards, commission)',
    group: 'Accounts',
    minPlan: 'starter',
    manufacturerOnly: true
  },

  { key: 'boutique', label: 'Boutique (POS & Orders)', group: 'Boutique', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'customise', label: 'Customise (Designer & Saved Designs)', group: 'Customise', minPlan: 'starter', retailerWholesalerOnly: true },

  { key: 'purchase.view', label: 'View Purchases', group: 'Purchases', minPlan: 'starter' },
  { key: 'purchase.create', label: 'Create Purchases', group: 'Purchases', minPlan: 'starter' },
  { key: 'purchase.edit', label: 'Edit Purchases / GRN', group: 'Purchases', minPlan: 'starter' },
  { key: 'purchase.returns', label: 'Purchase Returns', group: 'Purchases', minPlan: 'starter' },
  { key: 'purchase.vendors', label: 'Vendors (retail/wholesale)', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },
  { key: 'purchase.agents', label: 'Agents (retail/wholesale)', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },

  { key: 'accounts.completePayments', label: 'Complete Payments', group: 'Accounts', minPlan: 'starter' },

  { key: 'manufacture-purchase.vendors', label: 'Manufacture Vendors', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.agents.view', label: 'Manufacture Agents — View', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.agents.create', label: 'Manufacture Agents — Add / Request', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.agents.edit', label: 'Manufacture Agents — Edit', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.banks', label: 'Manufacture Bank Master', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-inventory', label: 'Manufacture Inventory', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-size-master', label: 'Manufacture Size Master', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-sampling', label: 'Sampling', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-sampling-approvals', label: 'Sample Approvals', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-sales-order', label: 'Sales Order', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-ta-master', label: 'T&A Master', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-requirement', label: 'Requirement Sheets & BOM', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-procurement', label: 'Procurement & Sourcing', group: 'Manufacture', manufacturerOnly: true },

  { key: 'karigar-khata.view', label: 'Karigar Khata - View', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'karigar-khata.edit', label: 'Karigar Khata - Add/Edit', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'job-slips.view', label: 'Job Slips - View', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'job-slips.create', label: 'Job Slips - Create', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'job-slips.edit', label: 'Job Slips - Edit', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },

  { key: 'crm.view', label: 'CRM - View Leads', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.create', label: 'CRM - Add Leads', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.edit', label: 'CRM - Edit Leads / Stage', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.delete', label: 'CRM - Delete Leads', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.bulkAssign', label: 'CRM - Bulk Assign/Unassign', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.bulkUpload', label: 'CRM - Bulk Upload/Export', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.reports', label: 'CRM - Intelligence & Reports', group: 'Sales', minPlan: 'classic' },
  { key: 'crm.transportMaster', label: 'CRM - Transport Master', group: 'Sales', minPlan: 'classic', manufacturerOnly: true },
  { key: 'credit-management', label: 'Credit Management', group: 'Sales', wholesaleOrManufacturerOnly: true },
  { key: 'expenses.view', label: 'Expenses - View', group: 'Expenses', minPlan: 'starter' },
  { key: 'expenses.edit', label: 'Expenses - Add/Edit', group: 'Expenses', minPlan: 'starter' },
  { key: 'expenses.delete', label: 'Expenses - Delete', group: 'Expenses', minPlan: 'starter' },

  { key: 'reports', label: 'All Reports', group: 'Reports', minPlan: 'starter' },
  { key: 'report', label: 'Analytics Report', group: 'Reports', minPlan: 'starter' },
  { key: 'store-wise-report', label: 'Store Wise Report', group: 'Reports', minPlan: 'starter' },
  { key: 'sales-person-report', label: 'Sales Person Report', group: 'Reports', minPlan: 'starter' },
  { key: 'sales-person-commission-tracker', label: 'Sales Person Commission Tracker', group: 'Reports', minPlan: 'starter' },
  { key: 'stock-chain-report', label: 'Stock Chain Report', group: 'Reports', minPlan: 'starter' },
  { key: 'manufacture-agent-report', label: 'Manufacture Agent Report', group: 'Reports', manufacturerOnly: true },
  { key: 'gst-report', label: 'GST Report', group: 'Reports', minPlan: 'starter' },

  { key: 'users.view', label: 'View Users', group: 'Users & Settings', minPlan: 'starter' },
  { key: 'users.edit', label: 'Add/Edit Users & Roles', group: 'Users & Settings', minPlan: 'starter' },
  { key: 'users.coupons', label: 'Coupons', group: 'Users & Settings', minPlan: 'starter' },

  { key: 'settings', label: 'Store Settings (Profile, Theme, Shipping, etc.)', group: 'Users & Settings', minPlan: 'starter' },
];

/**
 * Returns modules available for the given store (filtered by plan and store type).
 */
export function getModulesForStore(
  plan: string | null,
  storeType: string,
  moduleDefs: RoleModuleDef[] = ROLE_MODULE_DEFS
): RoleModuleDef[] {
  const planNum = planLevel(plan || 'starter');
  const type = (storeType || '').toLowerCase();
  const isManufacturer = type.includes('manufactur');
  const isWholesaler = type.includes('wholesal');
  const isRetailer = !isManufacturer && !isWholesaler;

  return moduleDefs.filter((m) => {
    if (m.minPlan && planNum < planOrder[m.minPlan]) return false;
    if (m.manufacturerOnly && !isManufacturer) return false;
    if (m.wholesalerOnly && !isWholesaler) return false;
    if (m.wholesaleOrManufacturerOnly && !isWholesaler && !isManufacturer) return false;
    if (m.retailerWholesalerOnly && isManufacturer) return false;
    if (m.retailerWholesalerOnly && (isRetailer || isWholesaler) && planNum < planOrder['pro']) return false;
    return true;
  });
}

/**
 * Group modules by their group label for the role form UI.
 */
export function groupModulesForForm(modules: RoleModuleDef[]): { group: string; modules: RoleModuleDef[] }[] {
  const map = new Map<string, RoleModuleDef[]>();
  for (const m of modules) {
    const g = m.group || 'Other';
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push(m);
  }
  return Array.from(map.entries()).map(([group, mods]) => ({ group, modules: mods }));
}
