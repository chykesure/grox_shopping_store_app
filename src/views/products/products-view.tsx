// Grox Supermarket — Products view
// Tabs: All Products | Add Product | Edit Product
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Package, Search, Plus, Edit, Trash2, Loader2, AlertCircle,
  ImagePlus, Save, X, Barcode, Tag,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNumber, PERMISSIONS, hasPermission, formatDateTime,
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

export function ProductsView() {
  const { user } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_VIEW)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_MANAGE)
  const [tab, setTab] = React.useState('all')
  const [editId, setEditId] = React.useState<string | null>(null)

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view products.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Package className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Products</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all"><Package className="h-3.5 w-3.5" /> All Products</TabsTrigger>
          {canManage && <TabsTrigger value="add"><Plus className="h-3.5 w-3.5" /> Add Product</TabsTrigger>}
          {canManage && <TabsTrigger value="edit"><Edit className="h-3.5 w-3.5" /> Edit Product</TabsTrigger>}
        </TabsList>

        <TabsContent value="all">
          <AllProductsTab
            onEdit={(id) => { setEditId(id); setTab('edit') }}
            onAdd={() => setTab('add')}
            canManage={canManage}
          />
        </TabsContent>
        <TabsContent value="add">
          {canManage ? <ProductForm onSaved={() => setTab('all')} onCancel={() => setTab('all')} /> : <AccessRestricted />}
        </TabsContent>
        <TabsContent value="edit">
          {canManage ? <EditProductTab initialId={editId} onBack={() => setTab('all')} /> : <AccessRestricted />}
        </TabsContent>
      </Tabs>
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

  const fetch = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = { includeInactive: 'true' }
    if (search) query.search = search
    Promise.all([
      api.get<Product[]>('/api/products', { query }),
      api.get<Category[]>('/api/categories'),
    ])
      .then(([p, c]) => { setProducts(p); setCategories(c) })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [search])

  React.useEffect(() => {
    const t = setTimeout(fetch, 250)
    return () => clearTimeout(t)
  }, [fetch])

  const filtered = React.useMemo(() => {
    if (categoryId === 'all') return products
    return products.filter((p) => p.categoryId === categoryId)
  }, [products, categoryId])

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" /> Products
            <Badge variant="secondary" className="text-[10px] font-mono">{products.length}</Badge>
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12"></TableHead>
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
                return (
                  <motion.tr
                    key={p.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.01, 0.15) }}
                  >
                    <TableCell>
                      <div className="h-10 w-10 rounded bg-muted/40 overflow-hidden flex items-center justify-center">
                        {p.image ? (
                          <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                        ) : (
                          <Package className="h-4 w-4 text-muted-foreground/40" />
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
        )}
      </CardContent>
    </Card>
  )
}

