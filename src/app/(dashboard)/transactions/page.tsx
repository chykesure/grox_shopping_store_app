"use client";

// src/app/(dashboard)/transactions/page.tsx
import { useEffect, useState, useCallback } from "react";
import {
  History,
  Search,
  Calendar,
  Loader2,
  TrendingDown,
  TrendingUp,
  DollarSign,
  RotateCcw,
} from "lucide-react";

interface TransactionRow {
  id: string;
  productId: string;
  productName: string;
  type: string;
  quantitySold?: number | null;
  quantityReturned?: number | null;
  quantityAdded?: number | null;
  balanceAfterStock: number;
  costPrice?: number | null;
  sellingPrice?: number | null;
  paymentMode?: string | null;
  referenceId?: string | null;
  date: string;
}

interface Summary {
  total: number;
  totalSold: number;
  totalReturned: number;
  revenue: number;
  refunds: number;
}

const TYPE_COLORS: Record<string, string> = {
  sale: "bg-emerald-950 text-emerald-300",
  return: "bg-amber-950 text-amber-300",
  "stock-in": "bg-sky-950 text-sky-300",
  opening: "bg-zinc-700 text-zinc-200",
  movement: "bg-rose-950 text-rose-300",
};

export default function TransactionsPage() {
  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (typeFilter) params.set("type", typeFilter);
      if (paymentFilter) params.set("paymentMode", paymentFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const res = await fetch(`/api/transactions?${params}`);
      if (!res.ok) throw new Error("Failed to load transactions");
      const json = await res.json();
      setRows(json.data || []);
      setSummary(json.summary || null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, paymentFilter, dateFrom, dateTo]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <History className="w-6 h-6 text-violet-400" />
            Transaction History
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Past sales, returns, stock-in, and stock movements from the ProductLedger.
            Filter by type, payment mode, or date range to audit any period.
          </p>
        </header>

        {error && (
          <div className="rounded-md border border-red-900 bg-red-950/50 text-red-200 p-3 text-sm">
            {error}
          </div>
        )}

        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400 flex items-center gap-1">
                <History className="w-3 h-3" /> Total Transactions
              </p>
              <p className="text-2xl font-bold mt-1">{summary.total}</p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Units Sold
              </p>
              <p className="text-2xl font-bold mt-1 text-emerald-400">
                {summary.totalSold}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
              <p className="text-xs text-zinc-400 flex items-center gap-1">
                <RotateCcw className="w-3 h-3" /> Units Returned
              </p>
              <p className="text-2xl font-bold mt-1 text-amber-400">
                {summary.totalReturned}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-900 bg-emerald-950/30 p-4">
              <p className="text-xs text-emerald-400 flex items-center gap-1">
                <DollarSign className="w-3 h-3" /> Revenue
              </p>
              <p className="text-xl font-bold mt-1 text-emerald-300">
                ₦{summary.revenue.toFixed(2)}
              </p>
            </div>
            <div className="rounded-lg border border-amber-900 bg-amber-950/30 p-4">
              <p className="text-xs text-amber-400 flex items-center gap-1">
                <TrendingDown className="w-3 h-3" /> Refunds
              </p>
              <p className="text-xl font-bold mt-1 text-amber-300">
                ₦{summary.refunds.toFixed(2)}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                <Search className="w-3 h-3 inline mr-1" />
                Search product name
              </label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. Milo, BETA MALT"
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Type</label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              >
                <option value="">All</option>
                <option value="sale">Sale</option>
                <option value="return">Return</option>
                <option value="stock-in">Stock In</option>
                <option value="opening">Opening</option>
                <option value="movement">Movement</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Payment Mode</label>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm"
              >
                <option value="">All</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Transfer">Transfer</option>
                <option value="POS">POS</option>
                <option value="Credit">Credit</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  <Calendar className="w-3 h-3 inline" /> From
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">To</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Date</th>
                  <th className="text-left px-4 py-2 font-medium">Product</th>
                  <th className="text-left px-4 py-2 font-medium">Type</th>
                  <th className="text-right px-4 py-2 font-medium">Qty Sold</th>
                  <th className="text-right px-4 py-2 font-medium">Qty Ret.</th>
                  <th className="text-right px-4 py-2 font-medium">Bal. After</th>
                  <th className="text-right px-4 py-2 font-medium">Cost ₦</th>
                  <th className="text-right px-4 py-2 font-medium">Sell ₦</th>
                  <th className="text-left px-4 py-2 font-medium">Payment</th>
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
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                      No transactions match your filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-800/40">
                      <td className="px-4 py-2 text-zinc-300 whitespace-nowrap">
                        {new Date(r.date).toLocaleString()}
                      </td>
                      <td className="px-4 py-2">{r.productName}</td>
                      <td className="px-4 py-2">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${
                            TYPE_COLORS[r.type] || "bg-zinc-700 text-zinc-200"
                          }`}
                        >
                          {r.type}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">{r.quantitySold ?? "—"}</td>
                      <td className="px-4 py-2 text-right">
                        {r.quantityReturned ?? "—"}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {r.balanceAfterStock}
                      </td>
                      <td className="px-4 py-2 text-right text-zinc-400">
                        {r.costPrice != null ? r.costPrice.toFixed(2) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {r.sellingPrice != null ? r.sellingPrice.toFixed(2) : "—"}
                      </td>
                      <td className="px-4 py-2 text-zinc-400">
                        {r.paymentMode || "—"}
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