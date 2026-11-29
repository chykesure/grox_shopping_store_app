// Grox Supermarket — Users view (Admin / Super Admin only)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  UserPlus, Search, Loader2, AlertCircle, Key, Trash2,
  Edit, CheckCircle2, Plus,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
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
  formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { Role, Status } from '@/lib/types'

interface UserRow {
  id: string
  email: string
  username: string
  role: Role
  status: Status
  forcePasswordChange: boolean
  lastLogin: string | null
  createdAt: string
}

interface RoleOption { name: string; isSystem: boolean; isCustom: boolean }

const SYSTEM_ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  CASHIER: 'Cashier',
}

const ROLE_BADGES: Record<string, string> = {
  SUPER_ADMIN: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  ADMIN: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  MANAGER: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  CASHIER: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
}

export function UsersView() {
  const {user, permissions } = useAuth()
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.USERS_MANAGE, permissions)
  const [tab, setTab] = React.useState('all')
  const [users, setUsers] = React.useState<UserRow[]>([])
  const [roleOptions, setRoleOptions] = React.useState<RoleOption[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [editing, setEditing] = React.useState<UserRow | null>(null)
  const [deleting, setDeleting] = React.useState<UserRow | null>(null)

  const fetch = React.useCallback(() => {
    if (!canManage) return
    setLoading(true)
    api.get<UserRow[]>('/api/users')
      .then(setUsers)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [canManage])

  React.useEffect(() => { fetch() }, [fetch])

  // FIX: load every available role (system + custom RBAC roles) so the
  // Add/Edit dialogs can actually assign roles created in the RBAC view.
  React.useEffect(() => {
    if (!canManage) return
    api.get<Array<{ name: string; isSystem: boolean; isCustom: boolean }>>('/api/roles')
      .then((roles) => setRoleOptions(roles.map((r) => ({ name: r.name, isSystem: r.isSystem, isCustom: r.isCustom }))))
      .catch(() => { })
  }, [canManage])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return users
    const q = search.toLowerCase()
    return users.filter((u) =>
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q))
  }, [users, search])

  if (!canManage) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          Only administrators can manage users.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <UserPlus className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">User Management</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all"><UserPlus className="h-3.5 w-3.5" /> All Users</TabsTrigger>
          <TabsTrigger value="add"><Plus className="h-3.5 w-3.5" /> Add User</TabsTrigger>
          <TabsTrigger value="reset"><Key className="h-3.5 w-3.5" /> Reset Password</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <CardTitle className="text-base flex items-center gap-2">
                  <UserPlus className="h-4 w-4" /> Users
                  <Badge variant="secondary" className="text-[10px] font-mono">{users.length}</Badge>
                </CardTitle>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name / email / role"
                    className="pl-8 h-9 text-sm w-56"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="space-y-2 p-4">
                  {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
                </div>
              ) : filtered.length === 0 ? (
                <div className="text-center py-12 text-sm text-muted-foreground">
                  No users found.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead className="hidden md:table-cell">Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden md:table-cell">Last login</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((u, i) => (
                      <motion.tr
                        key={u.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.01, 0.15) }}
                      >
                        <TableCell>
                          <div className="text-sm font-medium">{u.username}</div>
                          <div className="text-[10px] text-muted-foreground md:hidden">{u.email}</div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm">{u.email}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${ROLE_BADGES[u.role] || ''}`}>
                            {u.role.replace(/_/g, ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${u.status === 'ACTIVE' ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' : 'bg-rose-500/15 text-rose-500 border-rose-500/30'}`}>
                            {u.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs">
                          {u.lastLogin ? formatDateTime(u.lastLogin) : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setEditing(u)}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            {u.id !== user?.id && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => setDeleting(u)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </motion.tr>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Edit dialog */}
          <EditUserDialog
            user={editing}
            roles={roleOptions}
            onOpenChange={(o) => !o && setEditing(null)}
            onSaved={() => { setEditing(null); fetch() }}
 />

          {/* Delete confirm (deactivate) */}
          <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Deactivate user?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will mark <strong>{deleting?.username}</strong> as INACTIVE.
                  They will no longer be able to log in. Their history is preserved.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  onClick={async () => {
                    if (!deleting) return
                    try {
                      await api.delete(`/api/users/${deleting.id}`)
                      toast.success('User deactivated')
                      setDeleting(null)
                      fetch()
                    } catch { /* handled */ }
                  }}
                >
                  Deactivate
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </TabsContent>

        <TabsContent value="add">
          <AddUserTab roles={roleOptions} onSaved={() => { setTab('all'); fetch() }} />
        </TabsContent>

        <TabsContent value="reset">
          <ResetPasswordTab users={users} onSaved={fetch} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function AddUserTab({ roles, onSaved }: { roles: RoleOption[]; onSaved: () => void }) {
  const [username, setUsername] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [role, setRole] = React.useState<Role>('CASHIER')
  const [password, setPassword] = React.useState('1234')
  const [forcePasswordChange, setForcePasswordChange] = React.useState(true)
  const [status, setStatus] = React.useState<Status>('ACTIVE')
  const [submitting, setSubmitting] = React.useState(false)

  async function submit() {
    if (!username.trim() || !email.trim()) {
      toast.error('Username and email are required')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/api/users', {
        username: username.trim(),
        email: email.trim(),
        role,
        password,
        forcePasswordChange,
        status,
      })
      toast.success('User created')
      setUsername(''); setEmail(''); setPassword('1234'); setRole('CASHIER'); setForcePasswordChange(true); setStatus('ACTIVE')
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
        <CardTitle className="text-base">Add New User</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Username</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {roles.length === 0
                  ? Object.entries(SYSTEM_ROLE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))
                  : roles.map((r) => (
                    <SelectItem key={r.name} value={r.name}>
                      {SYSTEM_ROLE_LABELS[r.name] || `${r.name.replace(/_/g, ' ')}${r.isCustom ? ' (custom)' : ''}`}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as Status)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="INACTIVE">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Initial password</Label>
            <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" />
            <div className="text-[10px] text-muted-foreground mt-1">
              Default "1234" — user will be asked to change it.
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-border/40 p-3">
            <div>
              <div className="text-xs font-medium">Force password change</div>
              <div className="text-[10px] text-muted-foreground">User must set a new password on first login</div>
            </div>
            <Switch checked={forcePasswordChange} onCheckedChange={setForcePasswordChange} />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={submit} disabled={submitting} className="glow-primary">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Create user
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ResetPasswordTab({ users, onSaved }: { users: UserRow[]; onSaved: () => void }) {
  const [selectedId, setSelectedId] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [force, setForce] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)

  async function submit() {
    if (!selectedId) {
      toast.error('Pick a user')
      return
    }
    if (password.length < 4) {
      toast.error('Password must be at least 4 characters')
      return
    }
    setSubmitting(true)
    try {
      await api.put(`/api/users/${selectedId}/reset-password`, {
        password,
        forcePasswordChange: force,
      })
      toast.success('Password reset')
      setPassword(''); setForce(false)
      onSaved()
    } catch {
      // handled
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Reset Password</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div>
          <Label className="text-xs">User</Label>
          <Select value={selectedId} onValueChange={setSelectedId}>
            <SelectTrigger><SelectValue placeholder="Pick user" /></SelectTrigger>
            <SelectContent>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.username} <span className="text-muted-foreground">({u.role})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">New password</Label>
          <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" placeholder="At least 4 characters" />
        </div>
        <div className="flex items-center justify-between rounded-md border border-border/40 p-3">
          <div>
            <div className="text-xs font-medium">Force password change on next login</div>
            <div className="text-[10px] text-muted-foreground">User must set their own password next time</div>
          </div>
          <Switch checked={force} onCheckedChange={setForce} />
        </div>
        <div className="flex justify-end pt-2">
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Key className="h-4 w-4" />}
            Reset password
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function EditUserDialog({ user, roles, onOpenChange, onSaved }: {
  user: UserRow | null
  roles: RoleOption[]
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}) {
  const [username, setUsername] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [role, setRole] = React.useState<Role>('CASHIER')
  const [status, setStatus] = React.useState<Status>('ACTIVE')
  const [forcePasswordChange, setForcePasswordChange] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (user) {
      setUsername(user.username)
      setEmail(user.email)
      setRole(user.role)
      setStatus(user.status)
      setForcePasswordChange(user.forcePasswordChange)
    }
  }, [user])

  async function submit() {
    if (!user) return
    setSubmitting(true)
    try {
      await api.put(`/api/users/${user.id}`, {
        username: username.trim(),
        email: email.trim(),
        role,
        status,
        forcePasswordChange,
      })
      toast.success('User updated')
      onSaved()
    } catch {
      // handled
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>Update <strong>{user?.username}</strong>'s profile.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Username</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {roles.length === 0
                    ? Object.entries(SYSTEM_ROLE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))
                    : roles.map((r) => (
                      <SelectItem key={r.name} value={r.name}>
                        {SYSTEM_ROLE_LABELS[r.name] || `${r.name.replace(/_/g, ' ')}${r.isCustom ? ' (custom)' : ''}`}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as Status)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-border/40 p-3">
            <div>
              <div className="text-xs font-medium">Force password change</div>
              <div className="text-[10px] text-muted-foreground">User will be required to set a new password</div>
            </div>
            <Switch checked={forcePasswordChange} onCheckedChange={setForcePasswordChange} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Update
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
