import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/lib/auth";
import { fetchTelemetry, fetchTelemetryPage } from "@/lib/queries";
import { THREAT_LEVELS, threatStyles, toCsv, localDate } from "@/lib/netrasense";

export const Route = createFileRoute("/_authenticated/logs")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Incident & Telemetry Logs — NetraSense" },
      {
        name: "description",
        content:
          "Search, filter and export every obstacle detection recorded by your assistive sensor.",
      },
      { property: "og:title", content: "Incident & Telemetry Logs — NetraSense" },
      {
        property: "og:description",
        content: "Full history of obstacle detections with CSV export.",
      },
    ],
  }),
  component: LogsPage,
});

const PAGE_SIZE_OPTIONS = ["10", "25", "50", "100"];

function LogsPage() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("all");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);

  // Paginated data for the table
  const pageQuery = useQuery({
    queryKey: ["telemetry-page", userId, page, pageSize, level, search.trim()],
    enabled: !!userId,
    queryFn: () => fetchTelemetryPage(page, pageSize, { level, search: search.trim() }),
  });

  // Full dataset for summary stats and CSV export
  const fullQuery = useQuery({
    queryKey: ["telemetry", userId, "all"],
    enabled: !!userId,
    queryFn: () => fetchTelemetry(500),
  });

  // Client-side filter on the current page
  const rows = useMemo(() => {
    const all = pageQuery.data?.rows ?? [];
    if (level === "all" && !search.trim()) return all;
    return all.filter(
      (r) =>
        (level === "all" || r.threat_level === level) &&
        r.detected_object.toLowerCase().includes(search.trim().toLowerCase()),
    );
  }, [pageQuery.data, level, search]);

  const totalCount = pageQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  function exportCsv() {
    // Export from full dataset (client-side filtered)
    const allData = fullQuery.data ?? [];
    const filtered = allData.filter(
      (r) =>
        (level === "all" || r.threat_level === level) &&
        r.detected_object.toLowerCase().includes(search.trim().toLowerCase()),
    );
    const blob = new Blob([toCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `netrasense-telemetry-${localDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Summary stats from full dataset
  const criticalCount = useMemo(
    () =>
      (fullQuery.data ?? []).filter(
        (r) => r.threat_level === "Collision" || r.threat_level === "Alarming",
      ).length,
    [fullQuery.data],
  );

  const avgDistance = useMemo(() => {
    const data = fullQuery.data ?? [];
    if (data.length === 0) return 0;
    const sum = data.reduce((acc, r) => acc + Number(r.distance_cm), 0);
    return Math.round(sum / data.length);
  }, [fullQuery.data]);

  const mostDetected = useMemo(() => {
    const data = fullQuery.data ?? [];
    if (data.length === 0) return "—";
    const counts: Record<string, number> = {};
    for (const r of data) {
      counts[r.detected_object] = (counts[r.detected_object] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
  }, [fullQuery.data]);

  const normalCount = useMemo(
    () => (fullQuery.data ?? []).filter((r) => r.threat_level === "Normal").length,
    [fullQuery.data],
  );

  return (
    <AppShell
      title="Incident & Telemetry Logs"
      description="Every reading recorded by your assistive sensor"
    >
      {/* Metrics Summary Row */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Total Records
          </p>
          <p className="mt-1 text-2xl font-black">{fullQuery.data?.length ?? 0}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            High Risk
          </p>
          <p className="mt-1 text-2xl font-black text-rose-500">{criticalCount}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Safe (Normal)
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-500">{normalCount}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Avg Proximity
          </p>
          <p className="mt-1 text-2xl font-black">
            {avgDistance} <span className="text-sm text-muted-foreground">cm</span>
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Most Detected
          </p>
          <p className="mt-1 text-lg font-black truncate">{mostDetected}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Detection Rate
          </p>
          <p className="mt-1 text-2xl font-black">
            {fullQuery.data?.length ? Math.round((criticalCount / fullQuery.data.length) * 100) : 0}
            <span className="text-sm text-muted-foreground">%</span>
          </p>
        </div>
      </div>

      <section aria-labelledby="filters-heading" className="surface-card mb-5 p-5">
        <h2 id="filters-heading" className="text-lg font-bold">
          Filter records
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_14rem_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="log-search">Search detected object</Label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="log-search"
                className="pl-9"
                placeholder="Stairs, vehicle, pole…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="log-level">Threat classification</Label>
            <Select
              value={level}
              onValueChange={(v) => {
                setLevel(v);
                setPage(0);
              }}
            >
              <SelectTrigger id="log-level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All levels</SelectItem>
                {THREAT_LEVELS.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={exportCsv} disabled={fullQuery.data?.length === 0}>
            <Download aria-hidden="true" className="size-4" />
            Export CSV
          </Button>
        </div>
      </section>

      <section aria-labelledby="table-heading" className="surface-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border p-5">
          <h2 id="table-heading" className="text-lg font-bold">
            {totalCount} record{totalCount === 1 ? "" : "s"}
          </h2>
          <div className="flex items-center gap-2">
            <Label htmlFor="page-size" className="text-xs text-muted-foreground whitespace-nowrap">
              Rows per page
            </Label>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                setPageSize(Number(v));
                setPage(0);
              }}
            >
              <SelectTrigger id="page-size" className="w-20 h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {pageQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 rounded-md" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No telemetry records match your filters yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <caption className="sr-only">Historical obstacle detection records</caption>
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Timestamp
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Detected Object
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Distance
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Threat Level
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Action Taken
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs text-muted-foreground tabular-nums">
                      {new Date(r.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="px-5 py-3 font-bold text-foreground">{r.detected_object}</td>
                    <td className="px-5 py-3 font-mono text-sm font-extrabold text-foreground tabular-nums">
                      {Math.round(Number(r.distance_cm))} cm
                      <span className="ml-1.5 text-xs text-muted-foreground font-normal">
                        ({(Number(r.distance_cm) / 100).toFixed(2)}m)
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-black uppercase tracking-wider border ${
                          r.threat_level === "Collision"
                            ? "bg-rose-500/20 text-rose-400 border-rose-500/30"
                            : r.threat_level === "Alarming"
                              ? "bg-orange-500/20 text-orange-400 border-orange-500/30"
                              : r.threat_level === "Warning"
                                ? "bg-amber-500/20 text-amber-400 border-amber-500/30"
                                : "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                        }`}
                      >
                        {r.threat_level}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">
                      {r.action_taken ?? "Logged"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {totalCount > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-xs text-muted-foreground">
              Page {page + 1} of {totalPages}
              {search.trim() || level !== "all" ? " (filtered)" : ""}
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage(0)}
                aria-label="First page"
              >
                <ChevronLeft className="size-3" />
                <ChevronLeft className="size-3 -ml-2" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3" />
                Prev
              </Button>

              {/* Page number buttons */}
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum: number;
                if (totalPages <= 5) {
                  pageNum = i;
                } else if (page < 3) {
                  pageNum = i;
                } else if (page >= totalPages - 2) {
                  pageNum = totalPages - 5 + i;
                } else {
                  pageNum = page - 2 + i;
                }
                return (
                  <Button
                    key={pageNum}
                    variant={pageNum === page ? "default" : "outline"}
                    size="sm"
                    className="w-9 px-0"
                    onClick={() => setPage(pageNum)}
                  >
                    {pageNum + 1}
                  </Button>
                );
              })}

              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                Next
                <ChevronRight className="size-3" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(totalPages - 1)}
                aria-label="Last page"
              >
                <ChevronRight className="size-3" />
                <ChevronRight className="size-3 -ml-2" />
              </Button>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
