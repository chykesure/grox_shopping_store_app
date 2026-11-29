// Grox Supermarket — HR (ERP) view
// 4 tabs: Employees | Departments | Payroll | Leaves
'use client'

import * as React from 'react'
import { toast } from 'sonner'
import {
  UserCog, Users, Building2, DollarSign, CalendarDays, Plus, Search, Edit3,
  Trash2, Loader2, AlertCircle, Save, RefreshCw, X, CheckCircle2, Clock,
  TrendingUp, Banknote, UserCheck, UserX, PlayCircle, Calendar,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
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
  formatNGN, formatNGNCompact, formatDate, PERMISSIONS, hasPermission,
} from '@/lib/constants'

// ============================================================
// Types
// ============================================================
interface Employee {
  id: string
  email: string
  username: string
  role: string
  status: string
  fullName: string | null
  phone: string | null
  department: string | null
  designation: string | null
  hireDate: string | null
  basicSalary: number
  allowances: number
  deductions: number
  bankName: string | null
  bankAccount: string | null
  nextOfKin: string | null
  nextOfKinPhone: string | null
  createdAt: string
  updatedAt: string
}

interface Department {
  id: string
  name: string
  description: string | null
  headName: string | null
  employeeCount?: number
  createdAt: string
  updatedAt: string
}

interface PayrollRecord {
  id: string
  employeeId: string
  employeeName: string
  employeeNo: string
  payPeriod: string
  basicSalary: number
  allowances: number
  deductions: number
  netPay: number
  status: string
  paidDate: string
  processedByName: string | null
  createdAt: string
}

interface LeaveRequest {
  id: string
  employeeId: string
  employeeName: string
  leaveType: string
  startDate: string
  endDate: string
  days: number
  reason: string | null
  status: string
  createdAt: string
}

const ROLES = ['CASHIER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'] as const
const LEAVE_TYPES = ['ANNUAL', 'SICK', 'CASUAL', 'MATERNITY', 'PATERNITY', 'UNPAID'] as const

const ROLE_BADGES: Record<string, string> = {
  CASHIER: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  MANAGER: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  ADMIN: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  SUPER_ADMIN: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

const LEAVE_BADGES: Record<string, string> = {
  PENDING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  APPROVED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  REJECTED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

// ============================================================
// Main view
// ============================================================
export function HrView() {
  const {user, permissions } = useAuth()
  const canAccess = hasPermission(user?.role || 'CASHIER', PERMISSIONS.ERP_HR, permissions)

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don&apos;t have permission to access the HR module.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hero header */}
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-500 via-violet-600 to-purple-700" />
        <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 25% 35%, white 0%, transparent 50%), radial-gradient(circle at 75% 65%, white 0%, transparent 45%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
              <UserCog className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight drop-shadow">Human Resources</h2>
              <p className="text-xs text-white/80 mt-0.5">
                Employees · Departments · Payroll · Leave management
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="employees">
        <TabsList>
          <TabsTrigger value="employees"><Users className="h-3.5 w-3.5" /> Employees</TabsTrigger>
          <TabsTrigger value="departments"><Building2 className="h-3.5 w-3.5" /> Departments</TabsTrigger>
          <TabsTrigger value="payroll"><DollarSign className="h-3.5 w-3.5" /> Payroll</TabsTrigger>
          <TabsTrigger value="leaves"><CalendarDays className="h-3.5 w-3.5" /> Leaves</TabsTrigger>
        </TabsList>

        <TabsContent value="employees"><EmployeesTab /></TabsContent>
        <TabsContent value="departments"><DepartmentsTab /></TabsContent>
        <TabsContent value="payroll"><PayrollTab /></TabsContent>
        <TabsContent value="leaves"><LeavesTab /></TabsContent>
      </Tabs>
    </div>
  )
}

