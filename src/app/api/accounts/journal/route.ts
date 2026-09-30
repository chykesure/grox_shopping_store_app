// GET  /api/accounts/journal       — list journal entries (with date filter)
// POST /api/accounts/journal       — create a double-entry journal
//   body: { reference?, description?, lines: [{ accountId, debit, credit, description? }] }
//   Validates: debits must equal credits; all accounts must exist.
//   Atomically: writes JournalEntry + updates each Account.currentBalance.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, dateRange, toDate } from '@/lib/api'

interface JournalLineInput {
  accountId: string
  debit: number
  credit: number
  description?: string | null
}

function serializeEntry(e: {
  id: string
  entryNumber: string
  reference: string | null
  description: string | null
  totalDebit: number
  totalCredit: number
  status: string
  lines: string
  postedById: string | null
  postedByName: string | null
  createdAt: Date
  updatedAt: Date
}) {
  let parsedLines: any[] = []
  try { parsedLines = JSON.parse(e.lines) } catch {}
  return {
    id: e.id,
    entryNumber: e.entryNumber,
    reference: e.reference,
    description: e.description,
    totalDebit: e.totalDebit,
    totalCredit: e.totalCredit,
    status: e.status,
    lines: parsedLines,
    postedById: e.postedById,
    postedByName: e.postedByName,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const { searchParams } = new URL(req.url)
    const start = toDate(searchParams.get('start'))
    const end = toDate(searchParams.get('end'))
    const range = dateRange(start, end)

    const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
    if (range) where.createdAt = range

    const entries = await db.journalEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    return ok(entries.map(serializeEntry))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const body = await req.json().catch(() => ({}))
    const reference = (body.reference as string | undefined)?.trim() || null
    const description = (body.description as string | undefined)?.trim() || null
    const linesIn = Array.isArray(body.lines) ? (body.lines as JournalLineInput[]) : []

    if (linesIn.length < 2) return fail('A journal entry needs at least 2 lines', 400)

    // Normalize & validate lines
    const lines = linesIn.map(l => ({
      accountId: (l.accountId || '').toString().trim(),
      debit: Math.max(0, toNumber(l.debit)),
      credit: Math.max(0, toNumber(l.credit)),
      description: l.description?.toString().trim() || null,
    }))

    if (lines.some(l => !l.accountId)) return fail('Every line needs an accountId', 400)
    if (lines.some(l => l.debit === 0 && l.credit === 0)) {
      return fail('Every line must have either a debit or a credit', 400)
    }

    const totalDebit = lines.reduce((s, l) => s + l.debit, 0)
    const totalCredit = lines.reduce((s, l) => s + l.credit, 0)
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      return fail(`Journal does not balance — debits ${totalDebit} vs credits ${totalCredit}`, 400)
    }

    // Verify all accounts exist
    const accountIds = Array.from(new Set(lines.map(l => l.accountId)))
    const accounts = await db.account.findMany({ where: { id: { in: accountIds } } })
    if (accounts.length !== accountIds.length) {
      return fail('One or more accounts not found', 400)
    }

    // Generate entry number: JE-YYYYMMDD-NNN
    const today = new Date()
    const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
    const prefix = `JE-${ymd}-`
    const todays = await db.journalEntry.findMany({
      where: { entryNumber: { startsWith: prefix } },
      select: { entryNumber: true },
    })
    let maxSeq = 0
    for (const t of todays) {
      const m = t.entryNumber.match(/(\d+)$/)
      if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10))
    }
    const entryNumber = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`

    const result = await db.$transaction(async (tx) => {
      // Build the JSON-encoded lines payload
      const enrichedLines = lines.map(l => {
        const acc = accounts.find(a => a.id === l.accountId)!
        return {
          accountId: l.accountId,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          debit: l.debit,
          credit: l.credit,
          description: l.description,
        }
      })

      const entry = await tx.journalEntry.create({
        data: {
          entryNumber,
          reference,
          description,
          totalDebit,
          totalCredit,
          status: 'POSTED',
          lines: JSON.stringify(enrichedLines),
          postedById: user.id,
          postedByName: user.username,
        },
      })

      // Update account balances:
      // Assets/Expenses increase on debit
      // Liabilities/Equity/Revenue increase on credit
      for (const l of lines) {
        const acc = accounts.find(a => a.id === l.accountId)!
        const isDebitNormal = acc.type === 'ASSET' || acc.type === 'EXPENSE'
        const delta = isDebitNormal
          ? (l.debit - l.credit)
          : (l.credit - l.debit)
        await tx.account.update({
          where: { id: l.accountId },
          data: { currentBalance: { increment: delta } },
        })
      }

      return entry
    })

    return created(serializeEntry(result))
  } catch (e) {
    return mapErr(e)
  }
}
