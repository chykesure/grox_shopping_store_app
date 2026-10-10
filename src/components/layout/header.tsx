// Grox Supermarket — header (sticky top bar)
'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Menu, Search, Bell, Sun, Moon, LogOut } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/components/auth-provider'
import { useAppStore } from '@/lib/store'

interface HeaderProps {
  onMenuClick: () => void
}

export function Header({ onMenuClick }: HeaderProps) {
  const { user, logout } = useAuth()
  const { activeView } = useAppStore()
  const { theme, setTheme } = useTheme()
  const router = useRouter()

  const viewLabels: Record<string, string> = {
    dashboard: 'Dashboard',
    pos: 'Point of Sale',
    sales: 'Sales History',
    returns: 'Returns',
    products: 'Products',
    categories: 'Categories',
    inventory: 'Inventory',
    'product-ledger': 'Product Ledger',
    customers: 'Customers',
    suppliers: 'Suppliers',
    purchases: 'Purchases',
    reports: 'Reports',
    revenue: 'Revenue Analytics',
    accounts: 'Accounts',
    hr: 'Human Resources',
    assets: 'Assets',
    users: 'User Management',
    'data-import': 'Data Import',
    settings: 'Settings',
  }

  const title = viewLabels[activeView] || 'Dashboard'

  // Exit button — calls logout (which clears cookie + local state), then redirect to login
  const handleExit = async () => {
    try {
      // Call logout API to clear the session cookie
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch (e) {
      // Even if API fails, proceed with local logout
      console.error('Logout API error:', e)
    }
    // Clear local auth state
    await logout()
    // Redirect to login page
    router.push('/login')
  }

  return (
    <header className="h-16 sticky top-0 z-30 flex items-center gap-3 px-4 lg:px-6 glass border-b border-border/40">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onMenuClick}
      >
        <Menu className="h-5 w-5" />
      </Button>

      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-lg font-semibold tracking-tight truncate">{title}</h1>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {/* Search (hidden on small screens) */}
        <div className="relative hidden md:block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search products, customers..."
            className="pl-9 h-9 w-64 bg-background/50"
          />
        </div>

        {/* Theme toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          <span className="sr-only">Toggle theme</span>
        </Button>

        {/* Notifications */}
        <Button variant="ghost" size="icon" className="h-9 w-9 relative">
          <Bell className="h-4 w-4" />
          <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-primary pulse-dot" />
        </Button>

        {/* EXIT button — visible, calls handleExit */}
        <Button
          variant="outline"
          size="sm"
          onClick={handleExit}
          className="h-9 gap-1.5"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Exit</span>
        </Button>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-full p-1 hover:bg-accent transition-colors">
              <div className="h-8 w-8 rounded-full bg-brand-gradient flex items-center justify-center text-xs font-semibold text-white">
                {user?.username.charAt(0).toUpperCase()}
              </div>
              <span className="hidden sm:inline text-sm font-medium pr-2">{user?.username}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="space-y-0.5">
                <div>{user?.username}</div>
                <div className="text-xs font-normal text-muted-foreground">{user?.email}</div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => useAppStore.getState().setActiveView('settings')}>
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={handleExit}
            >
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}