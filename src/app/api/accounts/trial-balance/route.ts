// GET /api/accounts/trial-balance
// Returns accounts grouped by type with debit/credit balances & totals.
// Accounting equation: Assets = Liabilities + Equity (checks via returned `balanced` flag).
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

export async function GET(_req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const accounts = await db.account.findMany({
      orderBy: [{ type: 'asc' }, { code: 'asc' }],
    })

    const TYPE_ORDER = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']
    const groups: Record<string, Array<{
      id: string
      code: string
      name: string
      debit: number
      credit: number
    }>> = {}
    for (const t of TYPE_ORDER) groups[t] = []

    let totalDebit = 0
    let totalCredit = 0
    let totalAssets = 0
    let totalLiabilities = 0
    let totalEquity = 0

    for (const a of accounts) {
      // Normal balance: Asset/Expense => debit; Liability/Equity/Revenue => credit
      const isDebitNormal = a.type === 'ASSET' || a.type === 'EXPENSE'
      const bal = a.currentBalance
      const debit = isDebitNormal && bal > 0 ? bal : (!isDebitNormal && bal < 0 ? -bal : 0)
      const credit = !isDebitNormal && bal > 0 ? bal : (isDebitNormal && bal < 0 ? -bal : 0)

      if (groups[a.type]) {
        groups[a.type].push({
          id: a.id,
          code: a.code,
          name: a.name,
          debit,
          credit,
        })
      }

      totalDebit += debit
      totalCredit += credit

      if (a.type === 'ASSET') totalAssets += bal
      if (a.type === 'LIABILITY') totalLiabilities += bal
      if (a.type === 'EQUITY') totalEquity += bal
    }

    const groupsOut = TYPE_ORDER.map(type => ({
      type,
      accounts: groups[type] || [],
      subtotalDebit: (groups[type] || []).reduce((s, x) => s + x.debit, 0),
      subtotalCredit: (groups[type] || []).reduce((s, x) => s + x.credit, 0),
    }))

    return ok({
      groups: groupsOut,
      totalDebit,
      totalCredit,
      balanced: Math.abs(totalDebit - totalCredit) < 0.01,
      accountingEquation: {
        assets: totalAssets,
        liabilities: totalLiabilities,
        equity: totalEquity,
        balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
      },
    })
  } catch (e) {
    return mapErr(e)
  }
}
