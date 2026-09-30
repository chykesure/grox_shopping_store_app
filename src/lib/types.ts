// Grox Supermarket — shared type definitions
// These mirror the Prisma schema but are safe to import on client too.

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'CASHIER'
export type Status = 'ACTIVE' | 'INACTIVE'

export type LedgerEntryType =
  | 'STOCK_IN' | 'STOCK_OUT' | 'SALE' | 'RETURN'
  | 'ADJUSTMENT' | 'STOCK_UPDATE' | 'STOCK_DELETED'

export type PaymentMode =
  | 'CASH' | 'MOBILE_MONEY' | 'BANK_TRANSFER'
  | 'POS' | 'CREDIT' | 'CARD' | 'STORE_CREDIT'

export type SaleStatus =
  | 'PENDING' | 'COMPLETED' | 'CANCELLED'
  | 'PARTIALLY_RETURNED' | 'FULLY_REFUNDED'

export type CustomerLedgerType =
  | 'OPENING' | 'SALE' | 'PAYMENT' | 'RETURN' | 'ADJUSTMENT' | 'CREDIT_NOTE'

export type SupplierLedgerType =
  | 'OPENING' | 'PURCHASE' | 'PAYMENT' | 'ADJUSTMENT'

export type PurchaseStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED'
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface SafeUser {
  id: string
  email: string
  username: string
  role: Role
  status: Status
  forcePasswordChange: boolean
  lastLogin: string | null
  createdAt: string
}

export interface SaleItem {
  productId: string
  productName: string
  sku: string
  quantity: number
  price: number           // unit price (retail) or per-piece wholesale
  subtotal: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number     // for wholesale
  sellingPricePerPiece?: number
}

export interface ReturnItem {
  productId: string
  productName: string
  sku: string
  quantity: number
  price: number
  subtotal: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
  sellingPricePerPiece?: number
}

export interface PurchaseItem {
  productId: string
  productName: string
  sku: string
  quantity: number
  costPrice: number
  subtotal: number
}

export interface CartItem {
  productId: string
  productName: string
  sku: string
  barcode?: string
  quantity: number
  price: number           // unit price
  subtotal: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
  sellingPricePerPiece?: number
  stockAvailable: number
}

export interface CustomerTier {
  name: string
  minPoints: number
  color: string
}

export const CUSTOMER_TIERS: CustomerTier[] = [
  { name: 'Bronze',   minPoints: 0,    color: 'oklch(0.65 0.15 50)' },
  { name: 'Silver',   minPoints: 200,  color: 'oklch(0.7 0.05 250)' },
  { name: 'Gold',     minPoints: 500,  color: 'oklch(0.75 0.18 85)' },
  { name: 'Platinum',  minPoints: 1000, color: 'oklch(0.7 0.2 295)' },
]
