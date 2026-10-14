import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { IndexTrendChart } from "@/components/charts/IndexTrendChart";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getFields } from "@/lib/farm.functions";
import { getFieldIndexHistory, getLatestIndices } from "@/lib/agro.functions";
import { ndviHealth } from "@/lib/crops";
import { formatHa } from "@/lib/geo";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — Industratum Global" },
      { name: "description", content: "Compare vegetation index trends across fields and spot stress before it costs yield." },
      { property: "og:title", content: "Analytics — Industratum Global" },
      { property: "og:description", content: "Compare vegetation index trends across fields over the season." },
    ],
  }),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const fetchFields = useServerFn(getFields);
  const fetchLatest = useServerFn(getLatestIndices);
  const fetchHistory = useServerFn(getFieldIndexHistory);

  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const latestQuery = useQuery({ queryKey: ["latest-indices"], queryFn: () => fetchLatest() });
  const fields = fieldsQuery.data ?? [];
  const [selected, setSelected] = useState<string>("");
  const fieldId = selected || fields[0]?.id;

  const historyQuery = useQuery({
    queryKey: ["index-history", fieldId],
    queryFn: () => fetchHistory({ data: { fieldId: fieldId!, days: 180 } }),
    enabled: Boolean(fieldId),
  });

  const latest = latestQuery.data ?? [];
  const ndviValues = latest.map((row) => row.value);
  const avg = ndviValues.length ? ndviValues.reduce((a, b) => a + b, 0) / ndviValues.length : null;
  const best = latest.reduce<{ id: string; value: number } | null>(
    (acc, row) => (!acc || row.value > acc.value ? { id: row.field_id, value: row.value } : acc),
    null,
  );
  const worst = latest.reduce<{ id: string; value: number } | null>(
    (acc, row) => (!acc || row.value < acc.value ? { id: row.field_id, value: row.value } : acc),
    null,
  );
  const nameOf = (id?: string) => fields.find((field) => field.id === id)?.name ?? "—";
  const totalHa = fields.reduce((sum, field) => sum + Number(field.area_ha ?? 0), 0);

  return (
    <DashboardShell title="Analytics" description="Season-long index trends across the farm">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Farm avg NDVI" value={avg == null ? "—" : avg.toFixed(2)} hint={avg == null ? undefined : ndviHealth(avg).label} tone="crop" />
        <StatCard label="Strongest field" value={nameOf(best?.id)} hint={best ? `NDVI ${best.value.toFixed(2)}` : undefined} tone="success" />
        <StatCard label="Weakest field" value={nameOf(worst?.id)} hint={worst ? `NDVI ${worst.value.toFixed(2)}` : undefined} tone="warning" />
        <StatCard label="Monitored area" value={formatHa(totalHa)} />
      </div>

      <Card className="surface-card mt-5 border-0">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
          <CardTitle className="text-base">Index trends</CardTitle>
          <div className="w-52">
            <Select value={fieldId ?? ""} onValueChange={setSelected}>
              <SelectTrigger>
                <SelectValue placeholder="Select field" />
              </SelectTrigger>
              <SelectContent>
                {fields.map((field) => (
                  <SelectItem key={field.id} value={field.id}>
                    {field.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {historyQuery.isLoading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : (
            <IndexTrendChart rows={historyQuery.data ?? []} visible={["NDVI", "EVI", "SAVI", "NDRE", "GNDVI"]} height={320} />
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
