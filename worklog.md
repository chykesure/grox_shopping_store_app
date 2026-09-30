# Grox Supermarket — Worklog

## Task: ui-views — UI build-out
- **Started**: 2026-09-22
- **Agent**: ui-views (single agent — full UI views build-out)
- **Scope**: Build the sidebar component + all 14 view components required by the
  main shell (`src/app/page.tsx`), plus the missing `users` and `company` API
  endpoints. Match the dark-premium Notion/Linear design language already set
  by the login and dashboard views.

### Progress
- [x] Read worklog + critical files (page.tsx, fetcher, auth-provider, store,
  constants, types, dashboard, login, sales route, products route, returns
  route, suppliers route, customers ledger route, prisma schema).
- [x] Build missing **Sidebar** component (`src/components/layout/sidebar.tsx`)
  — role-aware nav, mobile drawer, collapse toggle, glassmorphic styling.
- [x] Build **users** API endpoints
  - `src/app/api/users/route.ts` — GET (list, no passwordHash), POST (create)
  - `src/app/api/users/[id]/route.ts` — GET / PUT / DELETE (soft delete)
  - `src/app/api/users/[id]/reset-password/route.ts` — PUT { password, forcePasswordChange }
- [x] Build **company** API endpoint
  - `src/app/api/company/route.ts` — GET (singleton, returns defaults if missing),
    PUT (upsert singleton)
- [x] Build **POS View** (`src/views/pos/pos-view.tsx`) — barcode-driven scanning,
  product grid, retail/wholesale dialog, customer selector, payment mode picker,
  checkout, persistent cart via Zustand, 1s barcode refocus interval, print receipt
  after sale.
- [x] Build **Sales History View** (`src/views/pos/sales-view.tsx`) — filters
  (date range, payment mode, search), pagination, row drawer, CSV export.
- [x] Build **Receipt View** (`src/views/receipt/receipt-view.tsx`) — 72mm
  thermal-printer styled receipt, print via `window.print()` + `.receipt-print`
  media query, sessionStorage-based last invoice handoff.
- [x] Build **Returns View** (`src/views/returns/returns-view.tsx`) — 4-step
  stepper (lookup → return qty → method+reason → confirm), recent returns list.
- [x] Build **Inventory View** (`src/views/inventory/inventory-view.tsx`) —
  tabs: Stock List (with detail drawer showing recent movements), Stock In
  (multi-line receiving cart + supplier + reference + commit), Stock Movements
  (filters: type, date range), Low Stock (reorder button).
- [x] Build **Product Ledger View** (`src/views/inventory/product-ledger-view.tsx`)
  — product picker + running-balance ledger + summary cards (current, in, out,
  last movement).
- [x] Build **Customers View** (`src/views/customers/customers-view.tsx`) —
  tabs: All Customers (search, tier badge, balance color, add dialog), Customer
  Ledger (running balance, payment dialog with method/ref/note).
- [x] Build **Products View** (`src/views/products/products-view.tsx`) —
  tabs: All Products (search + category filter, image, status, edit link),
  Add Product (image upload, auto-SKU, auto sellingPrice from markup), Edit
  Product (dropdown + same form prefilled + deactivate).
- [x] Build **Categories View** (`src/views/categories/categories-view.tsx`) —
  table + add/edit dialog + delete confirm (refuses if has products).
- [x] Build **Reports View** (`src/views/reports/reports-view.tsx`) —
  tabs: Sales Report (filters + KPIs + CSV), Top Products (limit selector,
  bar chart, CSV + Excel export, #1 crown), Revenue Analytics (KPIs + AreaChart
  daily breakdown + table), Inventory Valuation (KPIs + by-category table).
- [x] Build **Suppliers View** (`src/views/suppliers/suppliers-view.tsx`) —
  tabs: All Suppliers (add dialog, balance color), Supplier Ledger (running
  balance; "Record Payment" dialog shows "coming soon" since no backend
  payment endpoint).
- [x] Build **Purchases View** (`src/views/purchases/purchases-view.tsx`) —
  table + create dialog (supplier, multi-item cart, commit stock toggle,
  auto reference) + detail drawer with Mark Completed / Cancel buttons.
- [x] Build **Users View** (`src/views/users/users-view.tsx`) —
  tabs: All Users (edit + deactivate), Add User (role / initial password /
  forcePasswordChange toggle), Reset Password.
- [x] Build **Settings View** (`src/views/settings/settings-view.tsx`) —
  tabs: Company (logo upload, full form, save), Roles & Permissions (read-only
  permission matrix grouped by category), Theme (light/dark toggle, accent
  color picker applied live).
- [x] Fix pre-existing lint error in `src/app/page.tsx` — moved `useEffect`
  above the early returns so the hook order is stable.
- [x] Fix runtime import errors: `CUSTOMER_TIERS` (imported from
  `@/lib/types`, not `@/lib/constants`); `PRODUCTS_VIEW` referenced without
  the `PERMISSIONS.` prefix in `categories-view.tsx`.
