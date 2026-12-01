"use client";

// src/app/(dashboard)/stock-movements/page.tsx
// Stock Movement Ledger — record damaged/lost/issued items.
import * as React from "react";
import { toast } from "sonner";
import {
  Package, AlertTriangle, Plus, Search, Loader2,
  ArrowRightLeft, X, ChevronLeft, ChevronRight, Download,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { api } from "@/lib/fetcher";
import { formatDateTime } from "@/lib/constants";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";

interface Product {
  id: string;
  name: string;
  sku: string;
  stockBalance?: number;
  currentStock?: number;
}

interface StockMovementRow {
  id: string;
  productId: string;
  type: string;
  quantity: number;
  reason: string;
  category?: string;
  isWriteOff?: boolean;
  balanceAfter: number;
  recordedBy: string;
  reference?: string | null;
  createdAt: string;
  product?: { id: string; name: string; sku: string };
}

const COMMON_REASONS = [
  "Damaged Item",
  "Damaged Items",
  "Defective",
  "Spoilt",
  "Leaked and got damaged",
  "Leakage",
  "Expired",
  "Tampered by Rat",
  "Lost / Missing",
  "Issued for mopping ground",
  "Officially used for cleaning",
  "Returned to supplier",
  "Other (specify in reference)",
];

// Write-off category badges — derived from the movement reason by the API
const CATEGORY_BADGES: Record<string, string> = {
  DAMAGED: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  SPOILT: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  EXPIRED: "bg-orange-500/15 text-orange-600 border-orange-500/30",
  LEAKAGE: "bg-sky-500/15 text-sky-500 border-sky-500/30",
  DEFECTIVE: "bg-violet-500/15 text-violet-500 border-violet-500/30",
  LOST: "bg-red-600/15 text-red-600 border-red-600/30",
  ISSUED: "bg-slate-500/15 text-slate-500 border-slate-500/30",
  SUPPLIER: "bg-indigo-500/15 text-indigo-500 border-indigo-500/30",
  OTHER: "bg-muted text-muted-foreground border-border",
};

const TYPE_BADGES: Record<string, string> = {
  out: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  in: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  adjustment: "bg-amber-500/15 text-amber-500 border-amber-500/30",
};

// Mirror of the API's write-off categories (for client-side classification)
const WRITE_OFF_SET = new Set(["DAMAGED", "SPOILT", "EXPIRED", "LEAKAGE", "DEFECTIVE", "LOST"]);


export default function StockMovementsPage() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [movements, setMovements] = React.useState<StockMovementRow[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [pageSize, setPageSize] = React.useState(20);

  const [selectedProduct, setSelectedProduct] = React.useState<Product | null>(null);
  const [productSearch, setProductSearch] = React.useState("");
  const [showProductDropdown, setShowProductDropdown] = React.useState(false);
  const [quantity, setQuantity] = React.useState("");
  // Free-text reason — the user types their own wording; the quick-pick
  // chips below the input just fill it in for speed.
  const [reason, setReason] = React.useState("");
  const [reference, setReference] = React.useState("");

  const [search, setSearch] = React.useState("");
  const [filterType, setFilterType] = React.useState("ALL");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [page, setPage] = React.useState(1);

  const fetchMovements = React.useCallback(async () => {
    setLoading(true);
    try {
      const query: Record<string, string> = {};
      if (search) query.search = search;
      if (filterType === "damage") {
        query.category = "damage";
      } else if (filterType !== "ALL") {
        query.type = filterType;
      }
      if (dateFrom) query.dateFrom = dateFrom;
      if (dateTo) query.dateTo = dateTo;
      const res = await api.get<{ data: StockMovementRow[] } | StockMovementRow[]>("/api/stock-movements", { query });
      const data = Array.isArray(res) ? res : (res.data || []);
      setMovements(data);
    } catch (e: any) {
      toast.error(e.message || "Failed to load movements");
    } finally {
      setLoading(false);
    }
  }, [search, filterType, dateFrom, dateTo]);

  const fetchProducts = React.useCallback(async () => {
    try {
      const res = await api.get<Product[]>("/api/products");
      const data = Array.isArray(res) ? res : ((res as any)?.data || []);
      setProducts(data);
    } catch { }
  }, []);

  React.useEffect(() => {
    fetchMovements();
    fetchProducts();
  }, [fetchMovements, fetchProducts]);

  const filteredProducts = React.useMemo(() => {
    if (!productSearch.trim()) return products.slice(0, 8);
    const q = productSearch.toLowerCase();
    return products.filter(p => p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)).slice(0, 8);
  }, [products, productSearch]);

  function selectProduct(p: Product) {
    setSelectedProduct(p);
    setProductSearch(p.name);
    setShowProductDropdown(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) { toast.error("Please select a product"); return; }
    if (!quantity || parseInt(quantity, 10) <= 0) { toast.error("Quantity must be a positive number"); return; }
    if (!reason.trim()) { toast.error("Reason is required"); return; }
    setSubmitting(true);
    try {
      await api.post("/api/stock-movements", {
        productId: selectedProduct.id, type: "out",
        quantity: parseInt(quantity, 10), reason: reason.trim(), reference: reference || undefined,
      });
      toast.success("Movement recorded successfully");
      setSelectedProduct(null); setProductSearch(""); setQuantity(""); setReference(""); setReason("");
      await fetchMovements();
    } catch (e: any) {
      toast.error(e.message || "Failed to record movement");
    } finally {
      setSubmitting(false);
    }
  }

  const filtered = React.useMemo(() => {
    if (filterType === "ALL") return movements;
    if (filterType === "damage") return movements.filter(m => m.isWriteOff || (m.category && WRITE_OFF_SET.has(m.category)));
    const typeLower = filterType.toLowerCase();
    return movements.filter(m => (m.type || "").toLowerCase() === typeLower);
  }, [movements, filterType]);

  // Write-off summary for the current (filtered) selection
  const writeOffStats = React.useMemo(() => {
    const rows = filtered.filter(m => m.isWriteOff || (m.category && WRITE_OFF_SET.has(m.category)));
    const units = rows.reduce((a, m) => a + (m.quantity || 0), 0);
    return { entries: rows.length, units };
  }, [filtered]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize);

  function exportCSV() {
    const headers = ["Date", "Product", "SKU", "Type", "Qty", "Balance", "Reason", "Reference", "Recorded By"];
    const rows = filtered.map(m => [
      new Date(m.createdAt).toISOString(), m.product?.name || "", m.product?.sku || "",
      m.type, m.quantity, m.balanceAfter, m.reason, m.reference || "", m.recordedBy || "",
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `stock-movements-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} movement(s)`);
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
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">Stock Movements</h2>
                  <p className="text-[11px] text-muted-foreground">Record damaged, lost, or officially-issued items</p>
                </div>
              </div>

              {/* Record New Movement form */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2"><Plus className="h-4 w-4 text-emerald-500" />Record New Movement</CardTitle>
                  <CardDescription className="text-xs">Each entry updates stock balance and logs to the transaction history</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-1 relative">
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Product</Label>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input value={productSearch} onChange={(e) => { setProductSearch(e.target.value); setShowProductDropdown(true); setSelectedProduct(null); }} onFocus={() => setShowProductDropdown(true)} onBlur={() => setTimeout(() => setShowProductDropdown(false), 200)} placeholder="Search product by name or SKU…" className="pl-8 h-9 text-sm" required />
                          {selectedProduct && (<Badge variant="outline" className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/30">{selectedProduct.stockBalance ?? selectedProduct.currentStock ?? 0} in stock</Badge>)}
                        </div>
                        {showProductDropdown && filteredProducts.length > 0 && (
                          <div className="absolute top-full left-0 right-0 mt-1 z-30 rounded-md border border-border bg-popover shadow-md overflow-hidden max-h-64 overflow-y-auto">
                            {filteredProducts.map((p) => (
                              <button key={p.id} type="button" onMouseDown={(e) => { e.preventDefault(); selectProduct(p); }} className="w-full text-left px-3 py-2 text-sm hover:bg-accent flex items-center justify-between border-b border-border/30 last:border-0">
                                <div className="min-w-0"><div className="font-medium truncate">{p.name}</div><div className="text-[10px] text-muted-foreground font-mono">{p.sku}</div></div>
                                <Badge variant="outline" className="text-[10px] ml-2 shrink-0">{p.stockBalance ?? p.currentStock ?? 0} in stock</Badge>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Quantity</Label>
                        <Input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0" className="h-9 text-sm" required />
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Type</Label>
                        <Select value="out" disabled><SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="out">OUT (Damaged/Lost/Issued)</SelectItem></SelectContent></Select>
                      </div>
                      <div className="md:col-span-2">
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Reason — type your own, or tap a quick reason</Label>
                        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. 3 crates of Coke leaked in the store overnight" maxLength={200} className="h-9 text-sm" required />
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {COMMON_REASONS.map((r) => (
                            <button key={r} type="button" onClick={() => setReason(r)} className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${reason === r ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"}`}>{r}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Reference (optional)</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="PO-123, Batch-456, etc." maxLength={100} className="h-9 text-sm" />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={submitting || !selectedProduct} className="min-w-[160px]">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Record Movement</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              {/* Filters */}
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
                    <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Search</Label>
                        <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Reason / reference…" className="pl-8 h-9 text-sm" /></div>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Type</Label>
                        <Select value={filterType} onValueChange={(v) => { setFilterType(v); setPage(1); }}><SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">All types</SelectItem><SelectItem value="damage">Damaged / Write-offs</SelectItem><SelectItem value="in">Stock In</SelectItem><SelectItem value="out">Stock Out</SelectItem><SelectItem value="adjustment">Adjustment</SelectItem></SelectContent></Select>
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Date from</Label>
                        <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="h-9 text-sm" />
                      </div>
                      <div>
                        <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Date to</Label>
                        <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="h-9 text-sm" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={exportCSV} disabled={movements.length === 0}><Download className="h-3.5 w-3.5" /> Export</Button>
                      <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => { setSearch(""); setFilterType("ALL"); setDateFrom(""); setDateTo(""); setPage(1); }}><X className="h-3.5 w-3.5" /></Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Movement history table */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="text-base flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-primary" />Movement History<Badge variant="secondary" className="text-[10px] font-mono">{total}</Badge></CardTitle>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] bg-rose-500/10 text-rose-500 border-rose-500/30">{writeOffStats.entries} damaged/write-off entries</Badge>
                      <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">{writeOffStats.units} units lost to damage/spoilage</Badge>
                    </div>
                  </div>
                  <CardDescription className="text-xs">Defective, leakage and spoilt items with the reason for each movement</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {loading ? (
                    <div className="space-y-2 p-4">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
                  ) : pageData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground"><Package className="h-10 w-10 mb-2 opacity-40" />No stock movements recorded yet.</div>
                  ) : (
                    <Table>
                      <TableHeader><TableRow>
                        <TableHead className="w-12">#</TableHead><TableHead>Date &amp; Time</TableHead><TableHead>Product</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>Reason</TableHead><TableHead className="hidden md:table-cell">Reference</TableHead><TableHead className="hidden lg:table-cell">Recorded By</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>
                        {pageData.map((m, i) => (
                          <TableRow key={m.id}>
                            <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * pageSize + i + 1}</TableCell>
                            <TableCell className="text-xs">{formatDateTime(m.createdAt)}</TableCell>
                            <TableCell><div className="text-sm font-medium">{m.product?.name || "—"}</div><div className="text-[10px] text-muted-foreground font-mono">{m.product?.sku || ""}</div></TableCell>
                            <TableCell><Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[m.type] || ""}`}>{(m.type || "").toUpperCase()}</Badge></TableCell>
                            <TableCell className={`text-right text-sm font-medium ${m.type === 'out' ? 'text-rose-500' : 'text-emerald-500'}`}>{m.type === 'out' ? `-${m.quantity}` : `+${m.quantity}`}</TableCell>
                            <TableCell className="text-right text-sm font-mono">{m.balanceAfter}</TableCell>
                            <TableCell className="text-sm">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {m.category && (
                                  <Badge variant="outline" className={`text-[9px] px-1.5 py-0 shrink-0 ${CATEGORY_BADGES[m.category] || CATEGORY_BADGES.OTHER}`}>{m.category}</Badge>
                                )}
                                <span>{m.reason || "—"}</span>
                              </div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-xs font-mono text-muted-foreground">{m.reference || "—"}</TableCell>
                            <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{m.recordedBy}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {total > 0 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
                      <div className="flex items-center gap-3">
                        <div className="text-xs text-muted-foreground">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</div>
                        <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(parseInt(v, 10)); setPage(1); }}>
                          <SelectTrigger className="h-7 w-[80px] text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="10">10 / page</SelectItem>
                            <SelectItem value="20">20 / page</SelectItem>
                            <SelectItem value="50">50 / page</SelectItem>
                            <SelectItem value="100">100 / page</SelectItem>
                            <SelectItem value="200">200 / page</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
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