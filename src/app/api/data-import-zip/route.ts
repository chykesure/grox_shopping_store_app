// src/app/api/data-import-zip/route.ts
// Uses Prisma's createMany() instead of raw SQL — no more "Conversion failed" errors.
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import AdmZip from 'adm-zip'
import { scryptSync, randomBytes } from 'crypto'

// Map JSON filename → Prisma model accessor
const FILE_TO_MODEL: Record<string, string> = {
 // users: 'user',
  products: 'product',
  categories: 'category',
  suppliers: 'supplier',
  stockmovements: 'stockMovement',
  stocks: 'stock',
  productledgers: 'ledgerEntry',
  sales: 'sale',
  ledgers: 'ledgerEntry',
  returns: 'salesReturn',
  counters: 'counter',
}

// Map MongoDB field names → Prisma field names per table
const FIELD_MAPPINGS: Record<string, Record<string, string>> = {
  Counter: { _id: 'key' },
  stockmovements: { product: 'productId' },
  Product: { category: 'categoryId', wholesalePack: 'wholesalePackSize' },
  Stock: { product: 'productId' },
  LedgerEntry: { product: 'productId', supplier: 'supplierId' },
}

// Convert MongoDB value to plain JS value (Date objects, numbers, etc.)
function convertValue(v: any): any {
  if (v === null || v === undefined) return undefined
  if (typeof v !== 'object') return v
  if (v.$oid) return v.$oid
  if (v.$date !== undefined) {
    const dv = v.$date
    if (dv === null || dv === undefined) return undefined
    try {
      let d: Date
      if (typeof dv === 'number') d = new Date(dv)
      else if (typeof dv === 'string') {
        if (/^\d+$/.test(dv)) d = new Date(parseInt(dv, 10))
        else d = new Date(dv)
      } else if (typeof dv === 'object' && dv.$numberLong) d = new Date(parseInt(dv.$numberLong, 10))
      else if (typeof dv === 'object' && dv.$numberInt) d = new Date(parseInt(dv.$numberInt, 10))
      else return undefined
      if (isNaN(d.getTime())) return undefined
      return d
    } catch { return undefined }
  }
  if (v.$numberDecimal !== undefined) { const n = parseFloat(v.$numberDecimal); return isNaN(n) ? undefined : n }
  if (v.$numberLong !== undefined) { const n = parseInt(v.$numberLong, 10); return isNaN(n) ? undefined : n }
  if (v.$numberInt !== undefined) { const n = parseInt(v.$numberInt, 10); return isNaN(n) ? undefined : n }
  if (v.$numberDouble !== undefined) { const n = parseFloat(v.$numberDouble); return isNaN(n) ? undefined : n }
  if (Array.isArray(v)) return JSON.stringify(v.map(convertValue))
  return JSON.stringify(convertRecord(v, ''))
}

function convertRecord(record: any, tableName: string): any {
  const out: any = {}
  const fieldMap = FIELD_MAPPINGS[tableName] || {}
  for (const [k, v] of Object.entries(record)) {
    if (k === '__v') continue
    let newKey: string
    if (fieldMap[k]) newKey = fieldMap[k]
    else if (k === '_id') newKey = 'id'
    else newKey = k

    const kLower = k.toLowerCase()
    if (['passwordhash', 'password', 'hash', 'pwd'].includes(kLower)) {
      try {
        const salt = randomBytes(16).toString('hex')
        const hash = scryptSync('password123', salt, 64).toString('hex')
        out['passwordHash'] = `scrypt:${salt}:${hash}`
      } catch { }
      continue
    }
    const converted = convertValue(v)
    if (converted !== undefined) out[newKey] = converted
  }
  return out
}

