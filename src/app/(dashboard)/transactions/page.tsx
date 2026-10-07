"use client";

// src/app/(dashboard)/transactions/page.tsx
// Transaction History — redesigned to match the Grox app's dark OKLCH theme.
import * as React from "react";
import { toast } from "sonner";
import {
  History, Search, Loader2, TrendingDown, TrendingUp,
  DollarSign, RotateCcw, X, ChevronLeft, ChevronRight, Download,
  Package,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { formatNGN, formatNGNCompact, formatNumber, formatDateTime } from "@/lib/constants";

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

const TYPE_BADGES: Record<string, string> = {
  sale: "bg-violet-500/15 text-violet-500 border-violet-500/30",
  return: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  "stock-in": "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  opening: "bg-muted text-muted-foreground border-border",
  movement: "bg-rose-500/15 text-rose-500 border-rose-500/30",
};

const PAGE_SIZE = 20;

export default function TransactionsPage() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [rows, setRows] = React.useState<TransactionRow[]>([]);
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [paymentFilter, setPaymentFilter] = React.useState("ALL");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [page, setPage] = React.useState(1);

  const fetchTransactions = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (paymentFilter !== "ALL") params.set("paymentMode", paymentFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const res = await fetch(`/api/transactions?${params}`);
      if (!res.ok) throw new Error("Failed to load transactions");
      const json = await res.json();
      setRows(json.data || []);
      setSummary(json.summary || null);
    } catch (e: any) {
      toast.error(e.message || "Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, paymentFilter, dateFrom, dateTo]);

  React.useEffect(() => { fetchTransactions(); }, [fetchTransactions]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageData = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function exportCSV() {
    const headers = ["Date", "Product", "Type", "Qty Sold", "Qty Returned", "Balance", "Payment"];
    const data = rows.map(r => [
      new Date(r.date).toISOString(),
      r.productName, r.type,
      r.quantitySold ?? "", r.quantityReturned ?? "",
      r.balanceAfterStock, r.paymentMode || "",
    ]);
    const csv = [headers, ...data].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${data.length} transaction(s)`);
  }

  return (
    <div className="min-h-screen bg-background bg-premium-radial">
      <div className="flex">
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          <Header onMenuClick={() => setMobileSidebarOpen(true)} />
          <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
            <div className="space-y-4">
              {/* Page header */}
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10">
                  <History className="h-4 w-4 text-violet-500" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">Transaction History</h2>
                  <p className="text-[11px] text-muted-foreground">Past sales, returns, stock-in, and stock movements</p>
                </div>
              </div>

              {/* Summary KPI cards */}
              {loading ? (
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
                </div>
              ) : summary ? (
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-violet-500 mb-1"><History className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Transactions</span></div>
                    <div className="text-xl font-bold truncate">{formatNumber(summary.total)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-emerald-500 mb-1"><TrendingUp className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Units Sold</span></div>
                    <div className="text-xl font-bold truncate text-emerald-500">{formatNumber(summary.totalSold)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-amber-500 mb-1"><RotateCcw className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Returned</span></div>
                    <div className="text-xl font-bold truncate text-amber-500">{formatNumber(summary.totalReturned)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-emerald-500 mb-1"><DollarSign className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Revenue</span></div>
                    <div className="text-xl font-bold truncate text-emerald-500">{formatNGNCompact(summary.revenue)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-rose-500 mb-1"><TrendingDown className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Refunds</span></div>
                    <div className="text-xl font-bold truncate text-rose-500">{formatNGNCompact(summary.refunds)}</div>
                  </CardContent></Card>
                </div>
              ) : null}

              {/* Filters */}
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
                    <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      <div className="lg:col-span-2">
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Search</Label>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Product name…" className="pl-8 h-9 text-sm" />
                        </div>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Type</Label>
                        <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
                          <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ALL">All</SelectItem>
                            <SelectItem value="sale">Sale</SelectItem>
                            <SelectItem value="return">Return</SelectItem>
                            <SelectItem value="stock-in">Stock In</SelectItem>
                            <SelectItem value="movement">Movement</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Payment</Label>
                        <Select value={paymentFilter} onValueChange={(v) => { setPaymentFilter(v); setPage(1); }}>
                          <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ALL">All</SelectItem>
                            <SelectItem value="Cash">Cash</SelectItem>
                            <SelectItem value="Card">Card</SelectItem>
                            <SelectItem value="Transfer">Transfer</SelectItem>
                            <SelectItem value="POS">POS</SelectItem>
                            <SelectItem value="Credit">Credit</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Date from</Label>
                        <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="h-9 text-sm" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={exportCSV} disabled={rows.length === 0}>
                        <Download className="h-3.5 w-3.5" /> Export
                      </Button>
                      <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => { setSearch(""); setTypeFilter("ALL"); setPaymentFilter("ALL"); setDateFrom(""); setDateTo(""); setPage(1); }}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {dateTo !== "" && (
                    <div className="mt-3">
                      <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Date to</Label>
                      <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="h-9 w-40 text-sm" />
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Transactions table */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <History className="h-4 w-4 text-primary" />
                      Transactions
                      <Badge variant="secondary" className="text-[10px] font-mono">{rows.length}</Badge>
                    </CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {loading ? (
                    <div className="space-y-2 p-4">{[...Array(10)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
                  ) : pageData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
                      <Package className="h-10 w-10 mb-2 opacity-40" />
                      No transactions match your filters.
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">#</TableHead>
                          <TableHead>Date</TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead className="text-right">Sold</TableHead>
                          <TableHead className="text-right">Ret.</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                          <TableHead className="hidden md:table-cell">Payment</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pageData.map((r, i) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * PAGE_SIZE + i + 1}</TableCell>
                            <TableCell className="text-xs">{formatDateTime(r.date)}</TableCell>
                            <TableCell>
                              <div className="text-sm font-medium">{r.productName}</div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[r.type] || ""}`}>
                                {r.type}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right text-sm text-emerald-500">{r.quantitySold ?? "—"}</TableCell>
                            <TableCell className="text-right text-sm text-amber-500">{r.quantityReturned ?? "—"}</TableCell>
                            <TableCell className="text-right text-sm font-mono">{r.balanceAfterStock}</TableCell>
                            <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{r.paymentMode || "—"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {rows.length > PAGE_SIZE && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
                      <div className="text-xs text-muted-foreground">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, rows.length)} of {rows.length}</div>
                      <div className="flex gap-1">
                        <Button variant="outline" size="icon" className="h-7 w-7" disabled={page === 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                        <div className="flex items-center px-2 text-xs">{page} / {totalPages}</div>
                        <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}><ChevronRight className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}