'use client'
import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Shield, ShieldCheck, Lock, Plus, RefreshCw, Loader2, Users, Edit, Trash2, Key, UserCheck } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import { PERMISSIONS, hasPermission } from '@/lib/constants'

interface RoleData { id: string; name: string; permissions: string[]; isSystem: boolean; isCustom: boolean; userCount: number }

const PERMISSION_GROUPS: { label: string; perms: { key: string; label: string }[] }[] = [
  { label: 'POS & Sales', perms: [{key:'pos:scan',label:'Scan Items'},{key:'pos:checkout',label:'Checkout'},{key:'pos:returns',label:'Process Returns'},{key:'pos:receipt_print',label:'Print Receipts'},{key:'reports:sales',label:'View Sales History'}] },
  { label: 'Dashboard & Money Totals', perms: [{key:'dashboard:view',label:'Dashboard Access'},{key:'reports:sales_totals',label:'Sales History Totals (Total Sales/Cost/Profit)'}] },
  { label: 'Inventory', perms: [{key:'inventory:view',label:'View Inventory'},{key:'inventory:stock_in',label:'Stock In'},{key:'inventory:stock_out',label:'Stock Out'},{key:'inventory:adjust',label:'Adjust Stock'},{key:'inventory:ledger_view',label:'View Product Ledger'},{key:'inventory:stock_movements',label:'Stock Movements'},{key:'inventory:current_stock',label:'Current Stock'},{key:'inventory:transactions',label:'Inventory Transactions'}] },
  { label: 'Catalogue', perms: [{key:'products:view',label:'View Products'},{key:'products:manage',label:'Manage Products'},{key:'categories:manage',label:'Manage Categories'}] },
  { label: 'Customers & Suppliers', perms: [{key:'customers:view',label:'View Customers'},{key:'customers:manage',label:'Manage Customers'},{key:'customers:payment',label:'Record Payments'},{key:'customers:ledger_view',label:'View Customer Ledger'},{key:'suppliers:view',label:'View Suppliers'},{key:'suppliers:manage',label:'Manage Suppliers'},{key:'suppliers:ledger_view',label:'View Supplier Ledger'}] },
  { label: 'Purchases', perms: [{key:'purchases:view',label:'View Purchases'},{key:'purchases:manage',label:'Manage Purchases'},{key:'purchases:approve',label:'Approve Purchases'}] },
  { label: 'Insights — Modules', perms: [{key:'reports:module',label:'Reports Module Access (Insights → Reports)'},{key:'reports:revenue',label:'Revenue Module Access (Insights → Revenue)'},{key:'reports:date_range',label:'Reports: Select Custom Date Range (default: Super Admin only — others see Today)'},{key:'reports:sales',label:'Reports: Sales Report tab (same key as Sales History)'},{key:'reports:inventory',label:'Reports: Inventory Valuation tab'},{key:'reports:top_products',label:'Reports: Top Products tab'}] },
  { label: 'ERP Modules', perms: [{key:'erp:accounts',label:'Accounts'},{key:'erp:hr',label:'Human Resources'},{key:'erp:assets',label:'Assets'},{key:'erp:settings',label:'ERP Settings'},{key:'erp:data',label:'Data Management'}] },
  { label: 'Audit', perms: [{key:'audit:view',label:'View Audit Trail'},{key:'audit:signoff',label:'Sign Off Periods'}] },
  { label: 'Administration', perms: [{key:'users:manage',label:'Manage Users'},{key:'roles:manage',label:'Manage Roles'},{key:'company:settings',label:'Company Settings'}] },
]

const ROLE_BADGES: Record<string, string> = {
  SUPER_ADMIN: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  ADMIN: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
  MANAGER: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  CASHIER: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
}

