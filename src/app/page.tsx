// Grox Supermarket — main app shell
// Decides between login and the app, then routes between views
'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AuthProvider, useAuth } from '@/components/auth-provider'
import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { LoginView } from '@/views/login/login-view'
import { DashboardView } from '@/views/dashboard/dashboard-view'
import { POSView } from '@/views/pos/pos-view'
import { InventoryView } from '@/views/inventory/inventory-view'
import { CustomersView } from '@/views/customers/customers-view'
import { ProductsView } from '@/views/products/products-view'
import { ReportsView } from '@/views/reports/reports-view'
import { RevenueView } from '@/views/revenue/revenue-view'
import { AccountsView } from '@/views/accounts/accounts-view'
import { HrView } from '@/views/hr/hr-view'
import { AssetsView } from '@/views/assets/assets-view'
import { DataView } from '@/views/data/data-view'
import { AuditView } from '@/views/audit/audit-view'
import { ReturnsView } from '@/views/returns/returns-view'
import { SuppliersView } from '@/views/suppliers/suppliers-view'
import { PurchasesView } from '@/views/purchases/purchases-view'
import { UsersView } from '@/views/users/users-view'
import { RbacView } from '@/views/rbac/rbac-view'
import { SettingsView } from '@/views/settings/settings-view'
import { DataImportView } from '@/views/data-import/data-import-view'
import { SalesView } from '@/views/pos/sales-view'
import { ReceiptView } from '@/views/receipt/receipt-view'
import { CategoriesView } from '@/views/categories/categories-view'
import { ProductLedgerView } from '@/views/inventory/product-ledger-view'
import { useAppStore } from '@/lib/store'
import { Skeleton } from '@/components/ui/skeleton'
import { OnlineOrdersView } from '@/views/online-orders/online-orders-view'
import { LandingView } from '@/views/landing/landing-view'

function AppShell() {
  const { user, loading } = useAuth()
  const { activeView, setActiveView } = useAppStore()
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false)

  // Role-based default view — keep this ABOVE the early returns so the hook order
  // is stable across renders.
  React.useEffect(() => {
    if (user && activeView === 'dashboard' && user.role === 'CASHIER') {
      setActiveView('pos')
    }
  }, [user, activeView, setActiveView])

  // Scroll to top when the active view changes
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [activeView])

  // Loading state — checking session
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background bg-premium-radial">
        <div className="space-y-4 text-center">
          <div className="relative inline-block">
            <div className="absolute inset-0 bg-primary blur-lg opacity-40 animate-pulse" />
            <div className="relative h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-primary/70 mx-auto" />
          </div>
          <div className="text-sm text-muted-foreground">Loading…</div>
        </div>
      </div>
    )
  }

  // Not authenticated — redirect to storefront
    // Not authenticated — show landing page
  if (!user) {
    return <LandingView />
  }

  // Render the active view
  function renderView() {
    switch (activeView) {
      case 'dashboard': return <DashboardView />
      case 'pos': return <POSView />
      case 'sales': return <SalesView />
      case 'receipt': return <ReceiptView />
      case 'returns': return <ReturnsView />
      case 'products': return <ProductsView />
      case 'categories': return <CategoriesView />
      case 'inventory': return <InventoryView />
      case 'product-ledger': return <ProductLedgerView />
      case 'customers': return <CustomersView />
      case 'suppliers': return <SuppliersView />
      case 'purchases': return <PurchasesView />
      case 'reports': return <ReportsView />
      case 'revenue': return <RevenueView />
      case 'accounts': return <AccountsView />
      case 'hr': return <HrView />
      case 'assets': return <AssetsView />
      case 'data': return <DataView />
      case 'audit': return <AuditView />
      case 'users': return <UsersView />
      case 'rbac': return <RbacView />
      case 'data-import': return <DataImportView />
      case 'settings': return <SettingsView />
      case 'online-orders': return <OnlineOrdersView />
      default: return <DashboardView />
    }
  }

  return (
    <div className="min-h-screen bg-background bg-premium-radial">
      <div className="flex">
        <Sidebar
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          <Header onMenuClick={() => setMobileSidebarOpen(true)} />
          <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.15 }}
              >
                {renderView()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </div>
  )
}

export default function Home() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}