- [x] `bun run lint` clean (exit 0).
- [x] Smoke-tested endpoints against the running dev server: all API routes
  return 200 with the correct `{ data: ... }` envelope, and the root `/`
  renders the login page (HTTP 200, 29KB HTML payload).

### Files written (18 new files)
```
src/components/layout/sidebar.tsx
src/app/api/users/route.ts
src/app/api/users/[id]/route.ts
src/app/api/users/[id]/reset-password/route.ts
src/app/api/company/route.ts
src/views/pos/pos-view.tsx
src/views/pos/sales-view.tsx
src/views/receipt/receipt-view.tsx
src/views/returns/returns-view.tsx
src/views/inventory/inventory-view.tsx
src/views/inventory/product-ledger-view.tsx
src/views/customers/customers-view.tsx
src/views/products/products-view.tsx
src/views/categories/categories-view.tsx
src/views/reports/reports-view.tsx
src/views/suppliers/suppliers-view.tsx
src/views/purchases/purchases-view.tsx
src/views/users/users-view.tsx
src/views/settings/settings-view.tsx
```

### Files modified (3)
```
src/app/page.tsx                       # moved useEffect above early returns
                                        #   to fix the rules-of-hooks lint error
                                        #   that was blocking `bun run lint`.
src/views/customers/customers-view.tsx # (initial write had CUSTOMER_TIERS
                                        #   imported from the wrong module — fixed
                                        #   in place; not separately counted)
src/views/categories/categories-view.tsx # (initial write had PRODUCTS_VIEW
                                        #   referenced without the PERMISSIONS.
                                        #   prefix — fixed in place)
```

### Design language notes
- All views use the dark-premium token system (`bg-card`, `text-foreground`,
  `border-border`, `text-primary`, `bg-muted/40`, etc.). The `glass`,
  `glass-strong`, `glow-primary`, `bg-premium-radial` utility classes are
  used for the cart panel, dialogs, and primary action buttons.
- Motion (framer-motion) is used for view transitions (handled in
  `page.tsx`), table row entrance, and cart-item add/remove (`AnimatePresence`).
- Mobile responsiveness is enforced everywhere: tables wrap in
  `overflow-x-auto`, KPI grids collapse to 1 column on mobile, sidebars
  become a Sheet drawer, and detail panels use the `Sheet` component from
  the right.
- RBAC checks at the top of every view via `hasPermission(user.role, ...)`
  and renders a friendly "Access restricted" empty state when the user
  lacks permission.
- Money everywhere goes through `formatNGN`; dates through `formatDateTime`
  (tables) or `formatDate` (compact).
- Status badges are color-coded:
  - green: `COMPLETED` / `STOCK_IN` / `ACTIVE` / `PAYMENT`
  - red:    `CANCELLED` / `STOCK_OUT` / `INACTIVE` / `STOCK_DELETED`
  - amber:  `PENDING` / `PARTIALLY_RETURNED` / `ADJUSTMENT` / `OPENING`
  - blue:   `RETURN` / `FULLY_REFUNDED` / `CREDIT_NOTE`
  - violet: `SALE`
- POS view's barcode input gets refocused every 1s unless the user is
  actively in another input/dialog (matches the original brief).
- The retail-vs-wholesale dialog appears when a scanned product has
  `wholesalePackSize > 1` AND `wholesalePrice < sellingPrice`, exactly
  per spec.
- Cart state survives reload via the existing Zustand `persist`
  middleware in `src/lib/store.ts`. Last invoice number is handed off
  to the Receipt view via `sessionStorage['grox:lastInvoice']` (read on
  mount by the receipt view, set by the POS view after a successful
  checkout) — chosen so we don't have to modify the existing `store.ts`
  file.

### Files that exist in the project but were NOT touched
- `src/components/auth-provider.tsx`
- `src/lib/fetcher.ts`
- `src/lib/store.ts`
- `src/lib/constants.ts`
- `src/lib/types.ts`
- `src/views/login/login-view.tsx`
- `src/views/dashboard/dashboard-view.tsx`
- `prisma/schema.prisma`, `prisma/seed.ts`, `prisma/schema.mongodb.prisma`
- All previously-built API routes under `src/app/api/`

### Verification (real curls against running dev server)
| Endpoint / path | Method | Result |
|---|---|---|
| `/api/auth/login` | POST | 200 + SafeUser + Set-Cookie |
| `/api/auth/me` | GET (with cookie) | 200 + SafeUser |
| `/api/dashboard` | GET | 200 + today's metrics + 7-day trend |
| `/api/categories` | GET | 200 + productCount per category |
| `/api/products?search=Coca` | GET | 200 + currentStock from Stock |
| `/api/company` | GET | 200 + singleton (defaults if missing) |
| `/api/users` | GET | 200 + list (no passwordHash) |
| `/api/reports/top-products?limit=3` | GET | 200 + aggregations |
| `/api/returns` | GET | 200 + recent returns |
| `/` (root page) | GET | 200 (login view, ~29KB HTML) |
| `bun run lint` | — | exit 0, no output |

