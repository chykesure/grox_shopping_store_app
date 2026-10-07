"use client";

// src/app/(dashboard)/stock-current/page.tsx
// Current Stock — live stock balance per product.
// Click any row to see the full movement history (stock-in, sold, damaged, returns).
import * as React from "react";
import { toast } from "sonner";
import {
  Package, Search, Loader2,
  AlertTriangle, Boxes, ChevronLeft, ChevronRight, X, Download,
  Wallet, Archive, ArrowRightLeft, Eye,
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
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { formatNGN, formatNGNCompact, formatNumber, formatDateTime } from "@/lib/constants";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";

interface StockRow {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  category?: string | null;
  categoryId?: string | null;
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

interface MovementRow {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: string;
  quantityIn: number;
  quantityOut: number;
  balanceAfter: number;
  costPrice: number;
  sellingPrice: number;
  referenceType: string;
  referenceNumber: string | null;
  note: string | null;
  recordedBy: string | null;
  recordedByName: string | null;
  createdAt: string;
}

const STATUS_BADGES: Record<string, string> = {
  IN_STOCK: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  LOW_STOCK: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  OUT_OF_STOCK: "bg-rose-500/15 text-rose-500 border-rose-500/30",
};

const TYPE_BADGES: Record<string, string> = {
  STOCK_IN: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  STOCK_OUT: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  SALE: "bg-violet-500/15 text-violet-500 border-violet-500/30",
  RETURN: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  ADJUSTMENT: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  movement: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  "stock-in": "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  "stock-out": "bg-rose-500/15 text-rose-500 border-rose-500/30",
  in: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  out: "bg-rose-500/15 text-rose-500 border-rose-500/30",
};

const PAGE_SIZE = 20;

export default function CurrentStockPage() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [rows, setRows] = React.useState<StockRow[]>([]);
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [page, setPage] = React.useState(1);

  const [selected, setSelected] = React.useState<StockRow | null>(null);
  const [history, setHistory] = React.useState<MovementRow[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);

  const fetchStock = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/stock-current?${params}`);
      if (!res.ok) throw new Error("Failed to load stock");
      const json = await res.json();
      setRows(json.data || []);
      setSummary(json.summary || null);
    } catch (e: any) {
      toast.error(e.message || "Failed to load stock");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  React.useEffect(() => { fetchStock(); }, [fetchStock]);

  const fetchHistory = React.useCallback(async (productId: string) => {
    setHistoryLoading(true);
    setHistory([]);
    try {
      const res = await fetch(`/api/stock-movements?productId=${productId}`);
      if (!res.ok) throw new Error("Failed to load history");
      const json = await res.json();
      let data: MovementRow[] = [];
      if (Array.isArray(json)) data = json;
      else if (json && Array.isArray(json.data)) data = json.data;
      else if (json && Array.isArray(json.items)) data = json.items;
      setHistory(data);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  function handleRowClick(row: StockRow) {
    setSelected(row);
    fetchHistory(row.productId);
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageData = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const drawerStats = React.useMemo(() => {
    if (!Array.isArray(history) || history.length === 0) return { stockIn: 0, stockOut: 0, sold: 0, returns: 0, adjustments: 0, movements: 0 };
    const stats = { stockIn: 0, stockOut: 0, sold: 0, returns: 0, adjustments: 0, movements: 0 };
    for (const m of history) {
      const t = (m.type || "").toUpperCase();
      if (t === "STOCK_IN" || t === "IN") { stats.stockIn += m.quantityIn; stats.movements++; }
      else if (t === "STOCK_OUT" || t === "OUT") { stats.stockOut += m.quantityOut; stats.movements++; }
      else if (t === "SALE") { stats.sold += m.quantityOut; stats.movements++; }
      else if (t === "RETURN") { stats.returns += m.quantityIn; stats.movements++; }
      else if (t === "ADJUSTMENT") { stats.adjustments++; stats.movements++; }
      else { stats.movements++; }
    }
    return stats;
  }, [history]);

  function exportCSV() {
    const headers = ["Product", "Category", "Qty"];
    const data = rows.map(r => [r.productName, r.category || "", r.stockBalance]);
    const csv = [headers, ...data].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `current-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${data.length} row(s) to CSV`);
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
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                  <Boxes className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">Current Stock</h2>
                  <p className="text-[11px] text-muted-foreground">Live stock balance per product · click any row for history</p>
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
                    <div className="flex items-center gap-2 text-violet-500 mb-1"><Package className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Products</span></div>
                    <div className="text-xl font-bold truncate">{formatNumber(summary.totalProducts)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-blue-500 mb-1"><Archive className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Total Units</span></div>
                    <div className="text-xl font-bold truncate">{formatNumber(summary.totalUnits)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-emerald-500 mb-1"><Wallet className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Total Value</span></div>
                    <div className="text-xl font-bold truncate text-emerald-500">{formatNGNCompact(summary.totalValue)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-amber-500 mb-1"><AlertTriangle className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Low Stock</span></div>
                    <div className="text-xl font-bold truncate text-amber-500">{formatNumber(summary.lowStockCount)}</div>
                  </CardContent></Card>
                  <Card><CardContent className="p-4">
                    <div className="flex items-center gap-2 text-rose-500 mb-1"><AlertTriangle className="h-4 w-4" /><span className="text-[10px] uppercase tracking-wider">Out of Stock</span></div>
                    <div className="text-xl font-bold truncate text-rose-500">{formatNumber(summary.outOfStockCount)}</div>
                  </CardContent></Card>
                </div>
              ) : null}

              {/* Filters */}
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
                    <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="lg:col-span-2">
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Search</Label>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Product name or SKU…" className="pl-8 h-9 text-sm" />
                        </div>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Status</Label>
                        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                          <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ALL">All</SelectItem>
                            <SelectItem value="IN_STOCK">In Stock</SelectItem>
                            <SelectItem value="LOW_STOCK">Low Stock</SelectItem>
                            <SelectItem value="OUT_OF_STOCK">Out of Stock</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => { setSearch(""); setStatusFilter("ALL"); setPage(1); }}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Stock table */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Boxes className="h-4 w-4 text-primary" />
                      Stock List
                      <Badge variant="secondary" className="text-[10px] font-mono">{rows.length}</Badge>
                    </CardTitle>
                    <Button variant="outline" size="sm" onClick={exportCSV} disabled={rows.length === 0}>
                      <Download className="h-3.5 w-3.5" /> CSV
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {loading ? (
                    <div className="space-y-2 p-4">{[...Array(10)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
                  ) : pageData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
                      <Package className="h-10 w-10 mb-2 opacity-40" />
                      No stock records found.
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">#</TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead className="hidden md:table-cell">Category</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">History</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pageData.map((r, i) => (
                          <TableRow key={r.id} className={`cursor-pointer hover:bg-accent/40 transition-colors ${r.status === "LOW_STOCK" ? "bg-amber-500/5" : r.status === "OUT_OF_STOCK" ? "bg-rose-500/5" : ""}`} onClick={() => handleRowClick(r)}>
                            <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * PAGE_SIZE + i + 1}</TableCell>
                            <TableCell>
                              <div className="text-sm font-medium">{r.productName}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{r.sku}</div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{r.category || "—"}</TableCell>
                            <TableCell className="text-right text-sm font-mono font-medium">{r.stockBalance}</TableCell>
                            <TableCell><Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[r.status] || ""}`}>{r.status.replace(/_/g, " ")}</Badge></TableCell>
                            <TableCell className="text-right"><Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); handleRowClick(r); }}><Eye className="h-3.5 w-3.5" /></Button></TableCell>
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

              {/* History Drawer */}
              <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
                <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
                  {selected && (
                    <>
                      <SheetHeader>
                        <SheetTitle className="flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-primary" />{selected.productName}</SheetTitle>
                        <SheetDescription>{selected.sku} · {selected.stockBalance} in stock · {formatNGN(selected.sellingPrice)}</SheetDescription>
                      </SheetHeader>
                      <div className="px-4 pb-6 space-y-4">
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/20 p-2.5"><div className="text-[10px] uppercase text-emerald-500">Stock In</div><div className="font-bold text-emerald-500 text-lg">+{drawerStats.stockIn}</div></div>
                          <div className="rounded-md bg-violet-500/10 border border-violet-500/20 p-2.5"><div className="text-[10px] uppercase text-violet-500">Sold</div><div className="font-bold text-violet-500 text-lg">-{drawerStats.sold}</div></div>
                          <div className="rounded-md bg-rose-500/10 border border-rose-500/20 p-2.5"><div className="text-[10px] uppercase text-rose-500">Damaged/Out</div><div className="font-bold text-rose-500 text-lg">-{drawerStats.stockOut}</div></div>
                          <div className="rounded-md bg-blue-500/10 border border-blue-500/20 p-2.5"><div className="text-[10px] uppercase text-blue-500">Returns</div><div className="font-bold text-blue-500 text-lg">+{drawerStats.returns}</div></div>
                          <div className="rounded-md bg-amber-500/10 border border-amber-500/20 p-2.5"><div className="text-[10px] uppercase text-amber-500">Adjustments</div><div className="font-bold text-amber-500 text-lg">{drawerStats.adjustments}</div></div>
                          <div className="rounded-md bg-muted/40 border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground">Total</div><div className="font-bold text-lg">{drawerStats.movements}</div></div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Movement History ({history.length})</div>
                          {historyLoading ? (
                            <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 rounded-md" />)}</div>
                          ) : history.length === 0 ? (
                            <div className="text-center py-8 text-sm text-muted-foreground"><Package className="h-10 w-10 mb-2 opacity-40 mx-auto" />No movement history found.</div>
                          ) : (
                            <div className="rounded-md border border-border/40 overflow-hidden">
                              <Table>
                                <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">Bal</TableHead><TableHead className="hidden md:table-cell">Ref</TableHead></TableRow></TableHeader>
                                <TableBody>
                                  {Array.isArray(history) ? history.slice(0, 100).map((m) => (
                                    <TableRow key={m.id}>
                                      <TableCell className="text-xs">{formatDateTime(m.createdAt)}</TableCell>
                                      <TableCell><Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[(m.type || "").toLowerCase()] || TYPE_BADGES[m.type] || ""}`}>{(m.type || "").replace(/_/g, " ")}</Badge></TableCell>
                                      <TableCell className="text-right text-xs text-emerald-500">{m.quantityIn > 0 ? `+${m.quantityIn}` : ""}</TableCell>
                                      <TableCell className="text-right text-xs text-rose-500">{m.quantityOut > 0 ? `-${m.quantityOut}` : ""}</TableCell>
                                      <TableCell className="text-right text-xs font-mono font-medium">{m.balanceAfter}</TableCell>
                                      <TableCell className="hidden md:table-cell text-xs font-mono text-muted-foreground">{m.referenceNumber || m.referenceType || "—"}</TableCell>
                                    </TableRow>
                                  )) : null}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </div>
                        <div className="rounded-md bg-muted/40 p-3 text-xs space-y-1">
                          <div className="flex justify-between"><span className="text-muted-foreground">SKU</span><span className="font-mono">{selected.sku}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Category</span><span>{selected.category || "—"}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Cost Price</span><span className="text-rose-500">{formatNGN(selected.costPrice)}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Selling Price</span><span className="text-emerald-500">{formatNGN(selected.sellingPrice)}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Current Balance</span><span className="font-bold">{selected.stockBalance}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Total Value</span><span className="font-bold text-primary">{formatNGN(selected.totalValue)}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Location</span><span>{selected.location}</span></div>
                        </div>
                      </div>
                    </>
                  )}
                </SheetContent>
              </Sheet>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}