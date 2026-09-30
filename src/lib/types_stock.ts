// src/lib/types_stock.ts
// Shared types for the new inventory modules

export type StockMovementType = "in" | "out" | "adjustment";

export interface StockMovement {
  id: string;
  productId: string;
  productName?: string;
  productSku?: string;
  type: StockMovementType;
  quantity: number;
  reason: string;
  balanceAfter: number;
  recordedBy: string;
  reference?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CurrentStockRow {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  category?: string;
  stockBalance: number;
  costPrice: number;
  sellingPrice: number;
  totalValue: number;
  location: string;
  status: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  minQty?: number;
  maxQty?: number;
}

export type TransactionType =
  | "stock-in"
  | "sale"
  | "opening"
  | "return"
  | "movement";

export interface TransactionRow {
  id: string;
  productId: string;
  productName: string;
  type: TransactionType;
  quantitySold?: number | null;
  quantityReturned?: number | null;
  quantityAdded?: number | null;
  balanceAfterStock: number;
  costPrice?: number | null;
  sellingPrice?: number | null;
  paymentMode?: string | null;
  referenceId?: string | null;
  date: string;
  createdAt: string;
}

export interface StockMovementCreateInput {
  productId: string;
  type: StockMovementType;
  quantity: number;
  reason: string;
  reference?: string;
}