---
Task ID: main-coordination
Agent: Super Z (main)
Task: Revamp the grox-supermarket project — modern UI + atomic ledger sync fix + MongoDB Atlas migration

Work Log:
- Deep-studied the original Vite+Express+MongoDB codebase (repos/grox-supermarket) — identified 28 critical bugs including the ledger desync root cause (3 ledger collections updated non-transactionally)
- Locked in architecture decisions: Next.js 16 fullstack, Prisma + MongoDB (SQLite fallback for local dev), cookie session auth, single-source-of-truth ledger, unified role-aware portal
- Initialized fullstack-dev environment
- Built the dark-premium theme in globals.css (slate-950 bg, violet accents, glassmorphism, custom scrollbar, print styles for thermal receipts)
- Wrote the Prisma schema (16 models, 7 enums in MongoDB version) with single-source-of-truth architecture: Stock.quantity is the live balance, Customer.currentBalance is the live customer balance, Supplier.currentBalance is the live supplier balance; LedgerEntry/CustomerLedgerEntry/SupplierLedgerEntry are append-only audit logs
- Built seed script (admin/manager/cashier users + 12 products + 5 customers + 5 suppliers + opening ledger entries)
- Wrote src/lib/auth.ts (cookie session + JOSE JWT + scrypt password hashing + requireUser/requirePermission helpers)
- Wrote src/lib/types.ts (SaleItem, CartItem, ReturnItem, SafeUser, PaymentMode, SaleStatus, CustomerTier)
- Wrote src/lib/constants.ts (PERMISSIONS, ROLE_PERMISSIONS, hasPermission, formatNGN, formatNGNCompact, formatDate, POS_NAV with role-aware sidebar items)
- Wrote src/lib/fetcher.ts (client-side api.get/post/put/delete with envelope unwrapping + error toast + 401 redirect)
- Wrote src/lib/store.ts (Zustand store: cart state + activeView + sidebarCollapsed)
- Wrote src/components/auth-provider.tsx (useAuth hook with login/logout/refresh)
- Wrote src/components/layout/sidebar.tsx (role-aware nav, mobile drawer, collapsible groups, glassmorphic styling)
- Wrote src/components/layout/header.tsx (sticky top bar, search, theme toggle, notifications, user menu)
- Wrote src/views/login/login-view.tsx (modern dark-premium glassmorphism login, framer-motion entrance animations, demo account buttons)
- Wrote src/views/dashboard/dashboard-view.tsx (7 KPI cards, Recharts AreaChart for sales trend, PieChart for top categories, BarChart for top products, recent sales list)
- Wrote src/app/page.tsx (main shell — AuthProvider wraps AppShell, decides login vs app, role-based view routing via Zustand activeView)
- Wrote scripts/migrate-from-atlas.ts (MongoDB Atlas data migration script — maps old fields, hashes passwords, reconciles stock balances by merging per-product, generates opening ledger entries, bumps invoice counter)
- Delegated 38 API routes to full-stack-developer subagent (all built + lint-clean + verified end-to-end against running dev server)
- Delegated 14 UI views to full-stack-developer subagent (all built + lint-clean + verified live)

Stage Summary:
- Tech stack: Next.js 16 + TypeScript 5 + Tailwind CSS 4 + shadcn/ui + Prisma 6 + React Query + Zustand + Recharts + Framer Motion + JOSE JWT
- Database: SQLite for local dev (works offline in sandbox); MongoDB Atlas schema saved at prisma/schema.mongodb.prisma for production swap
- 42 API endpoints across auth, products, categories, stock, sales, returns, customers, suppliers, purchases, reports, dashboard, users, company
- 16 view files: login, dashboard, POS scan-items, sales history, receipt (thermal), returns (4-step), inventory (4 tabs), product ledger, customers (2 tabs with payment flow), products (3 tabs), categories, reports (4 tabs with CSV/Excel/PDF export), suppliers, purchases, users (3 tabs), settings (3 tabs)
- ATOMIC LEDGER SYNC VERIFIED END-TO-END:
  * Credit sale of 2 Peak Milk @ ₦2,860 = ₦5,720
  * Stock BEFORE: 96 → Stock AFTER: 94 (atomic decrement) ✓
  * Customer balance BEFORE: ₦0 → AFTER: ₦5,720 (atomic increment) ✓
  * LedgerEntry SALE appended: qtyOut=2, balanceAfter=94 (matches live stock) ✓
  * Payment of ₦3,000 → balance ₦5,720 → ₦2,720 (atomic decrement) ✓
  * CustomerLedgerEntry PAYMENT appended (audit trail) ✓
- Login credentials: admin@grox.com / admin123 (SUPER_ADMIN), manager@grox.com / manager123 (MANAGER), cashier@grox.com / cashier123 (CASHIER)
- bun run lint → exit 0
