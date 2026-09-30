// Grox Supermarket — Data Import view
// Allows admin to upload JSON files to import data into any table.
// Supports: products, categories, suppliers, customers, sales, returns, stocks, users, ledgers
'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Upload, Database, FileJson, CheckCircle2, XCircle, AlertTriangle,
  Loader2, RefreshCw, Trash2, ChevronDown, ChevronRight,
  Package, FolderTree, Truck, Users, Warehouse, ShoppingCart,
  Undo2, UserPlus, BookText, type LucideIcon,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { api } from '@/lib/fetcher'
import { formatNumber } from '@/lib/constants'

const ICON_MAP: Record<string, LucideIcon> = {
  Package, FolderTree, Truck, Users, Warehouse, ShoppingCart, Undo2, UserPlus, BookText, Database,
}

interface TableMeta {
  key: string
  label: string
  description: string
  icon: string
  color: string
  sampleFields: string[]
}

const TABLES: TableMeta[] = [
  {
    key: 'products', label: 'Products', description: 'Product catalogue with SKUs, prices, wholesale info',
    icon: 'Package', color: 'text-violet-500', sampleFields: ['name', 'sku', 'costPrice', 'sellingPrice', 'wholesalePrice', 'wholesalePack', 'category', 'barcode'],
  },
  {
    key: 'categories', label: 'Categories', description: 'Product categories',
    icon: 'FolderTree', color: 'text-emerald-500', sampleFields: ['name', 'description'],
  },
  {
    key: 'suppliers', label: 'Suppliers', description: 'Supplier directory with contact info',
    icon: 'Truck', color: 'text-orange-500', sampleFields: ['name', 'email', 'phone', 'address', 'openingBalance'],
  },
  {
    key: 'customers', label: 'Customers', description: 'Customer accounts with credit limits & loyalty',
    icon: 'Users', color: 'text-pink-500', sampleFields: ['name', 'phone', 'email', 'openingBalance', 'creditLimit', 'tier'],
  },
  {
    key: 'stocks', label: 'Stocks', description: 'Live stock levels (one row per product — merged automatically)',
    icon: 'Warehouse', color: 'text-blue-500', sampleFields: ['productName', 'sku', 'quantity', 'costPrice', 'sellingPrice', 'supplierId'],
  },
  {
    key: 'sales', label: 'Sales', description: 'Historical sales transactions',
    icon: 'ShoppingCart', color: 'text-cyan-500', sampleFields: ['invoiceNumber', 'items[]', 'paymentMode', 'total', 'cashier', 'createdAt'],
  },
  {
    key: 'returns', label: 'Returns', description: 'Sales returns / refunds',
    icon: 'Undo2', color: 'text-amber-500', sampleFields: ['invoiceNumber', 'saleId', 'items[]', 'totalRefund', 'refundMethod', 'processedBy'],
  },
  {
    key: 'users', label: 'Users', description: 'System users (passwords re-hashed, force reset on first login)',
    icon: 'UserPlus', color: 'text-purple-500', sampleFields: ['username', 'email', 'password', 'role', 'status'],
  },
  {
    key: 'ledgers', label: 'Ledger Entries', description: 'Audit trail: stock-ins, sales, returns, adjustments',
    icon: 'BookText', color: 'text-rose-500', sampleFields: ['productName', 'type', 'quantityAdded', 'quantitySold', 'balanceAfterStock', 'referenceNumber'],
  },
]

type ImportStatus = 'idle' | 'previewing' | 'uploading' | 'done' | 'error'

interface ImportState {
  status: ImportStatus
  fileName?: string
  recordCount?: number
  preview?: any[]
  result?: { imported: number; skipped: number; errors: string[] }
  error?: string
}