// ============================================================
// Tab 1: Employees
// ============================================================
function EmployeesTab() {
  const [employees, setEmployees] = React.useState<Employee[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [deptFilter, setDeptFilter] = React.useState<string>('all')
  const [roleFilter, setRoleFilter] = React.useState<string>('all')
  const [departments, setDepartments] = React.useState<Department[]>([])
  const [editing, setEditing] = React.useState<Employee | null>(null)
  const [showForm, setShowForm] = React.useState(false)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (search) params.search = search
      if (deptFilter !== 'all') params.department = deptFilter
      if (roleFilter !== 'all') params.role = roleFilter
      const [emps, depts] = await Promise.all([
        api.get<Employee[]>('/api/hr/employees', { query: params }),
        api.get<Department[]>('/api/hr/departments'),
      ])
      setEmployees(emps)
      setDepartments(depts)
    } catch {
      /* toast */
    } finally {
      setLoading(false)
    }
  }, [search, deptFilter, roleFilter])

  React.useEffect(() => { fetch() }, [fetch])

  const stats = React.useMemo(() => {
    let totalSalary = 0
    let activeCount = 0
    for (const e of employees) {
      totalSalary += e.basicSalary + e.allowances - e.deductions
      if (e.status === 'ACTIVE') activeCount++
    }
    return { totalSalary, activeCount, total: employees.length }
  }, [employees])

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Users className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Staff</div>
            </div>
            <div className="text-lg font-bold">{stats.total}</div>
            <div className="text-[10px] text-muted-foreground/70">{stats.activeCount} active</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Banknote className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Monthly Payroll</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNGNCompact(stats.totalSalary)}</div>
            <div className="text-[10px] text-muted-foreground/70">gross estimate</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Building2 className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Departments</div>
            </div>
            <div className="text-lg font-bold">{departments.length}</div>
            <div className="text-[10px] text-muted-foreground/70">across org</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <UserCheck className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Active Rate</div>
            </div>
            <div className="text-lg font-bold text-blue-500">
              {stats.total > 0 ? Math.round((stats.activeCount / stats.total) * 100) : 0}%
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Employees</CardTitle>
              <CardDescription className="text-xs mt-0.5">All staff registered in the system</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search name, email…" value={search}
                  onChange={(e) => setSearch(e.target.value)} className="pl-8 h-9 w-48" />
              </div>
              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="h-9 w-40"><SelectValue placeholder="Department" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map(d => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-9 w-32"><SelectValue placeholder="Role" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  {ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={() => { setEditing(null); setShowForm(true) }}>
                <Plus className="h-3.5 w-3.5" /> Add Employee
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : employees.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">No employees found.</div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Role</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Department</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Designation</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Net Pay</TableHead>
                    <TableHead className="text-center text-[11px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {employees.map(e => {
                    const net = e.basicSalary + e.allowances - e.deductions
                    return (
                      <TableRow key={e.id}>
                        <TableCell>
                          <div className="font-medium text-sm">{e.fullName || e.username}</div>
                          <div className="text-[10px] text-muted-foreground">{e.email}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${ROLE_BADGES[e.role] || ''}`}>{e.role}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">{e.department || '-'}</TableCell>
                        <TableCell className="text-xs">{e.designation || '-'}</TableCell>
                        <TableCell className="text-right text-sm font-semibold text-emerald-500">{formatNGN(net)}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant={e.status === 'ACTIVE' ? 'default' : 'secondary'} className="text-[10px]">{e.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditing(e); setShowForm(true) }}>
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <EmployeeFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        departments={departments}
        onSaved={() => { setShowForm(false); fetch() }}
      />
    </div>
  )
}

function EmployeeFormDialog({
  open, onOpenChange, editing, departments, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  editing: Employee | null
  departments: Department[]
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    fullName: '', email: '', username: '', phone: '', role: 'CASHIER',
    department: '', designation: '', hireDate: '',
    basicSalary: '0', allowances: '0', deductions: '0',
    bankName: '', bankAccount: '', nextOfKin: '', nextOfKinPhone: '',
    password: '',
  })

  React.useEffect(() => {
    if (open) {
      if (editing) {
        setForm({
          fullName: editing.fullName || '',
          email: editing.email,
          username: editing.username,
          phone: editing.phone || '',
          role: editing.role,
          department: editing.department || '',
          designation: editing.designation || '',
          hireDate: editing.hireDate ? editing.hireDate.slice(0, 10) : '',
          basicSalary: String(editing.basicSalary),
          allowances: String(editing.allowances),
          deductions: String(editing.deductions),
          bankName: editing.bankName || '',
          bankAccount: editing.bankAccount || '',
          nextOfKin: editing.nextOfKin || '',
          nextOfKinPhone: editing.nextOfKinPhone || '',
          password: '',
        })
      } else {
        setForm({
          fullName: '', email: '', username: '', phone: '', role: 'CASHIER',
          department: '', designation: '', hireDate: '',
          basicSalary: '0', allowances: '0', deductions: '0',
          bankName: '', bankAccount: '', nextOfKin: '', nextOfKinPhone: '',
          password: '',
        })
      }
    }
  }, [open, editing])

  async function save() {
    if (!form.email.trim()) {
      toast.error('Email is required')
      return
    }
    setSaving(true)
    try {
      if (editing) {
        const payload: Record<string, unknown> = {
          fullName: form.fullName.trim() || null,
          phone: form.phone.trim() || null,
          role: form.role,
          department: form.department.trim() || null,
          designation: form.designation.trim() || null,
          hireDate: form.hireDate || null,
          basicSalary: parseFloat(form.basicSalary) || 0,
          allowances: parseFloat(form.allowances) || 0,
          deductions: parseFloat(form.deductions) || 0,
          bankName: form.bankName.trim() || null,
          bankAccount: form.bankAccount.trim() || null,
          nextOfKin: form.nextOfKin.trim() || null,
          nextOfKinPhone: form.nextOfKinPhone.trim() || null,
        }
        await api.put(`/api/hr/employees/${editing.id}`, payload)
        toast.success('Employee updated')
      } else {
        const payload: Record<string, unknown> = {
          fullName: form.fullName.trim() || null,
          email: form.email.trim(),
          username: form.username.trim() || undefined,
          phone: form.phone.trim() || null,
          role: form.role,
          department: form.department.trim() || null,
          designation: form.designation.trim() || null,
          hireDate: form.hireDate || null,
          basicSalary: parseFloat(form.basicSalary) || 0,
          allowances: parseFloat(form.allowances) || 0,
          deductions: parseFloat(form.deductions) || 0,
          bankName: form.bankName.trim() || null,
          bankAccount: form.bankAccount.trim() || null,
          nextOfKin: form.nextOfKin.trim() || null,
          nextOfKinPhone: form.nextOfKinPhone.trim() || null,
          password: form.password.trim() || undefined,
        }
        await api.post('/api/hr/employees', payload)
        toast.success('Employee added — default password set, will require change on first login')
      }
      onSaved()
    } catch {
      /* toast */
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
          <DialogDescription>
            {editing ? 'Update HR details' : 'New employee — also creates a user account'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Full Name</Label>
              <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Email *</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Department</Label>
              <Select value={form.department || 'none'} onValueChange={(v) => setForm({ ...form, department: v === 'none' ? '' : v })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select department" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No department</SelectItem>
                  {departments.map(d => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Designation</Label>
              <Input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Hire Date</Label>
              <Input type="date" value={form.hireDate} onChange={(e) => setForm({ ...form, hireDate: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">{!editing ? 'Password (default: random)' : 'Bank Name'}</Label>
              {!editing ? (
                <Input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Leave blank for random" className="mt-1" />
              ) : (
                <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className="mt-1" />
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Basic Salary</Label>
              <Input type="number" step="0.01" value={form.basicSalary}
                onChange={(e) => setForm({ ...form, basicSalary: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Allowances</Label>
              <Input type="number" step="0.01" value={form.allowances}
                onChange={(e) => setForm({ ...form, allowances: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Deductions</Label>
              <Input type="number" step="0.01" value={form.deductions}
                onChange={(e) => setForm({ ...form, deductions: e.target.value })} className="mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Bank Name</Label>
              <Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Bank Account</Label>
              <Input value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Next of Kin</Label>
              <Input value={form.nextOfKin} onChange={(e) => setForm({ ...form, nextOfKin: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Next of Kin Phone</Label>
              <Input value={form.nextOfKinPhone} onChange={(e) => setForm({ ...form, nextOfKinPhone: e.target.value })} className="mt-1" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editing ? 'Save Changes' : 'Add Employee'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// Tab 2: Departments
// ============================================================
function DepartmentsTab() {
  const [departments, setDepartments] = React.useState<Department[]>([])
  const [loading, setLoading] = React.useState(true)
  const [editing, setEditing] = React.useState<Department | null>(null)
  const [showForm, setShowForm] = React.useState(false)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.get<Department[]>('/api/hr/departments')
      setDepartments(d)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
        {departments.map(d => (
          <Card key={d.id} className="card-accent-top">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-violet-500/15 p-2">
                    <Building2 className="h-4 w-4 text-violet-500" />
                  </div>
                  <div>
                    <div className="font-semibold">{d.name}</div>
                    {d.headName && <div className="text-[10px] text-muted-foreground">Head: {d.headName}</div>}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7"
                    onClick={() => { setEditing(d); setShowForm(true) }}>
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                    onClick={() => setDeleteId(d.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {d.description && <p className="text-xs text-muted-foreground mt-2">{d.description}</p>}
              <div className="mt-3 flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px]">{d.employeeCount || 0} staff</Badge>
              </div>
            </CardContent>
          </Card>
        ))}
        {loading && departments.length === 0 && (
          <>{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</>
        )}
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={fetch} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
        <Button size="sm" onClick={() => { setEditing(null); setShowForm(true) }}>
          <Plus className="h-3.5 w-3.5" /> Add Department
        </Button>
      </div>

      <DeptFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        onSaved={() => { setShowForm(false); fetch() }}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this department?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the department record. Employees will keep their department field.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteId) return
                try {
                  await api.delete(`/api/hr/departments/${deleteId}`)
                  toast.success('Department deleted')
                  setDeleteId(null)
                  fetch()
                } catch { /* toast */ }
              }}
            >Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function DeptFormDialog({
  open, onOpenChange, editing, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  editing: Department | null
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({ name: '', description: '', headName: '' })

  React.useEffect(() => {
    if (open) {
      if (editing) {
        setForm({ name: editing.name, description: editing.description || '', headName: editing.headName || '' })
      } else {
        setForm({ name: '', description: '', headName: '' })
      }
    }
  }, [open, editing])

  async function save() {
    if (!form.name.trim()) {
      toast.error('Department name is required')
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        headName: form.headName.trim() || null,
      }
      if (editing) {
        await api.put(`/api/hr/departments/${editing.id}`, payload)
        toast.success('Department updated')
      } else {
        await api.post('/api/hr/departments', payload)
        toast.success('Department created')
      }
      onSaved()
    } catch { /* toast */ } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Department' : 'New Department'}</DialogTitle>
          <DialogDescription>{editing ? 'Update department info' : 'Add a new department'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Head of Department</Label>
            <Input value={form.headName} onChange={(e) => setForm({ ...form, headName: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Description</Label>
            <Textarea rows={2} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editing ? 'Save Changes' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// Tab 3: Payroll
// ============================================================
function PayrollTab() {
  const [records, setRecords] = React.useState<PayrollRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [period, setPeriod] = React.useState<string>('')
  const [running, setRunning] = React.useState(false)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (period) params.period = period
      const r = await api.get<PayrollRecord[]>('/api/hr/payroll', { query: params })
      setRecords(r)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [period])

  React.useEffect(() => {
    // Default period = current month
    if (!period) {
      const now = new Date()
      setPeriod(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
    } else {
      fetch()
    }
  }, [period, fetch])

  const totals = React.useMemo(() => {
    let basic = 0, allow = 0, deduct = 0, net = 0
    for (const r of records) {
      basic += r.basicSalary
      allow += r.allowances
      deduct += r.deductions
      net += r.netPay
    }
    return { basic, allow, deduct, net, count: records.length }
  }, [records])

  async function runPayroll() {
    if (!period) return
    setRunning(true)
    try {
      const res = await api.post<{ processed: number; skipped: number }>('/api/hr/payroll', { period })
      toast.success(`Payroll run — ${res.processed} new records, ${res.skipped} already processed`)
      fetch()
    } catch { /* toast */ } finally { setRunning(false) }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Users className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Records</div>
            </div>
            <div className="text-lg font-bold">{totals.count}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <DollarSign className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Basic</div>
            </div>
            <div className="text-lg font-bold text-blue-500">{formatNGNCompact(totals.basic)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Allowances</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNGNCompact(totals.allow)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-rose-500 rotate-180" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Deductions</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{formatNGNCompact(totals.deduct)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Banknote className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Net Pay</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{formatNGNCompact(totals.net)}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Payroll Records</CardTitle>
              <CardDescription className="text-xs mt-0.5">Filter by pay period — run payroll to generate records</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Input type="month" value={period}
                onChange={(e) => setPeriod(e.target.value)} className="h-9 w-40" />
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={runPayroll} disabled={running || !period}>
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />}
                Run Payroll
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : records.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No payroll records for {period}. Click &quot;Run Payroll&quot; to generate.
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Employee No.</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Basic</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Allow.</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Deduct.</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Net Pay</TableHead>
                    <TableHead className="text-center text-[11px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Paid Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.map(r => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.employeeNo}</TableCell>
                      <TableCell className="text-sm font-medium">{r.employeeName}</TableCell>
                      <TableCell className="text-right text-xs">{formatNGN(r.basicSalary)}</TableCell>
                      <TableCell className="text-right text-xs text-emerald-500">{formatNGN(r.allowances)}</TableCell>
                      <TableCell className="text-right text-xs text-rose-500">{formatNGN(r.deductions)}</TableCell>
                      <TableCell className="text-right text-sm font-bold text-amber-500">{formatNGN(r.netPay)}</TableCell>
                      <TableCell className="text-center">
                        <Badge variant="default" className="text-[10px] bg-emerald-500/15 text-emerald-500 border-emerald-500/30">{r.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">{formatDate(r.paidDate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ============================================================
// Tab 4: Leaves
// ============================================================
function LeavesTab() {
  const [leaves, setLeaves] = React.useState<LeaveRequest[]>([])
  const [employees, setEmployees] = React.useState<Employee[]>([])
  const [loading, setLoading] = React.useState(true)
  const [statusFilter, setStatusFilter] = React.useState<string>('all')
  const [showForm, setShowForm] = React.useState(false)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (statusFilter !== 'all') params.status = statusFilter
      const [l, e] = await Promise.all([
        api.get<LeaveRequest[]>('/api/hr/leaves', { query: params }),
        api.get<Employee[]>('/api/hr/employees'),
      ])
      setLeaves(l)
      setEmployees(e)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [statusFilter])

  React.useEffect(() => { fetch() }, [fetch])

  const stats = React.useMemo(() => {
    let pending = 0, approved = 0, rejected = 0, totalDays = 0
    for (const l of leaves) {
      if (l.status === 'PENDING') pending++
      if (l.status === 'APPROVED') { approved++; totalDays += l.days }
      if (l.status === 'REJECTED') rejected++
    }
    return { pending, approved, rejected, totalDays, total: leaves.length }
  }, [leaves])

  async function act(id: string, status: 'APPROVED' | 'REJECTED') {
    try {
      await api.put(`/api/hr/leaves/${id}`, { status })
      toast.success(`Leave ${status.toLowerCase()}`)
      fetch()
    } catch { /* toast */ }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <CalendarDays className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Requests</div>
            </div>
            <div className="text-lg font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Clock className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pending</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{stats.pending}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Approved</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{stats.approved}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <UserX className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Rejected</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{stats.rejected}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Calendar className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Days Approved</div>
            </div>
            <div className="text-lg font-bold text-blue-500">{stats.totalDays}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Leave Requests</CardTitle>
              <CardDescription className="text-xs mt-0.5">Approve or reject pending requests</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-36"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="APPROVED">Approved</SelectItem>
                  <SelectItem value="REJECTED">Rejected</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={() => setShowForm(true)}>
                <Plus className="h-3.5 w-3.5" /> New Request
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : leaves.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">No leave requests.</div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Employee</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Type</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Start</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">End</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Days</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leaves.map(l => (
                    <TableRow key={l.id}>
                      <TableCell>
                        <div className="text-sm font-medium">{l.employeeName}</div>
                        {l.reason && <div className="text-[10px] text-muted-foreground truncate max-w-xs">{l.reason}</div>}
                      </TableCell>
                      <TableCell><Badge variant="outline" className="text-[10px]">{l.leaveType}</Badge></TableCell>
                      <TableCell className="text-xs">{formatDate(l.startDate)}</TableCell>
                      <TableCell className="text-xs">{formatDate(l.endDate)}</TableCell>
                      <TableCell className="text-right text-sm font-semibold">{l.days}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[10px] ${LEAVE_BADGES[l.status] || ''}`}>{l.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {l.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1">
                            <Button size="sm" variant="ghost" className="h-7 text-emerald-500 hover:text-emerald-600"
                              onClick={() => act(l.id, 'APPROVED')}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 text-rose-500 hover:text-rose-600"
                              onClick={() => act(l.id, 'REJECTED')}>
                              <X className="h-3.5 w-3.5" /> Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <LeaveFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        employees={employees}
        onSaved={() => { setShowForm(false); fetch() }}
      />
    </div>
  )
}

function LeaveFormDialog({
  open, onOpenChange, employees, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  employees: Employee[]
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    employeeId: '', leaveType: 'ANNUAL',
    startDate: '', endDate: '', reason: '',
  })

  React.useEffect(() => {
    if (open) {
      setForm({
        employeeId: employees[0]?.id || '',
        leaveType: 'ANNUAL',
        startDate: '', endDate: '', reason: '',
      })
    }
  }, [open, employees])

  async function save() {
    if (!form.employeeId) {
      toast.error('Select an employee')
      return
    }
    if (!form.startDate || !form.endDate) {
      toast.error('Start and end dates are required')
      return
    }
    const emp = employees.find(e => e.id === form.employeeId)
    if (!emp) return
    setSaving(true)
    try {
      await api.post('/api/hr/leaves', {
        employeeId: form.employeeId,
        employeeName: emp.fullName || emp.username,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        reason: form.reason.trim() || null,
      })
      toast.success('Leave request submitted')
      onSaved()
    } catch { /* toast */ } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Leave Request</DialogTitle>
          <DialogDescription>Submit a leave request for approval</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Employee *</Label>
            <Select value={form.employeeId} onValueChange={(v) => setForm({ ...form, employeeId: v })}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Select employee" /></SelectTrigger>
              <SelectContent>
                {employees.map(e => <SelectItem key={e.id} value={e.id}>{e.fullName || e.username}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Leave Type *</Label>
            <Select value={form.leaveType} onValueChange={(v) => setForm({ ...form, leaveType: v })}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {LEAVE_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Start Date *</Label>
              <Input type="date" value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">End Date *</Label>
              <Input type="date" value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-xs">Reason</Label>
            <Textarea rows={2} value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Submit Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
