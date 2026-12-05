// Grox Supermarket — Products view (modern, paginated, categories fix)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Package, Search, Plus, Edit, Trash2, Loader2, AlertCircle,
  ImagePlus, Save, X, Barcode, Tag, ChevronLeft, ChevronRight,
  Download, Wallet,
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
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNumber, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface Product {
  id: string
  name: string
  sku: string
  barcode: string | null
  categoryId: string | null
  costPrice: number
  markup: number
  sellingPrice: number
  wholesalePrice: number
  wholesalePackSize: number
  image: string | null
  minQty: number
  maxQty: number
  expiryDate: string | null
  description: string | null
  isActive: boolean
  currentStock: number
}

interface Category {
  id: string
  name: string
}

const PAGE_SIZE = 20

export function ProductsView() {
  const { user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_VIEW, permissions)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_MANAGE, permissions)
  const [tab, setTab] = React.useState('all')
  const [editId, setEditId] = React.useState<string | null>(null)

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to view products.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Package className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Products</h2>
      </div>

      <div className="flex gap-2">
        <Button variant={tab === 'all' ? 'default' : 'outline'} size="sm" onClick={() => setTab('all')}>
          <Package className="h-3.5 w-3.5" /> All Products
        </Button>
        {canManage && <Button variant={tab === 'add' ? 'default' : 'outline'} size="sm" onClick={() => setTab('add')}>
          <Plus className="h-3.5 w-3.5" /> Add Product
        </Button>}
        {canManage && tab === 'edit' && <Button variant="default" size="sm"><Edit className="h-3.5 w-3.5" /> Edit Product</Button>}
      </div>

      {tab === 'all' && (
        <AllProductsTab onEdit={(id) => { setEditId(id); setTab('edit') }} onAdd={() => setTab('add')} canManage={canManage} />
      )}
      {tab === 'add' && canManage && (
        <ProductForm onSaved={() => setTab('all')} onCancel={() => setTab('all')} />
      )}
      {tab === 'edit' && canManage && (
        <EditProductTab initialId={editId} onBack={() => setTab('all')} />
      )}
      {tab === 'add' && !canManage && <AccessRestricted />}
      {tab === 'edit' && !canManage && <AccessRestricted />}
    </div>
  )
}

function AccessRestricted() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
      <h3 className="text-lg font-semibold">Access restricted</h3>
      <p className="text-sm text-muted-foreground mt-1">You don't have permission for this section.</p>
    </div>
  )
}

