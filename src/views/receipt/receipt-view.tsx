// Grox Supermarket — Receipt view
// Thermal-printer styled 72mm receipt + print button
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Printer, ArrowLeft, Store, Loader2, Receipt as ReceiptIcon,
  Phone, MapPin, Mail, AlertCircle,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/fetcher'
import { useAppStore } from '@/lib/store'
import {
  formatNGN, formatDateTime, DEFAULT_STORE, PERMISSIONS, hasPermission,
} from '@/lib/constants'
import { useAuth } from '@/components/auth-provider'

interface SaleDetail {
  id: string
  invoiceNumber: string
  items: Array<{
    productName: string
    sku: string
    quantity: number
    price: number
    subtotal: number
    type: 'RETAIL' | 'WHOLESALE'
    packCount?: number
  }>
  subtotal: number
  discount: number
  total: number
  paymentMode: string
  customerName: string | null
  cashierName: string | null
  status: string
  note: string | null
  createdAt: string
}

interface CompanyInfo {
  name: string
  address: string | null
  phone: string | null
  email: string | null
  receiptFooter: string | null
}

export function ReceiptView() {
  const {user, permissions } = useAuth()
  const { setActiveView } = useAppStore()
  const canPrint = hasPermission(user?.role || 'CASHIER', PERMISSIONS.POS_RECEIPT_PRINT, permissions)

  const [invoiceNumber, setInvoiceNumber] = React.useState('')
  const [sale, setSale] = React.useState<SaleDetail | null>(null)
  const [company, setCompany] = React.useState<CompanyInfo | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [searched, setSearched] = React.useState(false)

  // Try to read last invoice from sessionStorage
  React.useEffect(() => {
    const last = typeof window !== 'undefined' ? sessionStorage.getItem('grox:lastInvoice') : null
    if (last) {
      setInvoiceNumber(last)
      loadSale(last)
    } else {
      // Pre-load company defaults
      setCompany({
        name: DEFAULT_STORE.name,
        address: DEFAULT_STORE.address,
        phone: DEFAULT_STORE.phone,
        email: DEFAULT_STORE.email,
        receiptFooter: DEFAULT_STORE.receiptFooter,
      })
    }
    // Also fetch company settings (silent)
    api.get<CompanyInfo>('/api/company', { silentError: true })
      .then((c) => setCompany(c))
      .catch(() => {})
  }, [])

  // Auto-print support: the POS one-press checkout (F4 / Checkout button) sets
  // this flag before switching here, so the printer dialog opens by itself.
  React.useEffect(() => {
    if (sale && typeof window !== 'undefined' && sessionStorage.getItem('grox:autoPrint') === '1') {
      sessionStorage.removeItem('grox:autoPrint')
      const t = setTimeout(() => window.print(), 350)
      return () => clearTimeout(t)
    }
  }, [sale])

  async function loadSale(inv: string) {
    const num = inv.trim().toUpperCase()
    if (!num) {
      toast.error('Enter an invoice number')
      return
    }
    setLoading(true)
    setSearched(true)
    try {
      const data = await api.get<SaleDetail>(`/api/sales/${encodeURIComponent(num)}`)
      setSale(data)
      // persist for the print button
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('grox:lastInvoice', num)
      }
    } catch {
      setSale(null)
    } finally {
      setLoading(false)
    }
  }

  if (!canPrint) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to print receipts.
        </p>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Top action bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <Button variant="outline" size="sm" onClick={() => setActiveView('pos')}>
          <ArrowLeft className="h-3.5 w-3.5" /> Back to POS
        </Button>
        <form
          onSubmit={(e) => { e.preventDefault(); loadSale(invoiceNumber) }}
          className="flex items-center gap-2 flex-1 min-w-[260px]"
        >
          <Label htmlFor="inv" className="sr-only">Invoice number</Label>
          <Input
            id="inv"
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="INV-00001"
            className="font-mono uppercase"
          />
          <Button type="submit" size="sm" disabled={loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Load'}
          </Button>
        </form>
        {sale && (
          <Button size="sm" onClick={() => window.print()} className="glow-primary">
            <Printer className="h-3.5 w-3.5" /> Print receipt
          </Button>
        )}
      </div>

      {/* Receipt */}
      {loading ? (
        <div className="max-w-sm mx-auto">
          <Skeleton className="h-96 rounded-md" />
        </div>
      ) : sale ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-sm mx-auto"
        >
          <div className="receipt-print bg-card border-2 border-dashed border-border rounded-md p-5 font-mono text-[13px] text-foreground shadow-lg">
            {/* Header */}
            <div className="text-center space-y-1 pb-3 border-b-2 border-dashed border-foreground/70">
              <div className="flex items-center justify-center gap-1.5">
                <Store className="h-4 w-4" />
                <div className="font-bold text-base uppercase">{company?.name || DEFAULT_STORE.name}</div>
              </div>
              {company?.address && <div className="text-[12px]">{company.address}</div>}
              {company?.phone && (
                <div className="text-[12px] flex items-center justify-center gap-1">
                  <Phone className="h-2.5 w-2.5" /> {company.phone}
                </div>
              )}
              {company?.email && (
                <div className="text-[12px] flex items-center justify-center gap-1">
                  <Mail className="h-2.5 w-2.5" /> {company.email}
                </div>
              )}
            </div>

            {/* Meta */}
            <div className="py-3 space-y-1 text-[12px] border-b-2 border-dashed border-foreground/70">
              <div className="flex justify-between">
                <span className="font-semibold">Invoice</span>
                <span className="font-bold">{sale.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date</span>
                <span>{formatDateTime(sale.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier</span>
                <span>{sale.cashierName || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer</span>
                <span>{sale.customerName || 'Walk-in'}</span>
              </div>
              <div className="flex justify-between">
                <span>Payment</span>
                <span>{sale.paymentMode}</span>
              </div>
            </div>

            {/* Items */}
            <div className="py-2 space-y-2">
              {sale.items.map((it, i) => (
                <div key={i} className="space-y-0.5">
                  <div className="text-[13px] font-semibold">{it.productName}</div>
                  <div className="flex justify-between text-[12px]">
                    <span>
                      {it.type === 'WHOLESALE' && it.packCount
                        ? `${it.packCount} pack × ${formatNGN(it.price)}`
                        : `${it.quantity} × ${formatNGN(it.price)}`}
                    </span>
                    <span>{formatNGN(it.subtotal)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="border-t-2 border-dashed border-foreground/70 pt-2 space-y-1 text-[12px]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatNGN(sale.subtotal)}</span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>-{formatNGN(sale.discount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-[16px] pt-1">
                <span>TOTAL</span>
                <span>{formatNGN(sale.total)}</span>
              </div>
            </div>

            {/* Footer */}
            <div className="pt-3 mt-2 border-t-2 border-dashed border-foreground/70 text-center text-[12px] space-y-1">
              <div className="font-semibold">
                {company?.receiptFooter || DEFAULT_STORE.receiptFooter}
              </div>
              <div className="text-[11px]">
                Software: {DEFAULT_STORE.name}
              </div>
            </div>
          </div>

          {/* On-screen actions (hidden in print) */}
          <div className="mt-4 flex gap-2 print:hidden">
            <Button variant="outline" size="sm" onClick={() => window.print()} className="flex-1">
              <Printer className="h-3.5 w-3.5" /> Print
            </Button>
            <Button variant="outline" size="sm" onClick={() => setActiveView('pos')} className="flex-1">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to POS
            </Button>
          </div>
        </motion.div>
      ) : searched ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            <ReceiptIcon className="h-10 w-10 mx-auto mb-2 opacity-40" />
            No sale found with that invoice number.
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}