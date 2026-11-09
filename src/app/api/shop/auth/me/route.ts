// GET /api/shop/auth/me — current customer
import { NextResponse } from 'next/server'
import { getCurrentCustomer } from '@/lib/shop-auth'

export async function GET() {
  const customer = await getCurrentCustomer()
  if (!customer) {
    return NextResponse.json({ data: null })
  }
  return NextResponse.json({ data: customer })
}