import { db } from '@/lib/db'
import { ok, mapErr } from '@/lib/api'

export async function GET() {
  try {
    const categories = await db.category.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    })
    return ok(categories)
  } catch (e) {
    return mapErr(e)
  }
}