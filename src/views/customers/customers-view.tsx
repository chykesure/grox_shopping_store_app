// Grox Supermarket — Customers view
// Tabs: All Customers | Customer Ledger
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Users, Search, UserPlus, Phone, Mail, Wallet, Loader2, AlertCircle,
  CreditCard, ArrowRight, History, Plus, TrendingUp, TrendingDown,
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
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter,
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
import { CUSTOMER_TIERS } from '@/lib/types'

interface Customer {
  id: string
  name: string
  phone: string
  email: string | null
  address: string | null
  currentBalance: number
  creditLimit: number
  loyaltyPoints: number
  tier: string
  isActive: boolean
  createdAt: string
  updatedAt: string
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
  SALE: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  PAYMENT: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  RETURN: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  ADJUSTMENT: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  CREDIT_NOTE: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
}

export function CustomersView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CUSTOMERS_VIEW, permissions)
  const [tab, setTab] = React.useState('all')
  // Lift selected customer so cross-tab navigation works
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string | null>(null)

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view customers.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Users className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Customers</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all"><Users className="h-3.5 w-3.5" /> All Customers</TabsTrigger>
          <TabsTrigger value="ledger"><History className="h-3.5 w-3.5" /> Customer Ledger</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <AllCustomersTab
            onOpenLedger={(id) => {
              setSelectedCustomerId(id)
              setTab('ledger')
            }}
          />
        </TabsContent>
        <TabsContent value="ledger">
          <LedgerTab initialCustomerId={selectedCustomerId} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ===== All Customers Tab =====
function AllCustomersTab({ onOpenLedger }: { onOpenLedger: (id: string) => void }) {
  const {user, permissions } = useAuth()
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CUSTOMERS_MANAGE, permissions)
  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [showAdd, setShowAdd] = React.useState(false)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<Customer[]>('/api/customers', { query: search ? { search } : undefined })
      .then(setCustomers)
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
            <Users className="h-4 w-4" /> Customers
            <Badge variant="secondary" className="text-[10px] font-mono">{customers.length}</Badge>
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
        ) : customers.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            <Users className="h-8 w-8 mx-auto mb-2 opacity-40" />
            No customers found.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Phone</TableHead>
                <TableHead className="hidden lg:table-cell">Tier</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right hidden md:table-cell">Limit</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((c, i) => {
                const tier = CUSTOMER_TIERS.find((t) => t.name === c.tier) || CUSTOMER_TIERS[0]
                return (
                  <motion.tr
                    key={c.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.015, 0.2) }}
                    className="cursor-pointer hover:bg-accent/40"
                    onClick={() => onOpenLedger(c.id)}
                  >
                    <TableCell>
                      <div className="text-sm font-medium">{c.name}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {c.email || '—'}
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm">{c.phone}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <Badge
                        variant="outline"
                        className="text-[10px]"
                        style={{ borderColor: tier.color, color: tier.color }}
                      >
                        {c.tier}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={c.currentBalance > 0 ? 'text-rose-500 font-medium' : 'text-emerald-500 font-medium'}>
                        {formatNGN(c.currentBalance)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right hidden md:table-cell text-sm">{formatNGN(c.creditLimit)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={(e) => { e.stopPropagation(); onOpenLedger(c.id) }}
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </motion.tr>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {/* Add customer dialog */}
      <AddCustomerDialog open={showAdd} onOpenChange={setShowAdd} onCreated={() => { setShowAdd(false); fetch() }} />
    </Card>
  )
}

function AddCustomerDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: () => void
}) {
  const [name, setName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [openingBalance, setOpeningBalance] = React.useState(0)
  const [creditLimit, setCreditLimit] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)

  async function submit() {
    if (!name.trim() || !phone.trim()) {
      toast.error('Name and phone are required')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/api/customers', {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        openingBalance,
        creditLimit,
      })
      toast.success('Customer created')
      setName(''); setPhone(''); setEmail(''); setAddress(''); setOpeningBalance(0); setCreditLimit(0)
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
          <DialogTitle>Add Customer</DialogTitle>
          <DialogDescription>Create a new customer record.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Credit limit</Label>
              <Input type="number" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(parseFloat(e.target.value) || 0)} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Opening balance</Label>
              <Input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(parseFloat(e.target.value) || 0)} />
            </div>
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

