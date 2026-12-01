// Grox Supermarket — Settings view
// Tabs: Company | Roles & Permissions | Theme
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Settings, Store, Mail, Phone, MapPin, Percent, Save, Loader2,
  AlertCircle, Shield, Palette, Sun, Moon, ImagePlus, X, Check,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { useTheme } from 'next-themes'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  APP_NAME, PERMISSIONS, ROLE_PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface CompanyInfo {
  id: string
  name: string
  address: string | null
  phone: string | null
  email: string | null
  logo: string | null
  currency: string
  currencySymbol: string
  taxRate: number
  receiptFooter: string | null
}

const ACCENT_COLORS: { id: string; label: string; value: string }[] = [
  { id: 'violet', label: 'Violet', value: 'oklch(0.62 0.22 295)' },
  { id: 'emerald', label: 'Emerald', value: 'oklch(0.65 0.18 162)' },
  { id: 'rose', label: 'Rose', value: 'oklch(0.62 0.21 15)' },
  { id: 'amber', label: 'Amber', value: 'oklch(0.7 0.19 60)' },
  { id: 'blue', label: 'Blue', value: 'oklch(0.6 0.18 250)' },
]

export function SettingsView() {
  const {user, permissions } = useAuth()
  const canCompany = hasPermission(user?.role || 'CASHIER', PERMISSIONS.COMPANY_SETTINGS, permissions)
  const [tab, setTab] = React.useState('company')

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Settings className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Settings</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="company"><Store className="h-3.5 w-3.5" /> Company</TabsTrigger>
          <TabsTrigger value="roles"><Shield className="h-3.5 w-3.5" /> Roles & Permissions</TabsTrigger>
          <TabsTrigger value="theme"><Palette className="h-3.5 w-3.5" /> Theme</TabsTrigger>
        </TabsList>

        <TabsContent value="company">
          {canCompany ? <CompanyTab /> : <AccessRestricted />}
        </TabsContent>
        <TabsContent value="roles"><RolesTab /></TabsContent>
        <TabsContent value="theme"><ThemeTab /></TabsContent>
      </Tabs>
    </div>
  )
}

function AccessRestricted() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
      <h3 className="text-lg font-semibold">Access restricted</h3>
      <p className="text-sm text-muted-foreground mt-1">
        Only administrators can change company settings.
      </p>
    </div>
  )
}

