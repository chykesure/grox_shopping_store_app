// Customer Ledger View — admin dashboard view showing customer transaction history
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  Users, Search, ArrowLeft, TrendingUp, TrendingDown, Wallet,
  Receipt, Phone, Mail, MapPin,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import {
  formatNGN, formatNGNCompact, formatDateTime,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import { useAuth } from '@/components/auth-provider'

interface Customer {
  id: string
  name: string
  phone: string
  email: string | null
  address: string | null
  openingBalance: number
  currentBalance: number
  creditLimit: number
  loyaltyPoints: number
  tier: string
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
  recordedByName: string | null
  createdAt: string
}

export function CustomerLedgerView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CUSTOMERS_VIEW, permissions)

  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(null)
  const [ledger, setLedger] = React.useState<LedgerEntry[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')

  // Fetch all customers
  React.useEffect(() => {
    if (!canView) return
    api
      .get<Customer[]>('/api/customers')
      .then(setCustomers)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [canView])

  // Fetch ledger entries when a customer is selected
  React.useEffect(() => {
    if (!selectedCustomer) return
    api
      .get<LedgerEntry[]>(`/api/customers/${selectedCustomer.id}/ledger`)
      .then(setLedger)
      .catch(() => setLedger([]))
  }, [selectedCustomer])

  const filtered = customers.filter(
    (c) =>
      !search ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search)
  )

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <Users className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view customers.
        </p>
      </div>
    )
  }

  // ===== Customer detail view with ledger =====
  if (selectedCustomer) {
    const totalDebit = ledger.reduce((a, e) => a + e.debit, 0)
    const totalCredit = ledger.reduce((a, e) => a + e.credit, 0)

    return (
      <div className="space-y-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setSelectedCustomer(null)
            setLedger([])
          }}
        >
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to customers
        </Button>

        {/* Customer info card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <h2 className="text-xl font-bold">{selectedCustomer.name}</h2>
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {selectedCustomer.phone}
                  </span>
                  {selectedCustomer.email && (
                    <span className="flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> {selectedCustomer.email}
                    </span>
                  )}
                  {selectedCustomer.address && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {selectedCustomer.address}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant="outline">{selectedCustomer.tier}</Badge>
                  <Badge variant="outline">
                    {selectedCustomer.loyaltyPoints} points
                  </Badge>
                  <Badge variant={selectedCustomer.isActive ? 'default' : 'secondary'}>
                    {selectedCustomer.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-primary">
                  {formatNGN(selectedCustomer.currentBalance)}
                </div>
                <div className="text-xs text-muted-foreground">Outstanding Balance</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary cards */}
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <TrendingUp className="h-4 w-4 text-rose-500" />
                <span className="text-xs text-muted-foreground">Total Debit</span>
              </div>
              <div className="text-lg font-bold text-rose-500">
                {formatNGNCompact(totalDebit)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <TrendingDown className="h-4 w-4 text-emerald-500" />
                <span className="text-xs text-muted-foreground">Total Credit</span>
              </div>
              <div className="text-lg font-bold text-emerald-500">
                {formatNGNCompact(totalCredit)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Wallet className="h-4 w-4 text-blue-500" />
                <span className="text-xs text-muted-foreground">Opening Balance</span>
              </div>
              <div className="text-lg font-bold">
                {formatNGNCompact(selectedCustomer.openingBalance)}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Ledger table */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4" /> Transaction History ({ledger.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead>Recorded By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-center py-8 text-sm text-muted-foreground"
                    >
                      No transactions yet
                    </TableCell>
                  </TableRow>
                ) : (
                  ledger.map((entry, i) => (
                    <motion.tr
                      key={entry.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i * 0.02, 0.2) }}
                    >
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(entry.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">
                          {entry.type.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.description || '—'}
                      </TableCell>
                      <TableCell className="text-right text-sm text-rose-500">
                        {entry.debit > 0 ? formatNGN(entry.debit) : '—'}
                      </TableCell>
                      <TableCell className="text-right text-sm text-emerald-500">
                        {entry.credit > 0 ? formatNGN(entry.credit) : '—'}
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium">
                        {formatNGN(entry.balanceAfter)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {entry.recordedByName || '—'}
                      </TableCell>
                    </motion.tr>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ===== Customer list view =====
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Users className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Customer Ledger</h2>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or phone..."
          className="pl-8 h-9 text-sm"
        />
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            <Users className="h-10 w-10 mx-auto mb-2 opacity-40" />
            No customers found. Add customers from the POS or Customers page.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="text-right">Credit Limit</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer hover:bg-accent/40"
                    onClick={() => setSelectedCustomer(c)}
                  >
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.phone}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        {c.tier}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold text-primary">
                      {formatNGN(c.currentBalance)}
                    </TableCell>
                    <TableCell className="text-right text-sm text-muted-foreground">
                      {c.creditLimit > 0 ? formatNGN(c.creditLimit) : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={c.isActive ? 'default' : 'secondary'}
                        className="text-[10px]"
                      >
                        {c.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}