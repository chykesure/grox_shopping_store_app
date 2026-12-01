// Grox Supermarket — app constants

export const APP_NAME = 'Grox Supermarket'
export const APP_TAGLINE = 'POS & ERP System'
export const CURRENCY = 'NGN'
export const CURRENCY_SYMBOL = '₦'

export const DEFAULT_STORE = {
  name: 'Grox Shopping Store',
  address: 'B338 Imo-Akure Road, Ilesha, Osun State',
  phone: '+234 816 704 2150',
  email: 'info@groxstore.com',
  currency: 'NGN',
  currencySymbol: '₦',
  receiptFooter: 'Thank you for shopping with us!',
}

// Nigerian-format currency
export function formatNGN(amount: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0)
}

// Compact number format for dashboards (₦1.2M, ₦450K)
export function formatNGNCompact(amount: number): string {
  if (!amount) return '₦0'
  if (Math.abs(amount) >= 1_000_000) {
    return `₦${(amount / 1_000_000).toFixed(1)}M`
  }
  if (Math.abs(amount) >= 1_000) {
    return `₦${(amount / 1_000).toFixed(1)}K`
  }
  return `₦${Math.round(amount)}`
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-NG').format(n || 0)
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d)
}

export function formatDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d)
}

// Role-based permission map
export const PERMISSIONS = {
  // POS — sales flow
  POS_SCAN: 'pos:scan',
  POS_CHECKOUT: 'pos:checkout',
  POS_RETURNS: 'pos:returns',
  POS_RECEIPT_PRINT: 'pos:receipt_print',

  // Inventory
  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_STOCK_IN: 'inventory:stock_in',
  INVENTORY_STOCK_OUT: 'inventory:stock_out',
  INVENTORY_ADJUST: 'inventory:adjust',
  INVENTORY_LEDGER_VIEW: 'inventory:ledger_view',
  // ↓↓↓ NEW: inventory module-level permissions ↓↓↓
  INVENTORY_STOCK_MOVEMENTS: 'inventory:stock_movements',
  INVENTORY_CURRENT_STOCK: 'inventory:current_stock',
  INVENTORY_TRANSACTIONS: 'inventory:transactions',

  // Catalogue
  PRODUCTS_VIEW: 'products:view',
  PRODUCTS_MANAGE: 'products:manage',
  CATEGORIES_MANAGE: 'categories:manage',

  // Customers
  CUSTOMERS_VIEW: 'customers:view',
  CUSTOMERS_MANAGE: 'customers:manage',
  CUSTOMERS_LEDGER_VIEW: 'customers:ledger_view',
  CUSTOMERS_PAYMENT: 'customers:payment',

  // Suppliers
  SUPPLIERS_VIEW: 'suppliers:view',
  SUPPLIERS_MANAGE: 'suppliers:manage',
  SUPPLIERS_LEDGER_VIEW: 'suppliers:ledger_view',

  // Purchases
  PURCHASES_VIEW: 'purchases:view',
  PURCHASES_MANAGE: 'purchases:manage',
  PURCHASES_APPROVE: 'purchases:approve',

  // Reports
  REPORTS_SALES: 'reports:sales',
  REPORTS_REVENUE: 'reports:revenue',
  REPORTS_INVENTORY: 'reports:inventory',
  REPORTS_TOP_PRODUCTS: 'reports:top_products',
  // ↓↓↓ NEW: Insights MODULE ACCESS — the two sidebar entries under Insights ↓↓↓
  // REPORTS_MODULE_ACCESS — can open the Reports page at all (sidebar entry
  // "Reports" + the page shell; the tabs inside keep their own keys below).
  // REPORTS_REVENUE — can open the Revenue page (sidebar entry "Revenue").
  // Grant per role in Roles & Permissions → "Insights — Modules".
  REPORTS_MODULE_ACCESS: 'reports:module',
  // REPORTS_DATE_RANGE — pick a custom Start/End date range on the Reports
  // page (This Week / This Month / Selected Range cards). Default: Super
  // Admin only — every other role is locked to Today's transactions unless
  // explicitly granted this key in Roles & Permissions.
  REPORTS_DATE_RANGE: 'reports:date_range',
  // ↓↓↓ NEW: sensitive-figures permissions ↓↓↓
  // SALES_TOTALS_VIEW — the money summary strip in Sales History
  // (Total Sales / Total Cost / Total Profit / Avg Order). Only roles that
  // are explicitly granted this key may see those figures.
  SALES_TOTALS_VIEW: 'reports:sales_totals',

  // Dashboard — the KPI dashboard shows stock value, outstanding credit,
  // revenue trend etc. Grant per role in Roles & Permissions.
  DASHBOARD_VIEW: 'dashboard:view',

  // ERP
  ERP_ACCOUNTS: 'erp:accounts',
  ERP_HR: 'erp:hr',
  ERP_ASSETS: 'erp:assets',
  ERP_SETTINGS: 'erp:settings',
  ERP_DATA: 'erp:data',

  // Admin
  USERS_MANAGE: 'users:manage',
  ROLES_MANAGE: 'roles:manage',
  COMPANY_SETTINGS: 'company:settings',

  // Audit
  AUDIT_VIEW: 'audit:view',
  AUDIT_SIGNOFF: 'audit:signoff',
} as const

