// Grox Supermarket — Suppliers view
// Tabs: All Suppliers | Supplier Ledger
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Truck, Search, UserPlus, Mail, Phone, Wallet, Loader2, AlertCircle,
  CreditCard, ArrowRight, History, Plus,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface Supplier {
  id: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
  currentBalance: number
  isActive: boolean
  createdAt: string
}

interface LedgerEntry {
  id: string
  type: string
  description: string | null
  reference: string | null
  debit: number
  credit: number
  balanceAfter: number
  runningBalance: number
  recordedByName: string | null
  createdAt: string
}

const TYPE_BADGES: Record<string, string> = {
  OPENING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  PURCHASE: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  PAYMENT: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  ADJUSTMENT: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
}

export function SuppliersView() {
  const { user } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SUPPLIERS_VIEW)
  const [tab, setTab] = React.useState('all')
  const [selectedSupplierId, setSelectedSupplierId] = React.useState<string | null>(null)

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view suppliers.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Truck className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Suppliers</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all"><Truck className="h-3.5 w-3.5" /> All Suppliers</TabsTrigger>
          <TabsTrigger value="ledger"><History className="h-3.5 w-3.5" /> Supplier Ledger</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <AllSuppliersTab
            onOpenLedger={(id) => {
              setSelectedSupplierId(id)
              setTab('ledger')
            }}
          />
        </TabsContent>
        <TabsContent value="ledger">
          <LedgerTab initialSupplierId={selectedSupplierId} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ===== All Suppliers Tab =====
function AllSuppliersTab({ onOpenLedger }: { onOpenLedger: (id: string) => void }) {
  const { user } = useAuth()
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SUPPLIERS_MANAGE)
  const [suppliers, setSuppliers] = React.useState<Supplier[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [showAdd, setShowAdd] = React.useState(false)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<Supplier[]>('/api/suppliers', { query: search ? { search } : undefined })
      .then(setSuppliers)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [search])

  React.useEffect(() => {
    const t = setTimeout(fetch, 250)
    return () => clearTimeout(t)
  }, [fetch])

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Truck className="h-4 w-4" /> Suppliers
            <Badge variant="secondary" className="text-[10px] font-mono">{suppliers.length}</Badge>
          </CardTitle>
          <div className="flex gap-2 items-end">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / phone / email"
                className="pl-8 h-9 text-sm w-56"
              />
            </div>
            {canManage && (
              <Button size="sm" onClick={() => setShowAdd(true)}>
                <UserPlus className="h-3.5 w-3.5" /> Add
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
          </div>
        ) : suppliers.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            <Truck className="h-8 w-8 mx-auto mb-2 opacity-40" />
            No suppliers found.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Phone</TableHead>
                <TableHead className="hidden lg:table-cell">Email</TableHead>
                <TableHead className="text-right">We Owe</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.map((s, i) => (
                <motion.tr
                  key={s.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.2) }}
                  className="cursor-pointer hover:bg-accent/40"
                  onClick={() => onOpenLedger(s.id)}
                >
                  <TableCell>
                    <div className="text-sm font-medium">{s.name}</div>
                    {!s.isActive && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-sm">{s.phone || '—'}</TableCell>
                  <TableCell className="hidden lg:table-cell text-sm">{s.email || '—'}</TableCell>
                  <TableCell className="text-right">
                    <span className={s.currentBalance > 0 ? 'text-rose-500 font-medium' : 'text-emerald-500 font-medium'}>
                      {formatNGN(s.currentBalance)}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); onOpenLedger(s.id) }}>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </motion.tr>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <AddSupplierDialog open={showAdd} onOpenChange={setShowAdd} onCreated={() => { setShowAdd(false); fetch() }} />
    </Card>
  )
}

function AddSupplierDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: () => void
}) {
  const [name, setName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [openingBalance, setOpeningBalance] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)

  async function submit() {
    if (!name.trim()) {
      toast.error('Supplier name is required')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/api/suppliers', {
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        openingBalance,
      })
      toast.success('Supplier created')
      setName(''); setPhone(''); setEmail(''); setAddress(''); setOpeningBalance(0)
      onCreated()
    } catch {
      // toast handled
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Supplier</DialogTitle>
          <DialogDescription>Create a new supplier record.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Address</Label>
            <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Opening balance (₦ we owe)</Label>
            <Input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(parseFloat(e.target.value) || 0)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ===== Supplier Ledger Tab =====
function LedgerTab({ initialSupplierId }: { initialSupplierId: string | null }) {
  const { user } = useAuth()
  const canViewLedger = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SUPPLIERS_LEDGER_VIEW)

  const [suppliers, setSuppliers] = React.useState<Supplier[]>([])
  const [selectedId, setSelectedId] = React.useState<string | null>(initialSupplierId)
  const [entries, setEntries] = React.useState<LedgerEntry[]>([])
  const [currentBalance, setCurrentBalance] = React.useState(0)
  const [loading, setLoading] = React.useState(false)
  const [showPay, setShowPay] = React.useState(false)

  React.useEffect(() => {
    api.get<Supplier[]>('/api/suppliers').then(setSuppliers).catch(() => {})
  }, [])

  React.useEffect(() => { setSelectedId(initialSupplierId) }, [initialSupplierId])

  React.useEffect(() => {
    if (!selectedId || !canViewLedger) return
    setLoading(true)
    api.get<{ currentBalance: number; entries: LedgerEntry[] }>(`/api/suppliers/${selectedId}/ledger`)
      .then((d) => {
        setEntries(d.entries)
        setCurrentBalance(d.currentBalance)
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [selectedId, canViewLedger])

  if (!canViewLedger) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view supplier ledgers.
        </p>
      </div>
    )
  }

  const supplier = suppliers.find((s) => s.id === selectedId)

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 sm:items-end">
            <div>
              <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Supplier</Label>
              <Select value={selectedId || 'none'} onValueChange={(v) => setSelectedId(v === 'none' ? null : v)}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Pick a supplier" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Select —</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedId && (
              <Button onClick={() => setShowPay(true)}>
                <CreditCard className="h-4 w-4" /> Record Payment
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {supplier && (
        <Card>
          <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" /> Phone</div>
              <div className="text-sm font-medium">{supplier.phone || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" /> Email</div>
              <div className="text-sm font-medium truncate">{supplier.email || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Wallet className="h-3 w-3" /> We Owe</div>
              <div className={`text-sm font-bold ${currentBalance > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                {formatNGN(currentBalance)}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Ledger Entries</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!selectedId ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              Pick a supplier to view their ledger.
            </div>
          ) : loading ? (
            <div className="space-y-1 p-4">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : entries.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No ledger entries yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.slice().reverse().map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="text-xs">{formatDateTime(e.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[e.type] || ''}`}>
                        {e.type.replace(/_/g, ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">{e.description || e.reference || '-'}</TableCell>
                    <TableCell className="text-right text-rose-500 text-sm">
                      {e.debit > 0 ? formatNGN(e.debit) : ''}
                    </TableCell>
                    <TableCell className="text-right text-emerald-500 text-sm">
                      {e.credit > 0 ? formatNGN(e.credit) : ''}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-sm">{formatNGN(e.balanceAfter)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Payment dialog (no backend endpoint — show "coming soon") */}
      <Dialog open={showPay} onOpenChange={setShowPay}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Supplier payment</DialogTitle>
            <DialogDescription>
              Outstanding payable: <span className="font-semibold text-rose-500">{formatNGN(currentBalance)}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md bg-muted/40 p-4 text-sm text-muted-foreground text-center">
            Direct supplier payment recording is coming soon. Use the <strong>Purchases</strong> view to capture new payables and the inventory stock-in flow to settle them.
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPay(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