function CompanyTab() {
  const [company, setCompany] = React.useState<CompanyInfo | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)

  const [name, setName] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [logo, setLogo] = React.useState<string | null>(null)
  const [currency, setCurrency] = React.useState('NGN')
  const [currencySymbol, setCurrencySymbol] = React.useState('₦')
  const [taxRate, setTaxRate] = React.useState(0)
  const [receiptFooter, setReceiptFooter] = React.useState('')
  const [discountEnabled, setDiscountEnabled] = React.useState(false)
  const [discountRate, setDiscountRate] = React.useState(0)

  React.useEffect(() => {
    api.get<CompanyInfo>('/api/company')
      .then((c) => {
        setCompany(c)
        setName(c.name)
        setAddress(c.address || '')
        setPhone(c.phone || '')
        setEmail(c.email || '')
        setLogo(c.logo)
        setCurrency(c.currency)
        setCurrencySymbol(c.currencySymbol)
        setTaxRate(c.taxRate)
        setReceiptFooter(c.receiptFooter || '')
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))

    // Fetch discount settings
    api.get<{ enabled: boolean; rate: number }>('/api/settings/discount')
      .then((d) => {
        setDiscountEnabled(d.enabled)
        setDiscountRate(d.rate)
      })
      .catch(() => { })
  }, [])

  function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 50 * 1024 * 1024) {
      toast.error('Logo too large (max 50 MB)')
      return
    }
    const reader = new FileReader()
    reader.onloadend = () => setLogo(reader.result as string)
    reader.readAsDataURL(file)
  }

  async function save() {
    setSaving(true)
    try {
      await api.put('/api/company', {
        name,
        address: address || null,
        phone: phone || null,
        email: email || null,
        logo,
        currency,
        currencySymbol,
        taxRate,
        receiptFooter: receiptFooter || null,
      })
      // Also save discount settings (admin-only via API)
      // NOTE: this endpoint only implements GET + PUT — using POST here used to
      // fail with 405 Method Not Allowed, so the discount was never persisted.
      await api.put('/api/settings/discount', {
        enabled: discountEnabled,
        rate: discountRate,
      })
      toast.success('Company settings saved (including discount)')
    } catch {
      // handled
    } finally {
      setSaving(false)
    }
  }

  if (loading || !company) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-12 rounded" />
        <Skeleton className="h-96 rounded" />
      </div>
    )
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Company Information</CardTitle>
        <CardDescription className="text-xs">
          This appears on receipts, reports, and the dashboard.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid lg:grid-cols-[200px_1fr] gap-4">
          <div>
            <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Logo</Label>
            <div className="aspect-square rounded-lg border border-dashed border-border bg-muted/30 overflow-hidden flex items-center justify-center relative">
              {logo ? (
                <img src={logo} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                <ImagePlus className="h-8 w-8 text-muted-foreground/40" />
              )}
              <label className="absolute bottom-0 inset-x-0 bg-background/80 px-2 py-1 text-xs text-center cursor-pointer hover:bg-background/60">
                <input type="file" accept="image/*" className="hidden" onChange={onLogo} />
                {logo ? 'Change' : 'Upload'}
              </label>
              {logo && (
                <button
                  type="button"
                  onClick={() => setLogo(null)}
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/80 flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label className="text-xs">Company name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs flex items-center gap-1"><Phone className="h-3 w-3" /> Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs flex items-center gap-1"><Mail className="h-3 w-3" /> Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs flex items-center gap-1"><MapPin className="h-3 w-3" /> Address</Label>
              <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Currency code</Label>
              <Input value={currency} onChange={(e) => setCurrency(e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label className="text-xs">Currency symbol</Label>
              <Input value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label className="text-xs flex items-center gap-1"><Percent className="h-3 w-3" /> Tax rate (0–1)</Label>
              <Input type="number" step="0.001" min={0} max={1} value={taxRate} onChange={(e) => setTaxRate(Math.max(0, Math.min(1, parseFloat(e.target.value) || 0)))} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Receipt footer</Label>
              <Textarea rows={2} value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} placeholder="Thank you for shopping with us!" />
            </div>

            {/* Discount settings — admin controlled */}
            <div className="sm:col-span-2 border-t border-border/40 pt-3 mt-1 rounded-lg bg-muted/20 p-3">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <Label className="text-xs flex items-center gap-1 font-semibold">
                    <Percent className="h-3 w-3" /> Discount Settings
                  </Label>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    When enabled, a discount is automatically applied to all POS sales. Only admins can change this.
                  </p>
                </div>
                <Switch checked={discountEnabled} onCheckedChange={setDiscountEnabled} />
              </div>
              {discountEnabled && (
                <div className="flex items-center gap-3 mt-2 pl-1">
                  <Label className="text-xs shrink-0">Discount rate</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={discountRate}
                    onChange={(e) => setDiscountRate(Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)))}
                    className="w-24"
                  />
                  <span className="text-xs text-muted-foreground">% off subtotal (e.g., 5 = 5% off)</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-border/40">
          <Button onClick={save} disabled={saving} className="glow-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save changes
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function RolesTab() {
  const roles = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER']
  const roleBadges: Record<string, string> = {
    SUPER_ADMIN: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    ADMIN: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
    MANAGER: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
    CASHIER: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  }

  // Group permissions by category for display
  const groups = [
    { id: 'ops', label: 'Operations', keys: ['POS_SCAN', 'POS_CHECKOUT', 'POS_RETURNS', 'POS_RECEIPT_PRINT'] },
    { id: 'inventory', label: 'Inventory', keys: ['INVENTORY_VIEW', 'INVENTORY_STOCK_IN', 'INVENTORY_STOCK_OUT', 'INVENTORY_ADJUST', 'INVENTORY_LEDGER_VIEW'] },
    { id: 'catalog', label: 'Catalogue', keys: ['PRODUCTS_VIEW', 'PRODUCTS_MANAGE', 'CATEGORIES_MANAGE'] },
    { id: 'customers', label: 'Customers', keys: ['CUSTOMERS_VIEW', 'CUSTOMERS_MANAGE', 'CUSTOMERS_LEDGER_VIEW', 'CUSTOMERS_PAYMENT'] },
    { id: 'suppliers', label: 'Suppliers & Purchases', keys: ['SUPPLIERS_VIEW', 'SUPPLIERS_MANAGE', 'SUPPLIERS_LEDGER_VIEW', 'PURCHASES_VIEW', 'PURCHASES_MANAGE', 'PURCHASES_APPROVE'] },
    { id: 'reports', label: 'Insights', keys: ['REPORTS_MODULE_ACCESS', 'REPORTS_REVENUE', 'REPORTS_DATE_RANGE', 'REPORTS_SALES', 'REPORTS_INVENTORY', 'REPORTS_TOP_PRODUCTS'] },
    { id: 'admin', label: 'Administration', keys: ['USERS_MANAGE', 'ROLES_MANAGE', 'COMPANY_SETTINGS'] },
  ] as const

  return (
    <div className="space-y-4">
      {/* Role cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {roles.map((r) => {
          const perms = ROLE_PERMISSIONS[r] || []
          return (
            <Card key={r}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="outline" className={`text-[10px] ${roleBadges[r]}`}>{r.replace(/_/g, ' ')}</Badge>
                </div>
                <div className="text-2xl font-bold">{perms.length}</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider">permissions</div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Permission matrix */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Permission Matrix</CardTitle>
          <CardDescription className="text-xs">Read-only view of which role can do what.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/40">
                <th className="text-left p-3 font-medium">Permission</th>
                {roles.map((r) => (
                  <th key={r} className="p-3 text-center">
                    <Badge variant="outline" className={`text-[10px] ${roleBadges[r]}`}>
                      {r.replace(/_/g, ' ')}
                    </Badge>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <React.Fragment key={g.id}>
                  <tr className="border-b border-border/40 bg-muted/20">
                    <td colSpan={roles.length + 1} className="px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                      {g.label}
                    </td>
                  </tr>
                  {g.keys.map((permKey) => {
                    const permValue = (PERMISSIONS as Record<string, string>)[permKey]
                    return (
                      <tr key={permKey} className="border-b border-border/30">
                        <td className="p-3 text-sm">{permValue}</td>
                        {roles.map((r) => {
                          const perms = ROLE_PERMISSIONS[r] || []
                          const has = perms.includes(permValue)
                          return (
                            <td key={r} className="p-3 text-center">
                              {has ? (
                                <Check className="h-4 w-4 text-emerald-500 mx-auto" />
                              ) : (
                                <X className="h-4 w-4 text-muted-foreground/40 mx-auto" />
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  )
}

function ThemeTab() {
  const { theme, setTheme } = useTheme()
  const [accent, setAccent] = React.useState('violet')

  function applyAccent(color: string, id: string) {
    setAccent(id)
    if (typeof document !== 'undefined') {
      const root = document.documentElement
      // Apply to both light + dark modes
      root.style.setProperty('--primary', color)
      root.style.setProperty('--ring', color)
      root.style.setProperty('--sidebar-primary', color)
      root.style.setProperty('--sidebar-ring', color)
    }
    toast.success(`Accent: ${id}`)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Theme</CardTitle>
          <CardDescription className="text-xs">Switch between light and dark modes.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setTheme('light')}
              className={`
                flex items-center gap-3 rounded-md border p-4 transition-all
                ${theme === 'light' ? 'border-primary bg-primary/10' : 'border-border/40 hover:bg-accent/40'}
              `}
            >
              <Sun className="h-5 w-5" />
              <div className="text-left">
                <div className="text-sm font-medium">Light</div>
                <div className="text-[10px] text-muted-foreground">Bright daytime mode</div>
              </div>
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={`
                flex items-center gap-3 rounded-md border p-4 transition-all
                ${theme === 'dark' ? 'border-primary bg-primary/10' : 'border-border/40 hover:bg-accent/40'}
              `}
            >
              <Moon className="h-5 w-5" />
              <div className="text-left">
                <div className="text-sm font-medium">Dark</div>
                <div className="text-[10px] text-muted-foreground">Easy on the eyes (recommended)</div>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Accent color</CardTitle>
          <CardDescription className="text-xs">Pick the highlight color used across the app.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {ACCENT_COLORS.map((c) => (
              <button
                key={c.id}
                onClick={() => applyAccent(c.value, c.id)}
                className={`
                  flex items-center gap-2 rounded-md border p-3 text-sm font-medium transition-all
                  ${accent === c.id ? 'border-primary bg-primary/10' : 'border-border/40 hover:bg-accent/40'}
                `}
              >
                <span
                  className="h-5 w-5 rounded-full"
                  style={{ backgroundColor: c.value }}
                />
                {c.label}
                {accent === c.id && <Check className="h-3.5 w-3.5 text-primary ml-auto" />}
              </button>
            ))}
          </div>
          <div className="mt-3 text-[10px] text-muted-foreground">
            Note: accent changes are applied live but reset on reload. Save company settings to persist.
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">About</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-1">
          <div>{APP_NAME} — POS & ERP System</div>
          <div>Dark-premium theme · Glassmorphic UI · Built for Nigerian retail</div>
        </CardContent>
      </Card>
    </div>
  )
}