export type PermissionKey = keyof typeof PERMISSIONS

// Build the role hierarchy explicitly to avoid TDZ self-reference issues.
const CASHIER_PERMISSIONS: string[] = [
  PERMISSIONS.POS_SCAN,
  PERMISSIONS.POS_CHECKOUT,
  PERMISSIONS.POS_RETURNS,
  PERMISSIONS.POS_RECEIPT_PRINT,
  PERMISSIONS.INVENTORY_VIEW,
  // ↓↓↓ NEW: cashiers can see current stock (they need to know what to sell) ↓↓↓
  PERMISSIONS.INVENTORY_CURRENT_STOCK,
  PERMISSIONS.PRODUCTS_VIEW,
  PERMISSIONS.CUSTOMERS_VIEW,
  PERMISSIONS.CUSTOMERS_LEDGER_VIEW,
  PERMISSIONS.REPORTS_SALES,
  // Cashiers can open the Reports module (they have the Sales Report tab)
  PERMISSIONS.REPORTS_MODULE_ACCESS,
]

const MANAGER_PERMISSIONS: string[] = [
  // NOTE: No POS_SCAN/POS_CHECKOUT/POS_RETURNS/POS_RECEIPT_PRINT — cashiers only
  PERMISSIONS.INVENTORY_VIEW,
  PERMISSIONS.INVENTORY_CURRENT_STOCK,
  PERMISSIONS.PRODUCTS_VIEW,
  PERMISSIONS.PRODUCTS_MANAGE,
  PERMISSIONS.CATEGORIES_MANAGE,
  PERMISSIONS.CUSTOMERS_VIEW,
  PERMISSIONS.CUSTOMERS_MANAGE,
  PERMISSIONS.CUSTOMERS_PAYMENT,
  PERMISSIONS.CUSTOMERS_LEDGER_VIEW,
  PERMISSIONS.SUPPLIERS_VIEW,
  PERMISSIONS.PURCHASES_VIEW,
  PERMISSIONS.PURCHASES_MANAGE,
  PERMISSIONS.INVENTORY_STOCK_IN,
  PERMISSIONS.INVENTORY_STOCK_OUT,
  PERMISSIONS.INVENTORY_LEDGER_VIEW,
  PERMISSIONS.INVENTORY_STOCK_MOVEMENTS,
  PERMISSIONS.INVENTORY_TRANSACTIONS,
  PERMISSIONS.REPORTS_SALES,
  // Managers can open the Reports module (Sales Report / Top Products /
  // Inventory Valuation tabs)
  PERMISSIONS.REPORTS_MODULE_ACCESS,
  // NOTE: REPORTS_REVENUE (Revenue module) is intentionally NOT granted to
  // MANAGER by default — the owner does not want managers seeing revenue
  // amounts. Grant it to a role from Roles & Permissions when needed.
  // NOTE: DASHBOARD_VIEW is also not granted to MANAGER by default.
  // NOTE: REPORTS_DATE_RANGE is NOT granted to MANAGER either — Reports is
  // locked to Today for managers; the Super Admin can pick custom ranges.
  PERMISSIONS.REPORTS_TOP_PRODUCTS,
  PERMISSIONS.REPORTS_INVENTORY,
  PERMISSIONS.ERP_HR,
  PERMISSIONS.AUDIT_VIEW,
]