export function DataImportView() {
  const [counts, setCounts] = React.useState<Record<string, number> | null>(null)
  const [loadingCounts, setLoadingCounts] = React.useState(true)
  const [expandedTable, setExpandedTable] = React.useState<string | null>(null)
  const [importStates, setImportStates] = React.useState<Record<string, ImportState>>({})
  const fileInputRefs = React.useRef<Record<string, HTMLInputElement | null>>({})

  async function loadCounts() {
    setLoadingCounts(true)
    try {
      const data = await api.get('/api/import/products')
      setCounts(data)
    } catch {
      // Auth or permission issue — show zeros
      setCounts({})
    } finally {
      setLoadingCounts(false)
    }
  }

  React.useEffect(() => {
    loadCounts()
  }, [])

  function handleFileSelect(tableKey: string, file: File) {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string
        const parsed = JSON.parse(text)
        const records = Array.isArray(parsed) ? parsed : [parsed]
        setImportStates(prev => ({
          ...prev,
          [tableKey]: {
            status: 'previewing',
            fileName: file.name,
            recordCount: records.length,
            preview: records.slice(0, 5),
          }
        }))
        setExpandedTable(tableKey)
      } catch (err) {
        toast.error(`Invalid JSON in ${file.name}`)
      }
    }
    reader.readAsText(file)
  }

  async function confirmImport(tableKey: string) {
    const state = importStates[tableKey]
    if (!state?.fileName) return

    // Find the input element and get the file
    const input = fileInputRefs.current[tableKey]
    if (!input?.files?.[0]) return

    setImportStates(prev => ({
      ...prev,
      [tableKey]: { ...prev[tableKey], status: 'uploading' }
    }))

    const formData = new FormData()
    formData.append('file', input.files[0])

    try {
      const res = await fetch(`/api/import/${tableKey}`, {
        method: 'POST',
        body: formData,
        credentials: 'same-origin',
      })
      const body = await res.json()
      if (!res.ok) {
        throw new Error(body.error || 'Import failed')
      }
      const result = body.data
      setImportStates(prev => ({
        ...prev,
        [tableKey]: { ...prev[tableKey], status: 'done', result }
      }))
      if (result.imported > 0) {
        toast.success(`Imported ${result.imported} ${tableKey}`)
      }
      if (result.skipped > 0) {
        toast.warning(`Skipped ${result.skipped} records — see details`)
      }
      // Refresh counts
      loadCounts()
    } catch (e) {
      const msg = (e as Error).message
      setImportStates(prev => ({
        ...prev,
        [tableKey]: { ...prev[tableKey], status: 'error', error: msg }
      }))
      toast.error(msg)
    }
  }

  function resetImport(tableKey: string) {
    setImportStates(prev => {
      const next = { ...prev }
      delete next[tableKey]
      return next
    })
    if (fileInputRefs.current[tableKey]) {
      fileInputRefs.current[tableKey]!.value = ''
    }
  }

  function triggerFileInput(tableKey: string) {
    fileInputRefs.current[tableKey]?.click()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-4">
              <div className="rounded-lg bg-primary/15 p-3 text-primary">
                <Database className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Data Import</h2>
                <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
                  Upload JSON files to import data from your old system. Supports MongoDB Extended JSON format
                  (with <code className="text-xs bg-muted px-1.5 py-0.5 rounded">$oid</code>, <code className="text-xs bg-muted px-1.5 py-0.5 rounded">$date</code>, <code className="text-xs bg-muted px-1.5 py-0.5 rounded">__v</code>).
                  Files are processed atomically per record — invalid records are skipped, valid ones are imported.
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={loadCounts} disabled={loadingCounts}>
              <RefreshCw className={`h-4 w-4 ${loadingCounts ? 'animate-spin' : ''}`} />
              Refresh counts
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Quick stats */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        {TABLES.map(t => (
          <div key={t.key} className="glass rounded-lg p-2.5 text-center">
            <div className="text-xs text-muted-foreground">{t.label}</div>
            <div className="text-lg font-bold">
              {loadingCounts ? '…' : formatNumber(counts?.[t.key] ?? 0)}
            </div>
          </div>
        ))}
      </div>

      {/* Table cards */}
      <div className="space-y-3">
        {TABLES.map(table => {
          const state = importStates[table.key]
          const isExpanded = expandedTable === table.key
          const Icon = ICON_MAP[table.icon] || Database

          return (
            <Card key={table.key} className="overflow-hidden">
              <CardContent className="p-0">
                <div className="p-4">
                  <div className="flex items-start gap-3">
                    <div className={`rounded-lg bg-accent p-2 ${table.color}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold">{table.label}</h3>
                        <Badge variant="outline" className="text-xs">
                          {loadingCounts ? '…' : formatNumber(counts?.[table.key] ?? 0)} records
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{table.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={el => { if (fileInputRefs.current) fileInputRefs.current[table.key] = el }}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={e => {
                          const file = e.target.files?.[0]
                          if (file) handleFileSelect(table.key, file)
                        }}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => triggerFileInput(table.key)}
                        disabled={state?.status === 'uploading'}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Choose JSON
                      </Button>
                      {state && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedTable(isExpanded ? null : table.key)}
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Status indicators */}
                  {state?.status === 'previewing' && state.fileName && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-3 pt-3 border-t border-border/40"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 text-sm">
                          <FileJson className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium">{state.fileName}</span>
                          <Badge variant="secondary">{state.recordCount} records</Badge>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="ghost" size="sm" onClick={() => resetImport(table.key)}>
                            Cancel
                          </Button>
                          <Button size="sm" onClick={() => confirmImport(table.key)}>
                            <Upload className="h-3.5 w-3.5" />
                            Import {state.recordCount} records
                          </Button>
                        </div>
                      </div>
                      {state.preview && state.preview.length > 0 && (
                        <div className="mt-3">
                          <div className="text-xs text-muted-foreground mb-2">Preview (first record):</div>
                          <pre className="bg-muted/50 rounded-lg p-3 text-xs overflow-x-auto max-h-48">
                            {JSON.stringify(state.preview[0], null, 2)}
                          </pre>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {state?.status === 'uploading' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-3 pt-3 border-t border-border/40"
                    >
                      <div className="flex items-center gap-3 text-sm">
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        <span>Importing {state.recordCount} records… (this may take a while for large files)</span>
                      </div>
                    </motion.div>
                  )}

                  {state?.status === 'done' && state.result && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-3 pt-3 border-t border-border/40"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-4 flex-wrap">
                          <div className="flex items-center gap-2 text-sm">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="font-medium text-emerald-500">{state.result.imported} imported</span>
                          </div>
                          {state.result.skipped > 0 && (
                            <div className="flex items-center gap-2 text-sm">
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                              <span className="font-medium text-amber-500">{state.result.skipped} skipped</span>
                            </div>
                          )}
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => resetImport(table.key)}>
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </Button>
                      </div>
                      {state.result.errors.length > 0 && (
                        <div className="mt-3">
                          <div className="text-xs text-muted-foreground mb-2">
                            Errors (showing first 5 of {state.result.errors.length}):
                          </div>
                          <div className="space-y-1 max-h-40 overflow-y-auto">
                            {state.result.errors.slice(0, 5).map((err, i) => (
                              <div key={i} className="text-xs text-destructive bg-destructive/5 rounded px-2 py-1">
                                {err}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {state?.status === 'error' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-3 pt-3 border-t border-border/40"
                    >
                      <div className="flex items-center gap-2 text-sm text-destructive">
                        <XCircle className="h-4 w-4" />
                        <span>{state.error}</span>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Expandable help */}
                <AnimatePresence>
                  {isExpanded && !state && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="border-t border-border/40 bg-muted/20 p-4"
                    >
                      <div className="text-xs font-medium text-muted-foreground mb-2">
                        Expected JSON fields (any extra fields are ignored):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {table.sampleFields.map(f => (
                          <code key={f} className="text-xs bg-muted px-2 py-1 rounded">
                            {f}
                          </code>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Help footer */}
      <Card>
        <CardContent className="p-4 text-xs text-muted-foreground">
          <strong className="text-foreground">Supported JSON formats:</strong>
          <ul className="mt-2 space-y-1 list-disc pl-4">
            <li>MongoDB Atlas export (with <code>$oid</code> for ObjectId, <code>$date</code> for dates, <code>__v</code> version key)</li>
            <li>Plain JSON array: <code>[{`{ "name": "Product 1", "sku": "P001", ... }`}, ...]</code></li>
            <li>Single record: <code>{`{ "name": "Single Product", ... }`}</code> (auto-wrapped in an array)</li>
            <li>Max 50,000 records per upload. For larger imports, split the file.</li>
            <li>Idempotent: importing the same file twice won't duplicate records (uses upsert by unique key like SKU, email, phone, or name)</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
