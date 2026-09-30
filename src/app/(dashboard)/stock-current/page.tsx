"use client";

// src/app/(dashboard)/stock-current/page.tsx
import { useEffect, useState, useCallback } from "react";
import {
  Package,
  Search,
  FileSpreadsheet,
  FileText,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface StockRow {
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

interface Summary {
  totalProducts: number;
  totalUnits: number;
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export default function CurrentStockPage() {
  const [rows, setRows] = useState<StockRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStock = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/stock-current?${params}`);
      if (!res.ok) throw new Error("Failed to load stock");
      const json = await res.json();
      setRows(json.data || []);
      setSummary(json.summary || null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    fetchStock();
  }, [fetchStock]);

  const handleExport = async (format: "xlsx" | "pdf") => {
    setExporting(format);
    try {
      const res = await fetch(
        `/api/stock-current/export?format=${format}&search=${search}&status=${statusFilter}`
      );
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `current-stock.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Package className="w-6 h-6 text-sky-400" />
              Current Stock
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Live stock balance per product. Export to Excel or PDF for audits and reporting.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => handleExport("xlsx")}
              disabled={exporting !== null}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium"
            >
              {exporting === "xlsx" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              Excel
            </button>
            <button
              onClick={() => handleExport("pdf")}
              disabled={exporting !== null}
              className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium"
            >
              {exporting === "pdf" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              PDF
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-md border border-red-900 bg-red-950/50 text-red-200 p-3 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400">Total Products</p>
              <p className="text-2xl font-bold mt-1">{summary.totalProducts}</p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400">Total Units</p>
              <p className="text-2xl font-bold mt-1">{summary.totalUnits}</p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400">Total Value</p>
              <p className="text-2xl font-bold mt-1 text-emerald-400">
                ₦{summary.totalValue.toFixed(2)}
              </p>
            </div>
            <div className="rounded-lg border border-amber-900 bg-amber-950/30 p-4">
              <p className="text-xs text-amber-400">Low Stock</p>
              <p className="text-2xl font-bold mt-1 text-amber-300">
                {summary.lowStockCount}
              </p>
            </div>
            <div className="rounded-lg border border-red-900 bg-red-950/30 p-4">
              <p className="text-xs text-red-400">Out of Stock</p>
              <p className="text-2xl font-bold mt-1 text-red-300">
                {summary.outOfStockCount}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                <Search className="w-3 h-3 inline mr-1" />
                Search by name or SKU
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. Milo, 9501100003294"
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              >
                <option value="">All</option>
                <option value="IN_STOCK">In Stock</option>
                <option value="LOW_STOCK">Low Stock</option>
                <option value="OUT_OF_STOCK">Out of Stock</option>
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Product</th>
                  <th className="text-left px-4 py-2 font-medium">SKU</th>
                  <th className="text-left px-4 py-2 font-medium">Category</th>
                  <th className="text-right px-4 py-2 font-medium">Qty</th>
                  <th className="text-right px-4 py-2 font-medium">Cost ₦</th>
                  <th className="text-right px-4 py-2 font-medium">Sell ₦</th>
                  <th className="text-right px-4 py-2 font-medium">Total Value ₦</th>
                  <th className="text-left px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-zinc-500">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                      Loading...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-zinc-500">
                      No stock records found.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-800/40">
                      <td className="px-4 py-2">{r.productName}</td>
                      <td className="px-4 py-2 text-zinc-400 font-mono text-xs">{r.sku}</td>
                      <td className="px-4 py-2 text-zinc-400">{r.category || "—"}</td>
                      <td className="px-4 py-2 text-right font-mono">{r.stockBalance}</td>
                      <td className="px-4 py-2 text-right">{r.costPrice.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right">{r.sellingPrice.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right font-medium">
                        {r.totalValue.toFixed(2)}
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${
                            r.status === "IN_STOCK"
                              ? "bg-emerald-950 text-emerald-300"
                              : r.status === "LOW_STOCK"
                              ? "bg-amber-950 text-amber-300"
                              : "bg-red-950 text-red-300"
                          }`}
                        >
                          {r.status.replace("_", " ")}
                        </span>
                      </td>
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