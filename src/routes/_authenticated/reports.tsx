import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, CloudRain, Droplets, FlaskConical, Loader2, RefreshCw, Sparkles, Thermometer, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getFields } from "@/lib/farm.functions";
import { getWeeklyReport } from "@/lib/report.functions";
import { INDEX_LABELS, type IndexType } from "@/lib/crops";
import { formatHa } from "@/lib/geo";
import type { WeeklyReport } from "@/lib/report-types";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Weekly report — Industratum Global" },
      { name: "description", content: "Weekly field report: 7-day weather outlook, vegetation index movement, prioritised suggestions and AI agronomy advice." },
      { property: "og:title", content: "Weekly report — Industratum Global" },
      { property: "og:description", content: "One page per field per week: expected weather, indices, suggestions and AI advice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportsPage,
});

function priorityTone(priority: string) {
  const value = priority.toLowerCase();
  if (value.includes("high")) return "destructive" as const;
  if (value.includes("med")) return "default" as const;
  return "secondary" as const;
}

function dayLabel(date: string) {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function ReportsPage() {
  const fetchFields = useServerFn(getFields);
  const fetchReport = useServerFn(getWeeklyReport);
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const fields = fieldsQuery.data ?? [];
  const [fieldId, setFieldId] = useState<string>("");
  const [report, setReport] = useState<WeeklyReport | null>(null);

  useEffect(() => {
    if (!fieldId && fields.length > 0) setFieldId(fields[0].id);
  }, [fields, fieldId]);

  const generate = useMutation({
    mutationFn: (id: string) => fetchReport({ data: { fieldId: id } }) as Promise<WeeklyReport>,
    onSuccess: (data) => setReport(data),
    onError: (error: Error) => toast.error(error.message || "Could not build the report."),
  });

  const selectedField = useMemo(() => fields.find((f) => f.id === fieldId), [fields, fieldId]);

  return (
    <DashboardShell
      title="Weekly report"
      description="Expected weather, index movement, suggestions and AI advice for the week ahead"
      actions={
        <Button size="sm" disabled={!fieldId || generate.isPending} onClick={() => fieldId && generate.mutate(fieldId)}>
          {generate.isPending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
          {report ? "Regenerate" : "Generate report"}
        </Button>
      }
    >
      <div className="space-y-5">
        <Card className="surface-card border-0">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <p className="mb-1.5 text-xs text-muted-foreground">Field</p>
              {fieldsQuery.isLoading ? (
                <Skeleton className="h-10 w-full" />
              ) : fields.length === 0 ? (
                <p className="text-sm text-muted-foreground">Add a field with a boundary first — reports need a location.</p>
              ) : (
                <Select value={fieldId} onValueChange={(value) => { setFieldId(value); setReport(null); }}>
                  <SelectTrigger className="w-full sm:max-w-sm">
                    <SelectValue placeholder="Choose a field" />
                  </SelectTrigger>
                  <SelectContent>
                    {fields.map((field) => (
                      <SelectItem key={field.id} value={field.id}>
                        {field.name}
                        {field.crop_type ? ` — ${field.crop_type}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {selectedField && (
              <div className="text-xs text-muted-foreground">
                {formatHa(selectedField.area_ha)} · {selectedField.soil_type ?? "soil not set"}
              </div>
            )}
          </CardContent>
        </Card>

        {generate.isPending && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
        )}

        {!generate.isPending && !report && fields.length > 0 && (
          <Card className="surface-card border-0">
            <CardContent className="p-8 text-center">
              <Sparkles className="mx-auto size-7 text-muted-foreground" />
              <p className="mt-3 font-display text-lg font-semibold">No report yet for this week</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                Generate a report to get the 7-day weather outlook, how your indices moved since last week, prioritised field jobs and AI agronomy advice.
              </p>
              <Button className="mt-4" disabled={!fieldId} onClick={() => fieldId && generate.mutate(fieldId)}>
                Generate report
              </Button>
            </CardContent>
          </Card>
        )}

        {report && !generate.isPending && (
          <div className="space-y-5">
            <Card className="surface-card border-0">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <CalendarDays className="size-3.5" />
                  {report.weekStart} → {report.weekEnd}
                  <span>·</span>
                  <span>{report.field.name}</span>
                  <span>·</span>
                  <span>{report.field.cropType ?? "no crop set"}</span>
                  <span>·</span>
                  <span>growth {report.field.growthStagePct}%</span>
                </div>
                <h2 className="mt-2 font-display text-xl font-semibold">{report.advice.headline}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{report.advice.overview}</p>
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="surface-card border-0">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 font-display text-base">
                    <CloudRain className="size-4" /> Expected weather
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-5 pt-0">
                  <div className="flex flex-wrap gap-4 text-sm">
                    <span className="flex items-center gap-1.5">
                      <Thermometer className="size-4 text-muted-foreground" />
                      {report.weather.minTempC ?? "—"}° / {report.weather.maxTempC ?? "—"}°C
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Droplets className="size-4 text-muted-foreground" />
                      {report.weather.totalRainMm} mm rain this week
                    </span>
                  </div>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {report.weather.days.map((day) => (
                      <div key={day.date} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="text-muted-foreground">{dayLabel(day.date)}</span>
                        <span className="flex items-center gap-3">
                          <span>{day.tempMinC ?? "—"}° / {day.tempMaxC ?? "—"}°</span>
                          <span className="w-16 text-right text-muted-foreground">
                            {day.precipitationMm == null ? "—" : `${day.precipitationMm} mm`}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{report.advice.weather_outlook}</p>
                </CardContent>
              </Card>

              <Card className="surface-card border-0">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 font-display text-base">
                    <TrendingUp className="size-4" /> Indices vs last week
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-5 pt-0">
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {report.indices.map((index) => {
                      const change = index.changeVsLastWeek;
                      const up = (change ?? 0) >= 0;
                      return (
                        <div key={index.type} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span className="min-w-0 truncate text-muted-foreground">
                            {INDEX_LABELS[index.type as IndexType] ?? index.type}
                          </span>
                          <span className="flex shrink-0 items-center gap-3">
                            <span className="font-medium">{index.value.toFixed(2)}</span>
                            <span className={change == null ? "text-muted-foreground" : up ? "text-primary" : "text-destructive"}>
                              {change == null ? (
                                "—"
                              ) : (
                                <span className="flex items-center gap-1">
                                  {up ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                                  {up ? "+" : ""}
                                  {change.toFixed(2)}
                                </span>
                              )}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{report.advice.index_reading}</p>
                </CardContent>
              </Card>
            </div>

            <Card className="surface-card border-0">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 font-display text-base">
                  <Sparkles className="size-4" /> Suggestions for this week
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-5 pt-0">
                {report.advice.suggestions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No suggestions returned.</p>
                ) : (
                  report.advice.suggestions.map((item, i) => (
                    <div key={`${item.title}-${i}`} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{item.title}</p>
                        <Badge variant={priorityTone(item.priority)}>{item.priority}</Badge>
                        <span className="text-xs text-muted-foreground">{item.when}</span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="surface-card border-0">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 font-display text-base">
                    <Droplets className="size-4" /> Irrigation plan
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-0 text-sm leading-relaxed text-muted-foreground">
                  {report.advice.irrigation_plan || "—"}
                </CardContent>
              </Card>
              <Card className="surface-card border-0">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 font-display text-base">
                    <FlaskConical className="size-4" /> Fertilizer plan
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-0 text-sm leading-relaxed text-muted-foreground">
                  {report.advice.fertilizer_plan || "—"}
                </CardContent>
              </Card>
            </div>

            <Card className="surface-card border-0">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 font-display text-base">
                  <TriangleAlert className="size-4" /> Risks &amp; watchlist
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-5 pt-0">
                {report.advice.risks.map((risk, i) => (
                  <div key={`${risk.risk}-${i}`} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{risk.risk}</p>
                      <Badge variant="secondary">{risk.likelihood}</Badge>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{risk.action}</p>
                  </div>
                ))}
                {report.advice.watchlist && (
                  <p className="text-sm leading-relaxed text-muted-foreground">{report.advice.watchlist}</p>
                )}
              </CardContent>
            </Card>

            <p className="text-xs text-muted-foreground">
              Generated {new Date(report.generatedAt).toLocaleString()} · advisory only, always confirm with field scouting.
            </p>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
