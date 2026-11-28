// Grox Supermarket — sidebar (role-aware nav)
'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, ScanLine, ShoppingCart, Undo2, Package, FolderTree,
  Warehouse, BookText, Users, Truck, ClipboardList, BarChart3,
  TrendingUp, Wallet, UserCog, Building2, UserPlus, Settings, Database, ShieldCheck, Shield,
  Store, X, ChevronLeft, type LucideIcon,
} from 'lucide-react'
import { ShoppingBag } from 'lucide-react'
import { useAppStore } from '@/lib/store'
import { useAuth } from '@/components/auth-provider'
import { POS_NAV, hasPermission, APP_NAME, APP_TAGLINE } from '@/lib/constants'
import { api } from '@/lib/fetcher'

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard, ScanLine, ShoppingCart, Undo2, Package, FolderTree,
  Warehouse, BookText, Users, Truck, ClipboardList, BarChart3,
  TrendingUp, Wallet, UserCog, Building2, UserPlus, Settings, Database, ShieldCheck, Shield, ShoppingBag,
}

interface SidebarProps {
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const { activeView, setActiveView, sidebarCollapsed, setSidebarCollapsed } = useAppStore()
  const router = useRouter()
  const pathname = usePathname()
  const { user, permissions } = useAuth()
  const navRef = React.useRef<HTMLElement>(null)

  // Pending online orders count for badge
  const [pendingOrders, setPendingOrders] = React.useState(0)

  React.useEffect(() => {
    // Fetch pending count immediately
    api.get<{ pending: number }>('/api/online-orders/count')
      .then((data) => setPendingOrders(data.pending || 0))
      .catch(() => {})

    // Poll every 60 seconds
    const interval = setInterval(() => {
      api.get<{ pending: number }>('/api/online-orders/count')
        .then((data) => setPendingOrders(data.pending || 0))
        .catch(() => {})
    }, 60000)

    return () => clearInterval(interval)
  }, [])

  // Save sidebar scroll position before navigation, restore on mount
  React.useEffect(() => {
    const nav = navRef.current
    if (!nav) return

    // Restore scroll position from sessionStorage
    const savedScroll = sessionStorage.getItem('sidebarScrollTop')
    if (savedScroll) {
      requestAnimationFrame(() => {
        nav.scrollTop = parseInt(savedScroll, 10)
      })
    }

    // Save scroll position on scroll
    const handleScroll = () => {
      sessionStorage.setItem('sidebarScrollTop', String(nav.scrollTop))
    }
    nav.addEventListener('scroll', handleScroll, { passive: true })
    return () => nav.removeEventListener('scroll', handleScroll)
  }, [pathname])

  // Mobile drawer
  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCloseMobile}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        className={`
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
          fixed lg:sticky top-0 z-50 lg:z-30
          h-screen shrink-0
          transition-transform duration-300 ease-in-out
          glass-strong border-r border-border/40
          flex flex-col
          ${sidebarCollapsed ? 'w-[76px]' : 'w-[260px]'}
        `}
      >
        {/* Brand header */}
        <div className="h-16 px-4 flex items-center gap-3 border-b border-border/40 shrink-0">
          <div className="relative shrink-0">
            <div className="absolute inset-0 bg-brand-gradient blur-md opacity-60" />
            <div className="relative h-9 w-9 rounded-lg bg-brand-gradient flex items-center justify-center glow-brand">
              <Store className="h-4 w-4 text-white" />
            </div>
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold tracking-tight truncate">{APP_NAME}</div>
              <div className="text-[10px] text-muted-foreground truncate">{APP_TAGLINE}</div>
            </div>
          )}
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md hover:bg-accent text-muted-foreground"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav groups */}
        <nav ref={navRef} className="flex-1 overflow-y-auto py-3 px-2 space-y-5 custom-scroll">
          {POS_NAV.map((group) => {
            const visibleItems = group.items.filter((item) => {
              if (!item.permission) return true
              return hasPermission(user?.role || 'CASHIER', item.permission, permissions)
            })
            if (visibleItems.length === 0) return null
            return (
              <div key={group.id} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                    {group.label}
                  </div>
                )}
                {visibleItems.map((item) => {
                  const Icon = ICONS[item.icon] || Package
                  const isActive = activeView === item.id && pathname === '/'

                  // If item has href, render as real Next.js route link
                  if (item.href) {
                    const isRouteActive = pathname === item.href
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => {
                          // Save scroll position before navigating away
                          if (navRef.current) {
                            sessionStorage.setItem('sidebarScrollTop', String(navRef.current.scrollTop))
                          }
                          onCloseMobile()
                        }}
                        className={`
                          group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium
                          transition-all relative
                          ${isRouteActive
                            ? 'bg-brand-soft text-primary'
                            : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                          }
                          ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}
                        `}
                        title={sidebarCollapsed ? item.label : undefined}
                      >
                        {isRouteActive && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-brand-vertical" />
                        )}
                        <Icon className={`h-4 w-4 shrink-0 ${isRouteActive ? 'text-primary' : ''}`} />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        {item.id === 'online-orders' && pendingOrders > 0 && !sidebarCollapsed && (
                          <span className="ml-auto h-5 min-w-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                            {pendingOrders}
                          </span>
                        )}
                      </Link>
                    )
                  }

                  // Otherwise, render as internal view-switch link (original behavior)
                  return (
                    <Link
                      key={item.id}
                      href="#"
                      onClick={(e) => {
                        e.preventDefault()
                        setActiveView(item.id)
                        // If we're on a non-root route (e.g., /stock-movements),
                        // navigate back to / so the SPA can render the selected view.
                        if (typeof window !== 'undefined' && window.location.pathname !== '/') {
                          router.push('/')
                        }
                        onCloseMobile()
                      }}
                      className={`
                        group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium
                        transition-all relative
                        ${isActive
                          ? 'bg-brand-soft text-primary'
                          : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                        }
                        ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}
                      `}
                      title={sidebarCollapsed ? item.label : undefined}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-brand-vertical" />
                      )}
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-primary' : ''}`} />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      {item.id === 'online-orders' && pendingOrders > 0 && !sidebarCollapsed && (
                        <span className="ml-auto h-5 min-w-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                          {pendingOrders}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            )
          })}
        </nav>

        {/* Footer — collapse toggle (desktop only) */}
        <div className="p-2 border-t border-border/40 hidden lg:block">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="w-full flex items-center justify-center gap-2 rounded-md py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <ChevronLeft className={`h-4 w-4 transition-transform ${sidebarCollapsed ? 'rotate-180' : ''}`} />
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>
    </>
  )
}