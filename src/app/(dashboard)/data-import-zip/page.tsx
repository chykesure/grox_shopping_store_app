"use client";

// src/app/(dashboard)/data-import-zip/page.tsx
// ZIP import with live progress bar.
import { useState, useCallback } from "react";
import {
    Database, Upload, FileArchive, Loader2, AlertCircle,
    CheckCircle2, XCircle,
} from "lucide-react";

interface ImportResult {
    file: string;
    table: string;
    total: number;
    imported: number;
    skipped: number;
    status: string;
    error?: string;
}

interface Progress {
    file: string;
    table: string;
    current: number;
    total: number;
    pct: number;
    imported: number;
    skipped: number;
    fileIndex: number;
    totalFiles: number;
    overallPct: number;
}

export default function DataImportZipPage() {
    const [file, setFile] = useState<File | null>(null);
    const [results, setResults] = useState<ImportResult[] | null>(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState<Progress | null>(null);

    const handleUpload = useCallback(async () => {
        if (!file) {
            setError("Please select a ZIP file first");
            return;
        }
        setUploading(true);
        setError(null);
        setResults(null);
        setProgress(null);

        try {
            const formData = new FormData();
            formData.append("file", file);
            const res = await fetch("/api/data-import-zip", {
                method: "POST",
                body: formData,
            });

            if (!res.ok) {
                const json = await res.json().catch(() => ({}));
                throw new Error(json.error || `HTTP ${res.status}`);
            }

            const reader = res.body?.getReader();
            if (!reader) throw new Error("No response stream");

            const decoder = new TextDecoder();
            let buffer = "";
            const allResults: ImportResult[] = [];

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });

                // Process complete SSE events (separated by \n\n)
                const events = buffer.split("\n\n");
                buffer = events.pop() || "";

                for (const evt of events) {
                    const lines = evt.split("\n");
                    for (const line of lines) {
                        if (!line.startsWith("data: ")) continue;
                        let data: any;
                        try {
                            data = JSON.parse(line.slice(6));
                        } catch {
                            continue;
                        }

                        switch (data.type) {
                            case "file_start":
                                setProgress({
                                    file: data.file,
                                    table: data.table,
                                    current: 0,
                                    total: 0,
                                    pct: 0,
                                    imported: 0,
                                    skipped: 0,
                                    fileIndex: data.fileIndex,
                                    totalFiles: data.totalFiles,
                                    overallPct: data.overallPct,
                                });
                                break;
                            case "file_progress":
                                setProgress({
                                    file: data.file,
                                    table: data.table,
                                    current: data.current,
                                    total: data.total,
                                    pct: data.pct,
                                    imported: data.imported ?? 0,
                                    skipped: data.skipped ?? 0,
                                    fileIndex: data.fileIndex,
                                    totalFiles: data.totalFiles,
                                    overallPct: data.overallPct,
                                });
                                break;
                            case "file_done":
                                allResults.push({
                                    file: data.file,
                                    table: data.table,
                                    total: data.total,
                                    imported: data.imported,
                                    skipped: data.skipped,
                                    status: "success",
                                    error: data.firstError,  // ← ADD THIS LINE
                                });
                                setProgress((p) => p ? { ...p, overallPct: data.overallPct } : p);
                                break;
                            case "file_error":
                                allResults.push({
                                    file: data.file,
                                    table: data.table || "",
                                    total: 0, imported: 0, skipped: 0,
                                    status: "error", error: data.error,
                                });
                                break;
                            case "file_skip":
                                allResults.push({
                                    file: data.file, table: "",
                                    total: 0, imported: 0, skipped: 0,
                                    status: "skipped", error: data.reason,
                                });
                                break;
                            case "done":
                                setResults(data.results || allResults);
                                setProgress(null);
                                break;
                            case "error":
                                setError(data.error);
                                break;
                        }
                    }
                }
            }
        } catch (e: any) {
            setError(e.message);
        } finally {
            setUploading(false);
        }
    }, [file]);

    const totals = results?.reduce(
        (acc, r) => {
            acc.totalRecords += r.total;
            acc.imported += r.imported;
            acc.skipped += r.skipped;
            return acc;
        },
        { totalRecords: 0, imported: 0, skipped: 0 }
    ) ?? { totalRecords: 0, imported: 0, skipped: 0 };

    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
            <div className="max-w-5xl mx-auto space-y-6">
                <header>
                    <h1 className="text-2xl font-bold flex items-center gap-2">
                        <Database className="w-6 h-6 text-sky-400" />
                        Bulk Data Import (ZIP)
                    </h1>
                    <p className="text-zinc-400 text-sm mt-1">
                        Upload a ZIP of JSON exports. Multi-row batch inserts + transaction
                        for 10-100x faster imports. Live progress shown below.
                    </p>
                </header>

                {error && (
                    <div className="rounded-md border border-red-900 bg-red-950/50 text-red-200 p-3 text-sm flex items-center gap-2">
                        <AlertCircle className="w-4 h-4" />
                        {error}
                    </div>
                )}

                <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-6">
                    <label className="block text-sm font-medium mb-3 flex items-center gap-2">
                        <FileArchive className="w-4 h-4 text-amber-400" />
                        Select ZIP file
                    </label>
                    <input
                        type="file"
                        accept=".zip"
                        onChange={(e) => setFile(e.target.files?.[0] || null)}
                        className="block w-full text-sm text-zinc-300 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-brand-gradient file:text-white file:font-medium file:cursor-pointer hover:file:opacity-90"
                    />
                    {file && (
                        <p className="text-xs text-zinc-500 mt-2">
                            Selected: {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                        </p>
                    )}
                    <div className="mt-4 flex justify-end">
                        <button
                            onClick={handleUpload}
                            disabled={!file || uploading}
                            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium"
                        >
                            {uploading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Upload className="w-4 h-4" />
                            )}
                            {uploading ? "Importing..." : "Import ZIP"}
                        </button>
                    </div>
                </div>

                {/* Live progress bar */}
                {progress && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium">
                                    File {progress.fileIndex} of {progress.totalFiles}: {progress.table}
                                </p>
                                <p className="text-xs text-zinc-500 font-mono mt-1">{progress.file}</p>
                            </div>
                            <div className="text-right">
                                <p className="text-2xl font-bold">{progress.overallPct}%</p>
                                <p className="text-xs text-zinc-500">overall</p>
                            </div>
                        </div>

                        {/* Overall progress bar */}
                        <div className="w-full bg-zinc-800 rounded-full h-3 overflow-hidden">
                            <div
                                className="bg-brand-gradient h-full rounded-full transition-all duration-300"
                                style={{ width: `${progress.overallPct}%` }}
                            />
                        </div>

                        {/* Current file progress */}
                        <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-zinc-400">Current file</span>
                                <span className="text-zinc-300">
                                    {progress.current.toLocaleString()} / {progress.total.toLocaleString()} ({progress.pct}%)
                                </span>
                            </div>
                            <div className="w-full bg-zinc-800 rounded-full h-2 overflow-hidden">
                                <div
                                    className="bg-sky-500 h-full rounded-full transition-all duration-300"
                                    style={{ width: `${progress.pct}%` }}
                                />
                            </div>
                        </div>

                        {/* Running totals */}
                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div className="rounded-md border border-emerald-900 bg-emerald-950/30 p-3">
                                <p className="text-xs text-emerald-400">Imported so far</p>
                                <p className="text-lg font-bold text-emerald-300">
                                    {progress.imported.toLocaleString()}
                                </p>
                            </div>
                            <div className="rounded-md border border-amber-900 bg-amber-950/30 p-3">
                                <p className="text-xs text-amber-400">Skipped so far</p>
                                <p className="text-lg font-bold text-amber-300">
                                    {progress.skipped.toLocaleString()}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Final results */}
                {results && results.length > 0 && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                                <p className="text-xs text-zinc-400">Total Records</p>
                                <p className="text-2xl font-bold mt-1">
                                    {totals.totalRecords.toLocaleString()}
                                </p>
                            </div>
                            <div className="rounded-lg border border-emerald-900 bg-emerald-950/30 p-4">
                                <p className="text-xs text-emerald-400">Imported</p>
                                <p className="text-2xl font-bold mt-1 text-emerald-300">
                                    {totals.imported.toLocaleString()}
                                </p>
                            </div>
                            <div className="rounded-lg border border-amber-900 bg-amber-950/30 p-4">
                                <p className="text-xs text-amber-400">Skipped</p>
                                <p className="text-2xl font-bold mt-1 text-amber-300">
                                    {totals.skipped.toLocaleString()}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden">
                            <div className="px-4 py-3 border-b border-zinc-800">
                                <h2 className="text-lg font-semibold">Import Results per File</h2>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-zinc-900 text-zinc-400">
                                        <tr>
                                            <th className="text-left px-4 py-2 font-medium">File</th>
                                            <th className="text-left px-4 py-2 font-medium">Table</th>
                                            <th className="text-right px-4 py-2 font-medium">Total</th>
                                            <th className="text-right px-4 py-2 font-medium">Imported</th>
                                            <th className="text-right px-4 py-2 font-medium">Skipped</th>
                                            <th className="text-left px-4 py-2 font-medium">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-800">
                                        {results.map((r, i) => (
                                            <tr key={i} className="hover:bg-zinc-800/40">
                                                <td className="px-4 py-2 font-mono text-xs">{r.file}</td>
                                                <td className="px-4 py-2">{r.table}</td>
                                                <td className="px-4 py-2 text-right">{r.total.toLocaleString()}</td>
                                                <td className="px-4 py-2 text-right text-emerald-300">
                                                    {r.imported.toLocaleString()}
                                                </td>
                                                <td className="px-4 py-2 text-right text-amber-300">
                                                    {r.skipped.toLocaleString()}
                                                </td>
                                                <td className="px-4 py-2">
                                                    {r.status === "success" ? (
                                                        <span className="flex items-center gap-1 text-emerald-300">
                                                            <CheckCircle2 className="w-4 h-4" /> Success
                                                        </span>
                                                    ) : r.status === "skipped" ? (
                                                        <span className="flex items-center gap-1 text-zinc-400">
                                                            <XCircle className="w-4 h-4" /> Skipped
                                                        </span>
                                                    ) : (
                                                        <span className="flex items-center gap-1 text-red-300">
                                                            <AlertCircle className="w-4 h-4" />
                                                            {r.error || "Error"}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}