// ===== Product Form (Add mode) =====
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
    api.get<Category[]>('/api/categories').then(setCategories).catch(() => {})
  }, [])

  // Auto-calc selling price from cost + markup
  React.useEffect(() => {
    if (costPrice > 0 && markup >= 0) {
      setSellingPrice(Math.round(costPrice * (1 + markup / 100) * 100) / 100)
    }
  }, [costPrice, markup])

  // Auto-suggest SKU from name (only if user hasn't typed)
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
    if (file.size > 1.5 * 1024 * 1024) {
      toast.error('Image too large (max 1.5 MB)')
      return
    }
    const reader = new FileReader()
    reader.onloadend = () => setImage(reader.result as string)
    reader.readAsDataURL(file)
  }

  async function submit() {
    if (!name.trim()) {
      toast.error('Product name is required')
      return
    }
    setSubmitting(true)
    try {
      const body = {
        name: name.trim(),
        sku: sku.trim() || undefined,
        barcode: barcode.trim() || undefined,
        categoryId: categoryId !== 'none' ? categoryId : undefined,
        costPrice,
        markup,
        sellingPrice,
        wholesalePrice,
        wholesalePackSize,
        minQty,
        maxQty,
        expiryDate: expiryDate || undefined,
        description: description.trim() || undefined,
        image: image || undefined,
        isActive,
      }
      if (initial) {
        await api.put(`/api/products/${initial.id}`, body)
        toast.success('Product updated')
      } else {
        await api.post('/api/products', body)
        toast.success('Product created')
      }
      onSaved()
    } catch {
      // toast handled
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{initial ? 'Edit Product' : 'Add Product'}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid lg:grid-cols-[200px_1fr] gap-4">
          {/* Image */}
          <div>
            <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Product image</Label>
            <div className="aspect-square rounded-lg border border-dashed border-border bg-muted/30 overflow-hidden flex items-center justify-center relative">
              {image ? (
                <img src={image} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <ImagePlus className="h-8 w-8 text-muted-foreground/40" />
              )}
              <label className="absolute bottom-0 inset-x-0 bg-background/80 px-2 py-1 text-xs text-center cursor-pointer hover:bg-background/60">
                <input type="file" accept="image/*" className="hidden" onChange={onImage} />
                {image ? 'Change' : 'Upload'}
              </label>
              {image && (
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/80 flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Fields */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label className="text-xs">Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Coca Cola 50cl" />
            </div>
            <div>
              <Label className="text-xs">SKU</Label>
              <Input value={sku} onChange={(e) => setSku(e.target.value)} className="font-mono" placeholder="auto-suggested" />
            </div>
            <div>
              <Label className="text-xs flex items-center gap-1"><Barcode className="h-3 w-3" /> Barcode</Label>
              <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="font-mono" />
            </div>
            <div>
              <Label className="text-xs flex items-center gap-1"><Tag className="h-3 w-3" /> Category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Uncategorized —</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Cost price (₦)</Label>
              <Input type="number" step="0.01" value={costPrice} onChange={(e) => setCostPrice(parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Markup (%)</Label>
              <Input type="number" step="0.01" value={markup} onChange={(e) => setMarkup(parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Selling price (₦)</Label>
              <Input type="number" step="0.01" value={sellingPrice} onChange={(e) => setSellingPrice(parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Wholesale price (per pack)</Label>
              <Input type="number" step="0.01" value={wholesalePrice} onChange={(e) => setWholesalePrice(parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Wholesale pack size</Label>
              <Input type="number" min={1} value={wholesalePackSize} onChange={(e) => setWholesalePackSize(Math.max(1, parseInt(e.target.value, 10) || 1))} />
            </div>
            <div>
              <Label className="text-xs">Min qty</Label>
              <Input type="number" value={minQty} onChange={(e) => setMinQty(parseInt(e.target.value, 10) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Max qty</Label>
              <Input type="number" value={maxQty} onChange={(e) => setMaxQty(parseInt(e.target.value, 10) || 0)} />
            </div>
            <div>
              <Label className="text-xs">Expiry date (optional)</Label>
              <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Description (optional)</Label>
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </div>
        </div>

        {/* Live preview */}
        <div className="rounded-md bg-muted/30 p-3 text-sm grid grid-cols-3 gap-3">
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Cost</div>
            <div className="font-semibold">{formatNGN(costPrice)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Selling</div>
            <div className="font-semibold text-primary">{formatNGN(sellingPrice)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted-foreground">Profit / unit</div>
            <div className="font-semibold text-emerald-500">{formatNGN(sellingPrice - costPrice)}</div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={submit} disabled={submitting} className="glow-primary">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {initial ? 'Update product' : 'Create product'}
          </Button>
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

  React.useEffect(() => {
    api.get<Product[]>('/api/products', { query: { includeInactive: 'true' } })
      .then(setProducts)
      .catch(() => {})
  }, [])

  React.useEffect(() => {
    setSelectedId(initialId || '')
  }, [initialId])

  React.useEffect(() => {
    if (!selectedId) {
      setProduct(null)
      return
    }
    setLoading(true)
    api.get<Product>(`/api/products/${selectedId}`)
      .then(setProduct)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [selectedId])

  async function handleDelete() {
    if (!product) return
    try {
      await api.delete(`/api/products/${product.id}`)
      toast.success('Product deactivated')
      setShowDelete(false)
      setSelectedId('')
      setProduct(null)
      // Refresh list
      api.get<Product[]>('/api/products', { query: { includeInactive: 'true' } }).then(setProducts).catch(() => {})
    } catch {
      // toast handled
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 sm:items-end">
            <div>
              <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Pick a product</Label>
              <Select value={selectedId} onValueChange={setSelectedId}>
                <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} <span className="text-muted-foreground font-mono">· {p.sku}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {product && (
              <Button variant="outline" onClick={() => setShowDelete(true)} className="text-destructive">
                <Trash2 className="h-4 w-4" /> Deactivate
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {!selectedId ? (
        <div className="text-center py-12 text-sm text-muted-foreground">
          Pick a product above to edit its details.
        </div>
      ) : loading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 rounded" />
          <Skeleton className="h-96 rounded" />
        </div>
      ) : product ? (
        <ProductForm
          initial={product}
          onSaved={onBack}
          onCancel={onBack}
        />
      ) : null}

      <AlertDialog open={showDelete} onOpenChange={setShowDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate product?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark <strong>{product?.name}</strong> as inactive. Stock and ledger history are preserved.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
