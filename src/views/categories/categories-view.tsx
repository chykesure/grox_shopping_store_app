// Grox Supermarket — Categories view
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  FolderTree, Plus, Edit, Trash2, Loader2, AlertCircle, Folder,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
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
  formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface Category {
  id: string
  name: string
  description: string | null
  productCount?: number
  createdAt: string
  updatedAt: string
}

export function CategoriesView() {
  const { user } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_VIEW)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CATEGORIES_MANAGE)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showAdd, setShowAdd] = React.useState(false)
  const [editing, setEditing] = React.useState<Category | null>(null)
  const [deleting, setDeleting] = React.useState<Category | null>(null)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<Category[]>('/api/categories')
      .then(setCategories)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view categories.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <FolderTree className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold tracking-tight">Categories</h2>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Category
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Folder className="h-4 w-4" /> All Categories
            <Badge variant="secondary" className="text-[10px] font-mono">{categories.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
            </div>
          ) : categories.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <FolderTree className="h-8 w-8 mx-auto mb-2 opacity-40" />
              No categories yet. Add the first one.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Description</TableHead>
                  <TableHead className="text-right">Products</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.map((c, i) => (
                  <motion.tr
                    key={c.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.02, 0.2) }}
                  >
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                      {c.description || '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {c.productCount ?? 0}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs">
                      {formatDateTime(c.createdAt)}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setEditing(c)}
                          >
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => setDeleting(c)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </motion.tr>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Add dialog */}
      <CategoryDialog
        open={showAdd}
        onOpenChange={setShowAdd}
        onSaved={() => { setShowAdd(false); fetch() }}
        title="Add Category"
        description="Create a new product category."
      />

      {/* Edit dialog */}
      <CategoryDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={() => { setEditing(null); fetch() }}
        initial={editing}
        title="Edit Category"
        description="Update category details."
      />

      {/* Delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete category?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{deleting?.name}</strong>.
              You can only delete categories that have no products assigned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!deleting) return
                try {
                  await api.delete(`/api/categories/${deleting.id}`)
                  toast.success('Category deleted')
                  setDeleting(null)
                  fetch()
                } catch {
                  // toast handled
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function CategoryDialog({ open, onOpenChange, onSaved, initial, title, description }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onSaved: () => void
  initial?: Category | null
  title: string
  description: string
}) {
  const [name, setName] = React.useState('')
  const [desc, setDesc] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setName(initial?.name || '')
      setDesc(initial?.description || '')
    }
  }, [open, initial])

  async function submit() {
    if (!name.trim()) {
      toast.error('Name is required')
      return
    }
    setSubmitting(true)
    try {
      if (initial) {
        await api.put(`/api/categories/${initial.id}`, { name: name.trim(), description: desc.trim() })
        toast.success('Category updated')
      } else {
        await api.post('/api/categories', { name: name.trim(), description: desc.trim() })
        toast.success('Category created')
      }
      onSaved()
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
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Description (optional)</Label>
            <Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {initial ? 'Update' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