// ===== All Products Tab =====
function AllProductsTab({ onEdit, onAdd, canManage }: {
  onEdit: (id: string) => void
  onAdd: () => void
  canManage: boolean
}) {
  const [products, setProducts] = React.useState<Product[]>([])
  const [categories, setCategories] = React.useState<Category[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [categoryId, setCategoryId] = React.useState<string>('all')

  // Pagination state
  const PAGE_SIZE = 50
  const [page, setPage] = React.useState(1)
  const [total, setTotal] = React.useState(0)
  const [totalPages, setTotalPages] = React.useState(1)

  const fetchProducts = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = {
      includeInactive: 'true',
      page: String(page),
      limit: String(PAGE_SIZE),
    }
    if (search) query.search = search
    if (categoryId !== 'all') query.categoryId = categoryId
    Promise.all([
      api.get<{ items: Product[]; total: number; totalPages: number }>('/api/products', { query }),
      api.get<Category[]>('/api/categories'),
    ])
      .then(([res, c]) => {
        // Defensive: handle any unexpected response shape
        console.log('[products] API response:', { res, c, cType: typeof c, isArray: Array.isArray(c) })
        setProducts(res?.items ?? [])
        setTotal(res?.total ?? 0)
        setTotalPages(res?.totalPages ?? 1)
        setCategories(Array.isArray(c) ? c : [])
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [search, categoryId, page])

  React.useEffect(() => {
    const t = setTimeout(fetchProducts, 250)
    return () => clearTimeout(t)
  }, [fetchProducts])

  // Reset to page 1 when search or category changes
  React.useEffect(() => {
    setPage(1)
  }, [search, categoryId])

  const filtered = products

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" /> Products
            <Badge variant="secondary" className="text-[10px] font-mono">{total} total</Badge>
          </CardTitle>
          <div className="flex gap-2 items-end flex-wrap">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / SKU / barcode"
                className="pl-8 h-9 text-sm w-56"
              />
            </div>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="h-9 w-44 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canManage && (
              <Button size="sm" onClick={onAdd}><Plus className="h-3.5 w-3.5" /> Add</Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
            No products found.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20 text-center">Image</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">SKU</TableHead>
                  <TableHead className="hidden md:table-cell">Category</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Selling</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p, i) => {
                  const cat = categories.find((c) => c.id === p.categoryId)
                  const colorIdx = (p.id.charCodeAt(0) + p.id.charCodeAt(p.id.length - 1)) % 6
                  const avatarColors = [
                    'bg-blue-500/15 text-blue-600 dark:text-blue-400',
                    'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                    'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                    'bg-rose-500/15 text-rose-600 dark:text-rose-400',
                    'bg-violet-500/15 text-violet-600 dark:text-violet-400',
                    'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
                  ]
                  const initial = (p.name || '?').trim().charAt(0).toUpperCase()
                  return (
                    <motion.tr
                      key={p.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i * 0.01, 0.15) }}
                    >
                      <TableCell>
                        <div className={`h-12 w-12 rounded-lg overflow-hidden flex items-center justify-center border border-border/60 group relative ${p.image ? 'bg-muted/30' : avatarColors[colorIdx]}`}>
                          {p.image ? (
                            <img
                              src={p.image}
                              alt={p.name}
                              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-110"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none'
                                const parent = (e.currentTarget as HTMLImageElement).parentElement
                                if (parent) {
                                  parent.classList.remove('bg-muted/30')
                                  parent.classList.add(...avatarColors[colorIdx].split(' '))
                                  const span = document.createElement('span')
                                  span.className = 'text-base font-bold'
                                  span.textContent = initial
                                  parent.appendChild(span)
                                }
                              }}
                            />
                          ) : (
                            <span className="text-base font-bold">{initial}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{p.name}</div>
                        <div className="text-[10px] text-muted-foreground">{p.barcode || '—'}</div>
                        {!p.isActive && <Badge variant="outline" className="text-[10px] mt-0.5">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs font-mono">{p.sku}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{cat?.name || '—'}</TableCell>
                      <TableCell className="text-right text-sm">{formatNGN(p.costPrice)}</TableCell>
                      <TableCell className="text-right font-semibold text-primary">{formatNGN(p.sellingPrice)}</TableCell>
                      <TableCell className="text-right">
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {p.currentStock}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {canManage && (
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(p.id)}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    </motion.tr>
                  )
                })}
              </TableBody>
            </Table>

            {/* Pagination footer */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t text-xs text-muted-foreground">
              <div>
                Showing <span className="font-medium text-foreground">{(page - 1) * PAGE_SIZE + 1}</span>
                {' – '}
                <span className="font-medium text-foreground">{Math.min(page * PAGE_SIZE, total)}</span>
                {' of '}
                <span className="font-medium text-foreground">{total}</span> products
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </Button>
                <span className="font-medium text-foreground px-2">
                  Page {page} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ===== Product Form =====
function ProductForm({ onSaved, onCancel, initial }: {
  onSaved: () => void
  onCancel: () => void
  initial?: Product
}) {
  const [name, setName] = React.useState(initial?.name || '')
  const [sku, setSku] = React.useState(initial?.sku || '')
  const [barcode, setBarcode] = React.useState(initial?.barcode || '')
  const [categoryId, setCategoryId] = React.useState(initial?.categoryId || 'none')
  const [costPrice, setCostPrice] = React.useState(initial?.costPrice || 0)
  const [markup, setMarkup] = React.useState(initial?.markup || 0)
  const [sellingPrice, setSellingPrice] = React.useState(initial?.sellingPrice || 0)
  const [wholesalePrice, setWholesalePrice] = React.useState(initial?.wholesalePrice || 0)
  const [wholesalePackSize, setWholesalePackSize] = React.useState(initial?.wholesalePackSize || 1)
  const [minQty, setMinQty] = React.useState(initial?.minQty || 0)
  const [maxQty, setMaxQty] = React.useState(initial?.maxQty || 0)
  const [expiryDate, setExpiryDate] = React.useState(initial?.expiryDate ? initial.expiryDate.slice(0, 10) : '')
  const [description, setDescription] = React.useState(initial?.description || '')
  const [image, setImage] = React.useState<string | null>(initial?.image || null)
  const [isActive, setIsActive] = React.useState(initial?.isActive ?? true)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    api.get<any>('/api/categories').then(res => setCategories(Array.isArray(res) ? res : (res.categories || []))).catch(() => { })
  }, [])

  React.useEffect(() => {
    if (costPrice > 0 && markup >= 0) {
      setSellingPrice(Math.round(costPrice * (1 + markup / 100) * 100) / 100)
    }
  }, [costPrice, markup])

  React.useEffect(() => {
    if (!initial && name) {
      const slug = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
      if (!slug || sku) return
      setSku(`${slug}-${Math.floor(1000 + Math.random() * 9000)}`)
    }
  }, [name, sku, initial])

  function onImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Please choose an image file'); return }
    if (file.size > 50 * 1024 * 1024) {
      toast.error('Image too large (max 50 MB)'); return
    }
    // Downscale before storing — raw phone photos (up to 50 MB) are stored as
    // base64 in the DB and make the shop page slow to load. A 512 px JPEG/PNG
    // is plenty for product cards and keeps the payload a few KB.
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = reader.result as string
      const img = document.createElement('img')
      img.onload = () => {
        try {
          const MAX = 512
          const scale = Math.min(1, MAX / Math.max(img.width, img.height))
          if (scale >= 1 && file.size <= 300 * 1024) { setImage(dataUrl); return }
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(img.width * scale))
          canvas.height = Math.max(1, Math.round(img.height * scale))
          const ctx = canvas.getContext('2d')
          if (!ctx) { setImage(dataUrl); return }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          setImage(file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82))
        } catch { setImage(dataUrl) }
      }
      img.onerror = () => setImage(dataUrl)
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  }

  async function submit() {
    if (!name.trim()) { toast.error('Product name is required'); return }
    setSubmitting(true)
    try {
      const body = {
        name: name.trim(), sku: sku.trim() || undefined, barcode: barcode.trim() || undefined,
        categoryId: categoryId !== 'none' ? categoryId : undefined,
        costPrice, markup, sellingPrice, wholesalePrice, wholesalePackSize,
        minQty, maxQty, expiryDate: expiryDate || undefined,
        description: description.trim() || undefined, image: image || undefined, isActive,
      }
      if (initial) { await api.put(`/api/products/${initial.id}`, body); toast.success('Product updated') }
      else { await api.post('/api/products', body); toast.success('Product created') }
      onSaved()
    } catch { } finally { setSubmitting(false) }
  }

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">{initial ? 'Edit Product' : 'Add Product'}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="grid lg:grid-cols-[180px_1fr] gap-5">
          <div>
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Product Image</Label>
            <div className="aspect-square rounded-lg border border-dashed border-border bg-muted/30 overflow-hidden flex items-center justify-center relative">
              {image ? <img src={image} alt="Preview" className="w-full h-full object-cover" /> : <ImagePlus className="h-8 w-8 text-muted-foreground/40" />}
              <label className="absolute bottom-0 inset-x-0 bg-background/80 px-2 py-1.5 text-xs text-center cursor-pointer hover:bg-background/60">
                <input type="file" accept="image/*" className="hidden" onChange={onImage} />
                {image ? 'Change' : 'Upload'}
              </label>
              {image && <button type="button" onClick={() => setImage(null)} className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/80 flex items-center justify-center text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1"><Package className="h-3 w-3" /> Basic Info</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2"><Label className="text-xs">Product Name *</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Coca Cola 50cl" className="h-9" /></div>
                <div><Label className="text-xs">SKU</Label><Input value={sku} onChange={e => setSku(e.target.value)} className="font-mono h-9" placeholder="auto" /></div>
                <div><Label className="text-xs"><Barcode className="h-3 w-3 inline mr-1" />Barcode</Label><Input value={barcode} onChange={e => setBarcode(e.target.value)} className="font-mono h-9" /></div>
                <div><Label className="text-xs"><Tag className="h-3 w-3 inline mr-1" />Category</Label>
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">— Uncategorized —</SelectItem>{categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label className="text-xs">Expiry Date</Label><Input type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} className="h-9" /></div>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1"><Wallet className="h-3 w-3" /> Pricing</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><Label className="text-xs">Cost Price (₦)</Label><Input type="number" step="0.01" value={costPrice} onChange={e => setCostPrice(parseFloat(e.target.value) || 0)} className="h-9" /></div>
                <div><Label className="text-xs">Markup (%)</Label><Input type="number" step="0.01" value={markup} onChange={e => setMarkup(parseFloat(e.target.value) || 0)} className="h-9" /></div>
                <div><Label className="text-xs">Selling Price (₦)</Label><Input type="number" step="0.01" value={sellingPrice} onChange={e => setSellingPrice(parseFloat(e.target.value) || 0)} className="h-9" /></div>
                <div className="rounded-md bg-accent px-3 py-1.5"><div className="text-[10px] text-muted-foreground">Profit / unit</div><div className="font-semibold text-emerald-500 text-sm">{formatNGN(sellingPrice - costPrice)}</div></div>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1"><Package className="h-3 w-3" /> Wholesale</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><Label className="text-xs">Wholesale Price (₦)</Label><Input type="number" step="0.01" value={wholesalePrice} onChange={e => setWholesalePrice(parseFloat(e.target.value) || 0)} className="h-9" /></div>
                <div><Label className="text-xs">Pack Size (pcs)</Label><Input type="number" min={1} value={wholesalePackSize} onChange={e => setWholesalePackSize(Math.max(1, parseInt(e.target.value, 10) || 1))} className="h-9" /></div>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1"><AlertCircle className="h-3 w-3" /> Stock Limits</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><Label className="text-xs">Min Quantity</Label><Input type="number" value={minQty} onChange={e => setMinQty(parseInt(e.target.value, 10) || 0)} className="h-9" /></div>
                <div><Label className="text-xs">Max Quantity</Label><Input type="number" value={maxQty} onChange={e => setMaxQty(parseInt(e.target.value, 10) || 0)} className="h-9" /></div>
              </div>
            </div>
            <div><Label className="text-xs">Description (optional)</Label><Textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Notes about this product" /></div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-border/40">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{initial ? 'Update' : 'Create'} Product</Button>
        </div>
      </CardContent>
    </Card>
  )
}