export function RbacView() {
  const {user, permissions } = useAuth()
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.USERS_MANAGE, permissions)
  const [roles, setRoles] = React.useState<RoleData[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showAdd, setShowAdd] = React.useState(false)
  const [editing, setEditing] = React.useState<RoleData | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<RoleData | null>(null)

  const load = React.useCallback(() => {
    setLoading(true)
    api.get<RoleData[]>('/api/roles').then(setRoles).catch(() => {}).finally(() => setLoading(false))
  }, [])
  React.useEffect(load, [load])

  if (!canManage) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <Shield className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">Only admins can manage roles.</p>
      </div>
    )
  }

  const totalPerms = PERMISSION_GROUPS.reduce((a, g) => a + g.perms.length, 0)

  return (
    <div className="space-y-4">
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-700 via-purple-800 to-indigo-900" />
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 0%, transparent 45%), radial-gradient(circle at 80% 70%, white 0%, transparent 35%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
                <Shield className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-2xl font-bold tracking-tight drop-shadow">Role-Based Access Control</h2>
                <div className="text-xs text-white/80 mt-0.5 flex items-center gap-2">
                  <Key className="h-3 w-3" /> Define roles, assign permissions, control access
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="icon" className="bg-white/15 hover:bg-white/25 border-white/30" onClick={load} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowAdd(true)} className="bg-white text-violet-700 hover:bg-white/90 font-semibold">
                <Plus className="h-3.5 w-3.5" /> Create Role
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top"><CardContent className="p-4"><div className="flex items-center gap-2 mb-1"><Shield className="h-4 w-4 text-violet-400" /><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Roles</div></div><div className="text-xl font-bold">{roles.length}</div></CardContent></Card>
        <Card className="card-accent-top"><CardContent className="p-4"><div className="flex items-center gap-2 mb-1"><Lock className="h-4 w-4 text-rose-400" /><div className="text-[10px] uppercase tracking-wider text-muted-foreground">System Roles</div></div><div className="text-xl font-bold">{roles.filter(r => r.isSystem).length}</div></CardContent></Card>
        <Card className="card-accent-top"><CardContent className="p-4"><div className="flex items-center gap-2 mb-1"><ShieldCheck className="h-4 w-4 text-emerald-400" /><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Custom Roles</div></div><div className="text-xl font-bold">{roles.filter(r => r.isCustom).length}</div></CardContent></Card>
        <Card className="card-accent-top"><CardContent className="p-4"><div className="flex items-center gap-2 mb-1"><UserCheck className="h-4 w-4 text-blue-400" /><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Users Assigned</div></div><div className="text-xl font-bold">{roles.reduce((a, r) => a + r.userCount, 0)}</div></CardContent></Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Shield className="h-4 w-4 text-primary" /> Roles & Permissions</CardTitle>
          <CardDescription className="text-xs">{roles.length} roles, {totalPerms} permission keys available</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16 rounded" />)}</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-[11px] uppercase tracking-wider">Role</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Type</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Perms</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Users</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((r, i) => (
                    <TableRow key={r.id} className={i % 2 === 1 ? 'bg-muted/15' : ''}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${ROLE_BADGES[r.name] || 'bg-muted/40 text-muted-foreground border border-border/40'}`}>
                            {r.isSystem ? <Lock className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
                          </div>
                          <div>
                            <div className="text-sm font-medium">{r.name.replace(/_/g, ' ')}</div>
                            <div className="text-[10px] text-muted-foreground">{r.isSystem ? 'Built-in' : 'Custom'}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {r.isSystem ? (
                          <Badge variant="outline" className="text-[10px] bg-rose-500/10 text-rose-400 border-rose-500/30"><Lock className="h-3 w-3 mr-1" /> System</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30"><Shield className="h-3 w-3 mr-1" /> Custom</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right"><Badge variant="outline" className="text-[10px]">{r.permissions.length}/{totalPerms}</Badge></TableCell>
                      <TableCell className="text-right">
                        {r.userCount > 0 ? (
                          <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-400 border-blue-500/30"><Users className="h-3 w-3 mr-1" /> {r.userCount}</Badge>
                        ) : <span className="text-muted-foreground/40 text-xs">-</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(r)} title="Edit">
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          {r.isCustom && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-rose-500" onClick={() => setDeleteTarget(r)} disabled={r.userCount > 0} title="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {(showAdd || editing) && (
        <RoleDialog role={editing} open={!!showAdd || !!editing} onOpenChange={(v) => { if (!v) { setShowAdd(false); setEditing(null) } }} onSaved={load} />
      )}

      {deleteTarget && (
        <AlertDialog open={!!deleteTarget} onOpenChange={(v) => { if (!v) setDeleteTarget(null) }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-rose-500">
                <Trash2 className="h-5 w-5" /> Delete role "{deleteTarget.name}"?
              </AlertDialogTitle>
              <AlertDialogDescription>This will permanently delete the custom role.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  try {
                    await api.delete(`/api/roles/${deleteTarget.id}`)
                    toast.success(`Role ${deleteTarget.name} deleted`)
                    setDeleteTarget(null); load()
                  } catch (e: unknown) {
                    const err = e as { message?: string }
                    toast.error(err?.message || 'Delete failed')
                  }
                }}
                className="bg-rose-500 hover:bg-rose-600"
              >
                Delete Role
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  )
}

function RoleDialog({ role, open, onOpenChange, onSaved }: {
  role: RoleData | null
  open: boolean
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}) {
  const [name, setName] = React.useState(role?.name || '')
  const [perms, setPerms] = React.useState<Set<string>>(new Set(role?.permissions || []))
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    setName(role?.name || '')
    setPerms(new Set(role?.permissions || []))
  }, [role])

  function togglePerm(key: string) {
    setPerms(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleGroup(groupPerms: { key: string }[]) {
    const allOn = groupPerms.every(p => perms.has(p.key))
    setPerms(prev => {
      const next = new Set(prev)
      if (allOn) groupPerms.forEach(p => next.delete(p.key))
      else groupPerms.forEach(p => next.add(p.key))
      return next
    })
  }

  async function submit() {
    if (!name.trim()) { toast.error('Role name required'); return }
    setSubmitting(true)
    try {
      await api.post('/api/roles', { name: name.trim().toUpperCase().replace(/\s+/g, '_'), permissions: [...perms] })
      toast.success(role ? 'Role updated' : 'Role created')
      onSaved(); onOpenChange(false)
    } catch (e: unknown) {
      const err = e as { message?: string }
      toast.error(err?.message || 'Save failed')
    } finally { setSubmitting(false) }
  }

  const totalPerms = PERMISSION_GROUPS.reduce((a, g) => a + g.perms.length, 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" /> {role ? 'Edit Role' : 'Create New Role'}
          </DialogTitle>
          <DialogDescription>
            {role ? `Configure permissions for ${role.name}` : 'Define a new role and select its permissions'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-1 block">Role Name *</Label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. SENIOR_CASHIER" className="h-9 text-sm font-mono" disabled={!!role?.isSystem} autoFocus={!role} />
          </div>
          <div className="flex items-center justify-between rounded-lg bg-muted/30 border border-border/40 p-2.5">
            <div className="text-xs"><span className="font-bold text-primary">{perms.size}</span> / {totalPerms} permissions</div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPerms(new Set(PERMISSION_GROUPS.flatMap(g => g.perms).map(p => p.key)))}>Select All</Button>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPerms(new Set())}>Clear All</Button>
            </div>
          </div>
          <div className="space-y-2">
            {PERMISSION_GROUPS.map(group => {
              const groupPerms = group.perms
              const allOn = groupPerms.every(p => perms.has(p.key))
              const someOn = groupPerms.some(p => perms.has(p.key))
              return (
                <div key={group.label} className="rounded-lg border border-border/40 overflow-hidden">
                  <div className={`flex items-center justify-between px-3 py-2 cursor-pointer ${someOn ? 'bg-brand-soft' : 'bg-muted/30'}`} onClick={() => toggleGroup(groupPerms)}>
                    <div className="flex items-center gap-2">
                      <div className={`h-4 w-4 rounded border-2 flex items-center justify-center ${allOn ? 'bg-primary border-primary' : someOn ? 'border-primary bg-primary/30' : 'border-muted-foreground/40'}`}>
                        {allOn && <span className="text-primary-foreground text-xs">✓</span>}
                        {!allOn && someOn && <div className="h-1.5 w-2.5 bg-primary rounded-sm" />}
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-wider">{group.label}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground">{groupPerms.filter(p => perms.has(p.key)).length}/{groupPerms.length}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-2">
                    {groupPerms.map(p => {
                      const isOn = perms.has(p.key)
                      return (
                        <label key={p.key} className="flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer hover:bg-accent/40">
                          <Switch checked={isOn} onCheckedChange={() => togglePerm(p.key)} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{p.label}</div>
                            <div className="text-[9px] text-muted-foreground font-mono truncate">{p.key}</div>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting || !name.trim()}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><ShieldCheck className="h-4 w-4" /> {role ? 'Save Changes' : 'Create Role'}</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