// ===== Customer Ledger Tab =====
function LedgerTab({ initialCustomerId }: { initialCustomerId: string | null }) {
  const {user, permissions } = useAuth()
  const canViewLedger = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CUSTOMERS_LEDGER_VIEW, permissions)
  const canPay = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CUSTOMERS_PAYMENT, permissions)

  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [selectedId, setSelectedId] = React.useState<string | null>(initialCustomerId)
  const [entries, setEntries] = React.useState<LedgerEntry[]>([])
  const [currentBalance, setCurrentBalance] = React.useState(0)
  const [loading, setLoading] = React.useState(false)
  const [showPay, setShowPay] = React.useState(false)

  React.useEffect(() => {
    api.get<Customer[]>('/api/customers').then(setCustomers).catch(() => {})
  }, [])

  React.useEffect(() => {
    setSelectedId(initialCustomerId)
  }, [initialCustomerId])

  React.useEffect(() => {
    if (!selectedId || !canViewLedger) return
    setLoading(true)
    api.get<{ currentBalance: number; entries: LedgerEntry[] }>(`/api/customers/${selectedId}/ledger`)
      .then((d) => {
        setEntries(d.entries)
        setCurrentBalance(d.currentBalance)
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [selectedId, canViewLedger])

  const customer = customers.find((c) => c.id === selectedId)

  if (!canViewLedger) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view customer ledgers.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 sm:items-end">
            <div>
              <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Customer</Label>
              <Select value={selectedId || 'none'} onValueChange={(v) => setSelectedId(v === 'none' ? null : v)}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Pick a customer" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Select —</SelectItem>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} — {c.phone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {canPay && selectedId && (
              <Button onClick={() => setShowPay(true)} disabled={!selectedId}>
                <CreditCard className="h-4 w-4" /> Record Payment
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Summary cards */}
      {customer && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryCard icon={<Wallet className="h-4 w-4" />} label="Current balance" value={formatNGN(currentBalance)} color={currentBalance > 0 ? 'text-rose-500' : 'text-emerald-500'} />
          <SummaryCard icon={<CreditCard className="h-4 w-4" />} label="Credit limit" value={formatNGN(customer.creditLimit)} color="text-muted-foreground" />
          <SummaryCard icon={<TrendingUp className="h-4 w-4" />} label="Loyalty points" value={String(customer.loyaltyPoints)} color="text-violet-500" />
          <SummaryCard icon={<TrendingDown className="h-4 w-4" />} label="Tier" value={customer.tier} color="text-amber-500" />
        </div>
      )}

      {/* Ledger table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Ledger Entries</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!selectedId ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              Pick a customer to view their ledger.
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

      {/* Payment dialog */}
      {selectedId && (
        <PaymentDialog
          open={showPay}
          onOpenChange={setShowPay}
          customerId={selectedId}
          currentBalance={currentBalance}
          onPaid={() => {
            // Refresh ledger
            api.get<{ currentBalance: number; entries: LedgerEntry[] }>(`/api/customers/${selectedId}/ledger`)
              .then((d) => { setEntries(d.entries); setCurrentBalance(d.currentBalance) })
              .catch(() => {})
          }}
        />
      )}
    </div>
  )
}

function PaymentDialog({ open, onOpenChange, customerId, currentBalance, onPaid }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  customerId: string
  currentBalance: number
  onPaid: () => void
}) {
  const [amount, setAmount] = React.useState(0)
  const [method, setMethod] = React.useState('CASH')
  const [reference, setReference] = React.useState('')
  const [note, setNote] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setAmount(currentBalance > 0 ? Math.round(currentBalance * 100) / 100 : 0)
      setReference('')
      setNote('')
    }
  }, [open, currentBalance])

  async function submit() {
    if (amount <= 0) {
      toast.error('Amount must be greater than 0')
      return
    }
    setSubmitting(true)
    try {
      await api.post(`/api/customers/${customerId}/payment`, {
        amount,
        method,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
      })
      toast.success(`Payment received: ${formatNGN(amount)}`)
      onPaid()
      onOpenChange(false)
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
          <DialogTitle>Record Payment</DialogTitle>
          <DialogDescription>
            Outstanding balance: <span className="font-semibold text-rose-500">{formatNGN(currentBalance)}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Amount</Label>
            <Input type="number" step="0.01" min={0} value={amount} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <Label className="text-xs">Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CASH">Cash</SelectItem>
                <SelectItem value="MOBILE_MONEY">Mobile Money</SelectItem>
                <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                <SelectItem value="POS">POS</SelectItem>
                <SelectItem value="STORE_CREDIT">Store Credit</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Reference (optional)</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Receipt or transfer ref" />
          </div>
          <div>
            <Label className="text-xs">Note (optional)</Label>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SummaryCard({ icon, label, value, color }: {
  icon: React.ReactNode
  label: string
  value: string
  color: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className={`flex items-center gap-2 ${color} mb-1`}>
          {icon}
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
        </div>
        <div className="text-lg font-bold truncate">{value}</div>
      </CardContent>
    </Card>
  )
}