// ===== Edit Product Tab =====
function EditProductTab({ initialId, onBack }: { initialId: string | null; onBack: () => void }) {
  const [products, setProducts] = React.useState<Product[]>([])
  const [selectedId, setSelectedId] = React.useState<string>(initialId || '')
  const [product, setProduct] = React.useState<Product | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [showDelete, setShowDelete] = React.useState(false)

  React.useEffect(() => { api.get<Product[]>('/api/products', { query: { includeInactive: 'true' } }).then(setProducts).catch(() => { }) }, [])
  React.useEffect(() => { setSelectedId(initialId || '') }, [initialId])
  React.useEffect(() => {
    if (!selectedId) { setProduct(null); return }
    setLoading(true)
    api.get<Product>(`/api/products/${selectedId}`).then(setProduct).finally(() => setLoading(false)).catch(() => setLoading(false))
  }, [selectedId])

  async function handleDelete() {
    if (!product) return
    try { await api.delete(`/api/products/${product.id}`); toast.success('Product deactivated'); setShowDelete(false); setSelectedId(''); setProduct(null); api.get<Product[]>('/api/products', { query: { includeInactive: 'true' } }).then(setProducts).catch(() => { }) } catch { }
  }

  return (
    <div className="space-y-4">
      <Card><CardContent className="p-4">
        <div className="flex gap-3 items-end">
          <div className="flex-1">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Select product to edit</Label>
            <Select value={selectedId} onValueChange={setSelectedId}>
              <SelectTrigger className="h-9"><SelectValue placeholder="Select product" /></SelectTrigger>
              <SelectContent>{products.map(p => <SelectItem key={p.id} value={p.id}>{p.name} · {p.sku}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {product && <Button variant="outline" onClick={() => setShowDelete(true)} className="text-destructive shrink-0"><Trash2 className="h-4 w-4" /> Deactivate</Button>}
        </div>
      </CardContent></Card>
      {!selectedId ? (
        <div className="text-center py-12 text-sm text-muted-foreground">Pick a product above to edit its details.</div>
      ) : loading ? (
        <div className="space-y-2"><Skeleton className="h-12 rounded" /><Skeleton className="h-96 rounded" /></div>
      ) : product ? (
        <ProductForm initial={product} onSaved={onBack} onCancel={onBack} />
      ) : null}
      <AlertDialog open={showDelete} onOpenChange={setShowDelete}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Deactivate product?</AlertDialogTitle><AlertDialogDescription>This will mark <strong>{product?.name}</strong> as inactive. Stock and ledger history are preserved.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={handleDelete}>Deactivate</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}