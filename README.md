# Grox Supermarket — POS & ERP System

## Quick Start (Development)

```bash
bun install          # Install dependencies
bun run db:generate  # Generate Prisma client
bun run db:push      # Create database tables
bun run dev          # Start dev server at http://localhost:3000
```

## Login Credentials
- Admin: admin@grox.com / admin123
- Manager: manager@grox.com / manager123
- Cashier: cashier@grox.com / cashier123

## Desktop App (Electron)

```bash
# 1. Build Next.js production bundle
bun run build

# 2. Run as desktop app (dev mode — needs dev server running)
bun run electron:dev

# 3. Build as installable desktop executable (.exe / .dmg / .AppImage)
bun run electron:build
```

Output will be in the `release/` directory.

## Features
- POS with barcode scanning, suspend/park cart, wholesale mode
- Sales History with invoice detail sidebar
- Returns with 4-step process
- Products, Categories, Inventory, Product Ledger
- Customers & Suppliers with ledger tracking
- Reports with PDF/Excel export + clickable daily breakdown
- Revenue analytics with profit waterfall, Pareto chart
- Accounts (double-entry bookkeeping + trial balance)
- HR (employees, departments, payroll, leave management)
- Assets (fixed asset register + depreciation)
- Data Management (MongoDB ZIP import + per-table clear)
- Audit Trail (transaction log + anomaly detection + sign-offs)
- RBAC (role-based access control with permission matrix)
- Dark web3 theme (Solana-inspired gradients)

## Tech Stack
- Next.js 16 + TypeScript 5 + Tailwind CSS 4 + shadcn/ui
- Prisma 6 + SQLite (dev) / MongoDB Atlas (production)
- Electron 33 for desktop app
- Recharts for data visualization
- Framer Motion for animations