const ADMIN_PERMISSIONS: string[] = [
  ...MANAGER_PERMISSIONS,
  PERMISSIONS.DASHBOARD_VIEW,
  // Owner-level: admins keep the Revenue module even though managers don't.
  PERMISSIONS.REPORTS_REVENUE,
  PERMISSIONS.SUPPLIERS_MANAGE,
  PERMISSIONS.SUPPLIERS_LEDGER_VIEW,
  PERMISSIONS.PURCHASES_APPROVE,
  PERMISSIONS.ERP_ACCOUNTS,
  PERMISSIONS.ERP_ASSETS,
  PERMISSIONS.ERP_SETTINGS,
  PERMISSIONS.USERS_MANAGE,
  PERMISSIONS.COMPANY_SETTINGS,
  PERMISSIONS.AUDIT_SIGNOFF,
]

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  CASHIER: CASHIER_PERMISSIONS,
  MANAGER: MANAGER_PERMISSIONS,
  ADMIN: ADMIN_PERMISSIONS,
  SUPER_ADMIN: Object.values(PERMISSIONS),
}

// Roles that see the Sales History money totals by default when NO DB role
// row exists. SUPER_ADMIN always has every permission. To give ADMIN/MANAGER
// access, tick "Sales History Totals" for that role in Roles & Permissions.
const SALES_TOTALS_ROLES = ['SUPER_ADMIN']

// Roles that may pick a custom date range on the Reports page when NO DB
// role row exists. Default: Super Admin only — everyone else is locked to
// Today's transactions. Grant per role via "Reports: Select Custom Date
// Range" in Roles & Permissions.
const REPORTS_DATE_RANGE_ROLES = ['SUPER_ADMIN']

export function hasPermission(role: string, permission: string, effectivePermissions?: string[] | null): boolean {
  if (effectivePermissions !== undefined && effectivePermissions !== null) {
    return effectivePermissions.includes(permission)
  }
  if (permission === PERMISSIONS.SALES_TOTALS_VIEW) {
    return SALES_TOTALS_ROLES.includes(role)
  }
  if (permission === PERMISSIONS.REPORTS_DATE_RANGE) {
    return REPORTS_DATE_RANGE_ROLES.includes(role)
  }
  return (ROLE_PERMISSIONS[role] || []).includes(permission)
}

// Sidebar nav config — role-aware
export interface NavItem {
  id: string
  label: string
  icon: string  // lucide icon name
  permission?: string
  badge?: string
  href?: string  // ← NEW: when set, sidebar links to this route instead of switching view
}

export interface NavGroup {
  id: string
  label: string
  items: NavItem[]
}

