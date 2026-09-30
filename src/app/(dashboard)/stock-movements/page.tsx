"use client";

// src/app/(dashboard)/stock-movements/page.tsx
import { useEffect, useState, useCallback } from "react";
import {
  Package,
  AlertTriangle,
  Plus,
  Search,
  Calendar,
  Loader2,
} from "lucide-react";

interface Product {
  id: string;
  name: string;
  sku: string;
  stockBalance?: number;
}

interface StockMovementRow {
  id: string;
  productId: string;
  type: string;
  quantity: number;
  reason: string;
  balanceAfter: number;
  recordedBy: string;
  reference?: string | null;
  createdAt: string;
  product?: { id: string; name: string; sku: string };
}

const COMMON_REASONS = [
  "Damaged Item",
  "Damaged Items",
  "Expired",
  "Tampered by Rat",
  "Leaked and got damaged",
  "Issued for mopping ground",
  "Officially used for cleaning",
  "Returned to supplier",
  "Other (specify in reference)",
];

export default function StockMovementsPage() {
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [productId, setProductId] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState(COMMON_REASONS[0]);
  const [reference, setReference] = useState("");
  const [movementType] = useState<"in" | "out" | "adjustment">("out");

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const fetchMovements = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (filterType) params.set("type", filterType);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const res = await fetch(`/api/stock-movements?${params}`);
      if (!res.ok) throw new Error("Failed to load movements");
      const json = await res.json();
      setMovements(json.data || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, filterType, dateFrom, dateTo]);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/products");
      if (!res.ok) return;
      const json = await res.json();
      const data = Array.isArray(json) ? json : json.data || [];
      setProducts(data);
    } catch (e) {}
  }, []);

  useEffect(() => {
    fetchMovements();
    fetchProducts();
  }, [fetchMovements, fetchProducts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || !quantity || !reason) {
      setError("Product, quantity, and reason are required");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/stock-movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          type: movementType,
          quantity: parseInt(quantity, 10),
          reason,
          reference: reference || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to record movement");
      setQuantity("");
      setReference("");
      setReason(COMMON_REASONS[0]);
      await fetchMovements();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            Stock Movement Ledger
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Record damaged, lost, or officially-issued items. Each entry is logged in
            the StockMovement table and reflected in the ProductLedger history.
          </p>
        </header>

        {error && (
          <div className="rounded-md border border-red-900 bg-red-950/50 text-red-200 p-3 text-sm">
            {error}
          </div>
        )}

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-5">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Plus className="w-5 h-5 text-emerald-400" />
            Record New Movement
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">Product</label>
              <input
                list="product-options"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                placeholder="Search product by name or SKU..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
                required
              />
              <datalist id="product-options">
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </datalist>
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Type to filter products..."
                className="w-full mt-1 bg-transparent border border-zinc-800 rounded px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Type</label>
              <select
                value={movementType}
                disabled
                className="w-full bg-zinc-900 border border-zinc-800 rounded px-3 py-2 text-sm opacity-70"
              >
                <option value="out">OUT (Damaged/Lost/Issued)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
                required
              >
                {COMMON_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                Reference (optional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="PO-123, Batch-456, etc."
                maxLength={100}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium flex items-center gap-2"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Record Movement
              </button>
            </div>
          </form>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                <Search className="w-3 h-3 inline mr-1" />
                Search reason / reference
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Type</label>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              >
                <option value="">All</option>
                <option value="in">IN</option>
                <option value="out">OUT</option>
                <option value="adjustment">ADJUSTMENT</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                <Calendar className="w-3 h-3 inline mr-1" />
                Date from
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Date to</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-zinc-800">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Package className="w-5 h-5 text-sky-400" />
              Movement History ({movements.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Date</th>
                  <th className="text-left px-4 py-2 font-medium">Product</th>
                  <th className="text-left px-4 py-2 font-medium">SKU</th>
                  <th className="text-left px-4 py-2 font-medium">Type</th>
                  <th className="text-right px-4 py-2 font-medium">Qty</th>
                  <th className="text-right px-4 py-2 font-medium">Balance After</th>
                  <th className="text-left px-4 py-2 font-medium">Reason</th>
                  <th className="text-left px-4 py-2 font-medium">Reference</th>
                  <th className="text-left px-4 py-2 font-medium">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                      Loading...
                    </td>
                  </tr>
                ) : movements.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id} className="hover:bg-zinc-800/40">
                      <td className="px-4 py-2 text-zinc-300">
                        {new Date(m.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2">{m.product?.name || "—"}</td>
                      <td className="px-4 py-2 text-zinc-400">{m.product?.sku || "—"}</td>
                      <td className="px-4 py-2">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${
                            m.type === "out"
                              ? "bg-red-950 text-red-300"
                              : m.type === "in"
                              ? "bg-emerald-950 text-emerald-300"
                              : "bg-amber-950 text-amber-300"
                          }`}
                        >
                          {m.type.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">{m.quantity}</td>
                      <td className="px-4 py-2 text-right font-mono">{m.balanceAfter}</td>
                      <td className="px-4 py-2">{m.reason}</td>
                      <td className="px-4 py-2 text-zinc-400">{m.reference || "—"}</td>
                      <td className="px-4 py-2 text-zinc-400">{m.recordedBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}