function extractTableName(filename: string): string | null {
  const base = filename.split('/').pop() || filename
  const noExt = base.replace(/\.json$/i, '')
  const lastDot = noExt.lastIndexOf('.')
  return (lastDot > 0 ? noExt.substring(lastDot + 1) : noExt).toLowerCase()
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })
  if (!file.name.toLowerCase().endsWith('.zip')) {
    return NextResponse.json({ error: 'File must be a .zip' }, { status: 400 })
  }

  let entries: AdmZip.IZipEntry[]
  let zip: AdmZip
  try {
    const arrayBuffer = await file.arrayBuffer()
    zip = new AdmZip(Buffer.from(arrayBuffer))
    entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith('.json'))
  } catch (e: any) {
    return NextResponse.json({ error: `Failed to read ZIP: ${e.message}` }, { status: 500 })
  }

  if (entries.length === 0) {
    return NextResponse.json({ error: 'ZIP contains no .json files' }, { status: 400 })
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      const send = (data: any) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      try {
        send({ type: 'start', totalFiles: entries.length, fileNames: entries.map(e => e.entryName) })

        let fileIndex = 0
        const allResults: any[] = []

        for (const entry of entries) {
          fileIndex++
          const tableName = extractTableName(entry.entryName)
          const modelName = tableName ? FILE_TO_MODEL[tableName] : null

          if (!modelName) {
            send({ type: 'file_skip', file: entry.entryName, reason: `No mapping for "${tableName}"`, fileIndex, totalFiles: entries.length })
            allResults.push({ file: entry.entryName, table: tableName || '(unknown)', total: 0, imported: 0, skipped: 0, status: 'skipped', error: 'No mapping' })
            continue
          }

          // Map to Prisma model name (for field mappings)
          const prismaModelName = modelName.charAt(0).toUpperCase() + modelName.slice(1)

          send({ type: 'file_start', file: entry.entryName, table: prismaModelName, fileIndex, totalFiles: entries.length, overallPct: Math.round(((fileIndex - 1) / entries.length) * 100) })

          let records: any[]
          try {
            const content = entry.getData().toString('utf8')
            records = JSON.parse(content)
            if (!Array.isArray(records)) throw new Error('JSON is not an array')
          } catch (e: any) {
            send({ type: 'file_error', file: entry.entryName, error: e.message, fileIndex, totalFiles: entries.length })
            allResults.push({ file: entry.entryName, table: prismaModelName, total: 0, imported: 0, skipped: 0, status: 'error', error: e.message })
            continue
          }

          // Get the Prisma model accessor
          const model = (db as any)[modelName]
          if (!model) {
            send({ type: 'file_error', file: entry.entryName, error: `Model "${modelName}" not found in Prisma client`, fileIndex, totalFiles: entries.length })
            allResults.push({ file: entry.entryName, table: prismaModelName, total: records.length, imported: 0, skipped: records.length, status: 'error', error: 'Model not found' })
            continue
          }

          // Delete existing records using Prisma (safe)
          try {
            await model.deleteMany({})
          } catch (e: any) {
            // deleteMany failed (probably "Conversion failed" on bad data)
            // Use raw SQL DELETE — it doesn't need to read/convert data
            const SQLITE_TABLE: Record<string, string> = {
              user: 'User', product: 'Product', category: 'Category',
              stock: 'Stock', sale: 'Sale', salesReturn: 'SalesReturn',
              supplier: 'Supplier', counter: 'Counter',
              ledgerEntry: 'LedgerEntry', stockMovement: 'stockmovements',
            }
            const sqliteTable = SQLITE_TABLE[modelName] || prismaModelName
            try {
              await db.$executeRawUnsafe(`DELETE FROM "${sqliteTable}"`)
              console.log(`[data-import-zip] Deleted ${sqliteTable} via raw SQL`)
            } catch (e2: any) {
              console.log(`[data-import-zip] raw SQL delete also failed for ${sqliteTable}: ${e2.message}`)
            }
          }

          // Convert and insert using Prisma's createMany (batch)
          const BATCH_SIZE = 100
          let imported = 0
          let skipped = 0
          let firstError = ''

          for (let i = 0; i < records.length; i += BATCH_SIZE) {
            const batch = records.slice(i, i + BATCH_SIZE)
            const convertedBatch: any[] = []

            for (const r of batch) {
              try {
                const conv = convertRecord(r, prismaModelName)
                // Remove undefined values (Prisma doesn't like them)
                Object.keys(conv).forEach(k => {
                  if (conv[k] === undefined) delete conv[k]
                })
                if (Object.keys(conv).length > 0) {
                  convertedBatch.push(conv)
                } else {
                  skipped++
                }
              } catch {
                skipped++
              }
            }

            if (convertedBatch.length === 0) {
              const pct = Math.round(((i + batch.length) / records.length) * 100)
              send({ type: 'file_progress', file: entry.entryName, table: prismaModelName, current: i + batch.length, total: records.length, pct, imported, skipped, fileIndex, totalFiles: entries.length, overallPct: Math.round(((fileIndex - 1 + pct / 100) / entries.length) * 100) })
              continue
            }

            // Try batch create first
            try {
              const result = await model.createMany({
                data: convertedBatch,
                skipDuplicates: true,
              })
              imported += result.count
            } catch (e: any) {
              // Batch failed — fall back to individual creates
              if (!firstError) {
                firstError = `createMany failed: ${e.message}`
                console.log(`[data-import-zip] createMany failed for ${modelName}: ${e.message}`)
              }
              for (const record of convertedBatch) {
                try {
                  await model.create({ data: record })
                  imported++
                } catch (e2: any) {
                  if (!firstError) firstError = e2.message
                  skipped++
                }
              }
            }

            const pct = Math.round(((i + batch.length) / records.length) * 100)
            send({ type: 'file_progress', file: entry.entryName, table: prismaModelName, current: i + batch.length, total: records.length, pct, imported, skipped, fileIndex, totalFiles: entries.length, overallPct: Math.round(((fileIndex - 1 + pct / 100) / entries.length) * 100) })
          }

          send({ type: 'file_done', file: entry.entryName, table: prismaModelName, imported, skipped, total: records.length, fileIndex, totalFiles: entries.length, overallPct: Math.round((fileIndex / entries.length) * 100), firstError: firstError || undefined })
          allResults.push({ file: entry.entryName, table: prismaModelName, total: records.length, imported, skipped, status: 'success', error: firstError || undefined })
        }

        send({ type: 'done', results: allResults })
      } catch (e: any) {
        send({ type: 'error', error: e.message })
      } finally {
        controller.close()
      }
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}