export const POS_NAV: NavGroup[] = [
  {
    id: 'main',
    label: 'Operations',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', permission: PERMISSIONS.DASHBOARD_VIEW },
      { id: 'pos', label: 'Point of Sale', icon: 'ScanLine', permission: PERMISSIONS.POS_SCAN },
      { id: 'sales', label: 'Sales History', icon: 'ShoppingCart', permission: PERMISSIONS.REPORTS_SALES },
      { id: 'returns', label: 'Returns', icon: 'Undo2', permission: PERMISSIONS.POS_RETURNS },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalogue',
    items: [
      { id: 'products', label: 'Products', icon: 'Package', permission: PERMISSIONS.PRODUCTS_VIEW },
      { id: 'categories', label: 'Categories', icon: 'FolderTree', permission: PERMISSIONS.CATEGORIES_MANAGE },
      { id: 'inventory', label: 'Inventory', icon: 'Warehouse', permission: PERMISSIONS.INVENTORY_VIEW },
      { id: 'product-ledger', label: 'Product Ledger', icon: 'BookText', permission: PERMISSIONS.INVENTORY_LEDGER_VIEW },
    ],
  },
  {
    id: 'people',
    label: 'People',
    items: [
      { id: 'customers', label: 'Customers', icon: 'Users', permission: PERMISSIONS.CUSTOMERS_VIEW },
      { id: 'suppliers', label: 'Suppliers', icon: 'Truck', permission: PERMISSIONS.SUPPLIERS_VIEW },
      { id: 'purchases', label: 'Purchases', icon: 'ClipboardList', permission: PERMISSIONS.PURCHASES_VIEW },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    items: [
      // Each Insights module has its OWN access key now (Reports used to be
      // wrongly gated by the Revenue permission): "Reports Module Access"
      // gates this entry, "Revenue Module Access" gates Revenue.
      { id: 'reports', label: 'Reports', icon: 'BarChart3', permission: PERMISSIONS.REPORTS_MODULE_ACCESS },
      { id: 'revenue', label: 'Revenue', icon: 'TrendingUp', permission: PERMISSIONS.REPORTS_REVENUE },
    ],
  },
  {
    id: 'erp',
    label: 'ERP Modules',
    items: [
      { id: 'accounts', label: 'Accounts', icon: 'Wallet', permission: PERMISSIONS.ERP_ACCOUNTS },
      { id: 'hr', label: 'Human Resources', icon: 'UserCog', permission: PERMISSIONS.ERP_HR },
      { id: 'assets', label: 'Assets', icon: 'Building2', permission: PERMISSIONS.ERP_ASSETS },
      { id: 'data', label: 'Data Management', icon: 'Database', permission: PERMISSIONS.ERP_DATA },
    ],
  },
  {
    id: 'audit',
    label: 'Audit & Compliance',
    items: [
      { id: 'audit', label: 'Audit Trail', icon: 'ShieldCheck', permission: PERMISSIONS.AUDIT_VIEW },
    ],
  },
  {
    id: 'admin',
    label: 'Administration',
    items: [
      { id: 'users', label: 'Users', icon: 'UserPlus', permission: PERMISSIONS.USERS_MANAGE },
      { id: 'rbac', label: 'Roles & Permissions', icon: 'Shield', permission: PERMISSIONS.USERS_MANAGE },
      { id: 'settings', label: 'Settings', icon: 'Settings', permission: PERMISSIONS.COMPANY_SETTINGS },
    ],
  },

  // ↓↓↓ UPDATED: Inventory Management — now role-aware (with permissions) ↓↓↓
  {
    id: 'inventory-new',
    label: 'Inventory Mgmt',
    items: [
      {
        id: 'stock-movements',
        label: 'Stock Movement',
        icon: 'Package',
        href: '/stock-movements',
        permission: PERMISSIONS.INVENTORY_STOCK_MOVEMENTS,   // ← MANAGER + ADMIN
      },
      {
        id: 'stock-current',
        label: 'Current Stock',
        icon: 'Warehouse',
        href: '/stock-current',
        permission: PERMISSIONS.INVENTORY_CURRENT_STOCK,     // ← CASHIER + MANAGER + ADMIN
      },
      {
        id: 'transactions',
        label: 'Transactions',
        icon: 'ClipboardList',
        href: '/transactions',
        permission: PERMISSIONS.INVENTORY_TRANSACTIONS,      // ← MANAGER + ADMIN
      },
    ],
  },
  // ↓↓↓ ADD THIS NEW GROUP at the end of POS_NAV ↓↓↓
  {
    id: 'online-store',
    label: 'Online Store',
    items: [
      { id: 'online-orders', label: 'Online Orders', icon: 'ShoppingBag', permission: PERMISSIONS.PURCHASES_VIEW },
    ],
  },
]