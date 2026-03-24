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
  /** For retailer/wholesaler only (e.g. Karigar Khata, Job Slips on Pro) */
  retailerWholesalerOnly?: boolean;
  /** Optional group for UI (e.g. "Products", "Orders") */
  group?: string;
}

/** Order for plan comparison */
const planOrder: Record<string, number> = { 'free-trial': 0, starter: 1, classic: 2, pro: 3 };

function planLevel(plan: string | null): number {
  if (!plan) return 0;
  return planOrder[plan.toLowerCase()] ?? 0;
}

/**
 * All assignable modules. Plan and store-type filtering is applied when building the list for a store.
 */
export const ROLE_MODULE_DEFS: RoleModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'General', minPlan: 'starter' },
  { key: 'pos', label: 'POS (Point of Sale)', group: 'General', minPlan: 'starter' },

  { key: 'products.view', label: 'View Products', group: 'Products', minPlan: 'starter' },
  { key: 'products.edit', label: 'Add/Edit/Delete Products', group: 'Products', minPlan: 'starter' },
  { key: 'products.collections', label: 'Collections', group: 'Products', minPlan: 'starter' },
  { key: 'products.categories', label: 'Categories', group: 'Products', minPlan: 'starter' },
  { key: 'products.sizeCharts', label: 'Size Charts', group: 'Products', minPlan: 'starter' },
  { key: 'products.rackRow', label: 'Rack & Row Position', group: 'Products', minPlan: 'classic' },

  { key: 'orders.view', label: 'View Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.edit', label: 'Create/Edit Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.draft', label: 'Draft Orders', group: 'Orders', minPlan: 'starter' },
  { key: 'orders.creditNotes', label: 'Credit Notes', group: 'Orders', minPlan: 'starter' },
  {
    key: 'orders.paymentApprovals',
    label: 'Payment approvals (pending payments queue)',
    group: 'Orders',
    minPlan: 'starter',
    manufacturerOnly: true
  },

  { key: 'boutique', label: 'Boutique (POS & Orders)', group: 'Boutique', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'customise', label: 'Customise (Designer & Saved Designs)', group: 'Customise', minPlan: 'starter' },

  { key: 'purchase.view', label: 'View Purchases', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },
  { key: 'purchase.create', label: 'Create/Edit Purchases', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },
  { key: 'purchase.returns', label: 'Purchase Returns', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },
  { key: 'purchase.vendors', label: 'Vendors', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },
  { key: 'purchase.agents', label: 'Agents', group: 'Purchases', minPlan: 'starter', retailerWholesalerOnly: true },

  { key: 'manufacture-purchase.view', label: 'Manufacture View Purchases', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.create', label: 'Manufacture Create/Edit Purchases', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.returns', label: 'Manufacture Purchase Returns', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.vendors', label: 'Manufacture Vendors', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-purchase.agents', label: 'Manufacture Agents', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-inventory', label: 'Manufacture Inventory', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-size-master', label: 'Manufacture Size Master', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-sampling', label: 'Sampling', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-sales-order', label: 'Sales Order', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-ta-master', label: 'T&A Master', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-requirement', label: 'Requirement Sheets & BOM', group: 'Manufacture', manufacturerOnly: true },
  { key: 'manufacture-procurement', label: 'Procurement & Sourcing', group: 'Manufacture', manufacturerOnly: true },

  { key: 'karigar-khata', label: 'Karigar Khata', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },
  { key: 'job-slips', label: 'Job Slips', group: 'Retail/Wholesale', minPlan: 'pro', retailerWholesalerOnly: true },

  { key: 'crm', label: 'CRM', group: 'Sales', minPlan: 'classic' },
  { key: 'credit-management', label: 'Credit Management', group: 'Sales', wholesalerOnly: true },

  { key: 'reports', label: 'All Reports', group: 'Reports', minPlan: 'starter' },
  { key: 'report', label: 'Analytics Report', group: 'Reports', minPlan: 'starter' },
  { key: 'store-wise-report', label: 'Store Wise Report', group: 'Reports', minPlan: 'starter' },
  { key: 'sales-person-report', label: 'Sales Person Report', group: 'Reports', minPlan: 'starter' },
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
