import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, RefreshCw, Sprout, Ruler, Activity, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { StatCard } from "@/components/dashboard/StatCard";
import { WeatherPanel } from "@/components/weather/WeatherPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getFields } from "@/lib/farm.functions";
import { getLatestIndices, getWeatherForField, refreshAllFieldIndices } from "@/lib/agro.functions";
import { ndviHealth } from "@/lib/crops";
import { formatHa } from "@/lib/geo";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Farm dashboard — Industratum Global" },
      { name: "description", content: "Live overview of field health, acreage, vegetation indices and weather across your farm." },
      { property: "og:title", content: "Farm dashboard — Industratum Global" },
      { property: "og:description", content: "Live overview of field health, acreage and weather across your farm." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fetchFields = useServerFn(getFields);
  const fetchLatest = useServerFn(getLatestIndices);
  const fetchWeather = useServerFn(getWeatherForField);
  const refreshIndices = useServerFn(refreshAllFieldIndices);

  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const latestQuery = useQuery({ queryKey: ["latest-indices"], queryFn: () => fetchLatest() });

  const fields = fieldsQuery.data ?? [];
  const latest = latestQuery.data ?? [];
  const ndviByField = new Map(latest.map((row) => [row.field_id, row.value]));
  const primaryField = fields[0];

  const weatherQuery = useQuery({
    queryKey: ["weather", primaryField?.id],
    queryFn: () => fetchWeather({ data: { fieldId: primaryField!.id } }),
    enabled: Boolean(primaryField?.id),
    retry: false,
  });

  const totalHa = fields.reduce((sum, field) => sum + Number(field.area_ha ?? 0), 0);
  const ndviValues = latest.map((row) => row.value).filter((value) => Number.isFinite(value));
  const avgNdvi = ndviValues.length
    ? ndviValues.reduce((a, b) => a + b, 0) / ndviValues.length
    : null;
  const stressed = latest.filter((row) => row.value < 0.28).length;

  const refresh = useMutation({
    mutationFn: () => refreshIndices({ data: undefined }),
    onSuccess: (result) => {
      toast.success(`Refreshed ${result.refreshed} field${result.refreshed === 1 ? "" : "s"}`);
      queryClient.invalidateQueries({ queryKey: ["latest-indices"] });
      router.invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <DashboardShell
      title="Farm dashboard"
      description="Field health, acreage and conditions at a glance"
      actions={
        <>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending || !fields.length}
          >
            {refresh.isPending ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 size-4" />
            )}
            Refresh indices
          </Button>
          <Button size="sm" asChild>
            <Link to="/fields/new">
              <Plus className="mr-1.5 size-4" /> New field
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Fields" value={fields.length} icon={<Sprout className="size-5" />} tone="crop" />
        <StatCard label="Total area" value={formatHa(totalHa)} icon={<Ruler className="size-5" />} tone="default" />
        <StatCard
          label="Avg NDVI"
          value={avgNdvi == null ? "—" : avgNdvi.toFixed(2)}
          hint={avgNdvi == null ? "Refresh indices to populate" : ndviHealth(avgNdvi).label}
          icon={<Activity className="size-5" />}
          tone="success"
        />
        <StatCard
          label="Stressed fields"
          value={stressed}
          hint="NDVI below 0.28"
          icon={<Activity className="size-5" />}
          tone={stressed ? "warning" : "default"}
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card className="surface-card border-0 lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Fields</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {fieldsQuery.isLoading && <Skeleton className="h-24 w-full" />}
            {!fieldsQuery.isLoading && !fields.length && (
              <div className="rounded-lg bg-secondary/60 p-6 text-center">
                <MapPin className="mx-auto size-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No fields yet</p>
                <p className="text-xs text-muted-foreground">
                  Draw your first boundary on the satellite map to start tracking it.
                </p>
                <Button size="sm" className="mt-3" asChild>
                  <Link to="/fields/new">Add a field</Link>
                </Button>
              </div>
            )}
            {fields.map((field) => {
              const ndvi = ndviByField.get(field.id) ?? null;
              const health = ndviHealth(ndvi);
              return (
                <Link
                  key={field.id}
                  to="/fields/$fieldId"
                  params={{ fieldId: field.id }}
                  className="flex items-center gap-3 rounded-lg border border-border/70 p-3 transition-colors hover:bg-secondary/60"
                >
                  <span className="grid size-9 place-items-center rounded-lg bg-farm-crop/15 text-farm-crop">
                    <Sprout className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{field.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {field.crop_type ?? "No crop set"} · {formatHa(field.area_ha)}
                    </p>
                  </div>
                  <Badge variant="secondary">
                    NDVI {ndvi == null ? "—" : ndvi.toFixed(2)} · {health.label}
                  </Badge>
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <WeatherPanel
          data={weatherQuery.data}
          isLoading={weatherQuery.isLoading && Boolean(primaryField)}
          error={
            !primaryField
              ? "Add a field to see local weather."
              : weatherQuery.error
                ? (weatherQuery.error as Error).message
                : null
          }
          fieldName={primaryField?.name}
        />
      </div>
    </DashboardShell>
  );
}
