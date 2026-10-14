import { createFileRoute, Link, useRouter, ClientOnly } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useState } from "react";
import { Loader2, RefreshCw, Trash2, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { WeatherPanel } from "@/components/weather/WeatherPanel";
import { IndexTrendChart } from "@/components/charts/IndexTrendChart";
import { AiPanels } from "@/components/ai/AiPanels";
import { StatCard } from "@/components/dashboard/StatCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteField, getField, saveFieldPolygon } from "@/lib/farm.functions";
import { computeFieldIndices, getFieldIndexHistory, getWeatherForField } from "@/lib/agro.functions";
import { getSatelliteTrend } from "@/lib/satellite.functions";
import { INDEX_LABELS, ndviHealth } from "@/lib/crops";
import { formatHa, geoJSONToRing, ringToGeoJSON, type LatLng } from "@/lib/geo";

const FieldMap = lazy(() => import("@/components/map/FieldMap"));

export const Route = createFileRoute("/_authenticated/fields/$fieldId")({
  head: () => ({
    meta: [
      { title: "Field detail — Industratum Global" },
      { name: "description", content: "Field boundary, vegetation index trends, weather and AI agronomy advice for a single field." },
      { property: "og:title", content: "Field detail — Industratum Global" },
      { property: "og:description", content: "Boundary, index trends, weather and AI agronomy advice for this field." },
    ],
  }),
  component: FieldDetailPage,
});

function FieldDetailPage() {
  const { fieldId } = Route.useParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const fetchField = useServerFn(getField);
  const fetchHistory = useServerFn(getFieldIndexHistory);
  const fetchWeather = useServerFn(getWeatherForField);
  const runIndices = useServerFn(computeFieldIndices);
  const savePolygon = useServerFn(saveFieldPolygon);
  const removeField = useServerFn(deleteField);
  const fetchSatTrend = useServerFn(getSatelliteTrend);

  const [shape, setShape] = useState<{ ring: LatLng[]; areaHa: number; centroid: LatLng } | null>(null);

  const fieldQuery = useQuery({
    queryKey: ["field", fieldId],
    queryFn: () => fetchField({ data: { fieldId } }),
  });
  const historyQuery = useQuery({
    queryKey: ["index-history", fieldId],
    queryFn: () => fetchHistory({ data: { fieldId, days: 120 } }),
  });
  const weatherQuery = useQuery({
    queryKey: ["weather", fieldId],
    queryFn: () => fetchWeather({ data: { fieldId } }),
    retry: false,
  });

  const field = fieldQuery.data;
  const polygonRow = Array.isArray(field?.field_polygons)
    ? field?.field_polygons[0]
    : field?.field_polygons;
  const ring = polygonRow?.geojson ? geoJSONToRing(polygonRow.geojson) : [];

  const satTrendQuery = useQuery({
    queryKey: ["sat-trend", fieldId, ring.length, ring[0]?.lat, ring[0]?.lng],
    queryFn: () => fetchSatTrend({ data: { ring, days: 120 } }),
    enabled: ring.length >= 3,
    retry: false,
    staleTime: 6 * 3600 * 1000,
  });
  const satRows = satTrendQuery.data ?? [];
  const usingSatellite = satRows.length > 0;
  const rows = usingSatellite ? satRows : (historyQuery.data ?? []);
  const sortedRows = [...rows].sort((a, b) => a.captured_on.localeCompare(b.captured_on));
  const latestByType = new Map<string, number>();
  for (const row of sortedRows) {
    latestByType.set(row.index_type, Number(row.value));
  }
  const latestDate = sortedRows.at(-1)?.captured_on;
  const ndvi = latestByType.get("NDVI") ?? null;

  const refresh = useMutation({
    mutationFn: () => runIndices({ data: { fieldId } }),
    onSuccess: () => {
      toast.success("Indices updated");
      queryClient.invalidateQueries({ queryKey: ["index-history", fieldId] });
      queryClient.invalidateQueries({ queryKey: ["latest-indices"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateBoundary = useMutation({
    mutationFn: async () => {
      if (!shape) throw new Error("Adjust the boundary first.");
      return savePolygon({
        data: {
          fieldId,
          polygon: ringToGeoJSON(shape.ring),
          area_ha: Number(shape.areaHa.toFixed(4)),
          centroid_lat: shape.centroid.lat,
          centroid_lng: shape.centroid.lng,
        },
      });
    },
    onSuccess: () => {
      toast.success("Boundary saved");
      queryClient.invalidateQueries({ queryKey: ["field", fieldId] });
      queryClient.invalidateQueries({ queryKey: ["fields"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const destroy = useMutation({
    mutationFn: () => removeField({ data: { fieldId } }),
    onSuccess: () => {
      toast.success("Field deleted");
      queryClient.invalidateQueries({ queryKey: ["fields"] });
      router.navigate({ to: "/fields" });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (fieldQuery.isLoading) {
    return (
      <DashboardShell title="Field">
        <Skeleton className="h-[420px] w-full" />
      </DashboardShell>
    );
  }

  if (!field) {
    return (
      <DashboardShell title="Field not found">
        <Card className="surface-card border-0">
          <CardContent className="p-8 text-center">
            <p className="text-sm text-muted-foreground">This field no longer exists.</p>
            <Button className="mt-4" asChild>
              <Link to="/fields">Back to fields</Link>
            </Button>
          </CardContent>
        </Card>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={field.name}
      description={`${field.crop_type ?? "No crop set"} · ${formatHa(field.area_ha)}`}
      actions={
        <>
          <Button size="sm" variant="ghost" asChild>
            <Link to="/fields">
              <ArrowLeft className="mr-1.5 size-4" /> Fields
            </Link>
          </Button>
          <Button size="sm" variant="secondary" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
            {refresh.isPending ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 size-4" />
            )}
            Refresh
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="ghost" aria-label="Delete field">
                <Trash2 className="size-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {field.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the boundary, index history and recommendations for this field.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => destroy.mutate()}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="NDVI"
          value={ndvi == null ? "—" : ndvi.toFixed(2)}
          hint={ndviHealth(ndvi).label}
          tone="crop"
        />
        <StatCard label="Area" value={formatHa(field.area_ha)} />
        <StatCard label="Soil" value={field.soil_type ?? "—"} />
        <StatCard label="Planted" value={field.planting_date ?? "—"} />
      </div>

      <Tabs defaultValue="map" className="mt-5">
        <TabsList>
          <TabsTrigger value="map">Map</TabsTrigger>
          <TabsTrigger value="trends">Trends</TabsTrigger>
          <TabsTrigger value="ai">AI advisor</TabsTrigger>
        </TabsList>

        <TabsContent value="map" className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Card className="surface-card border-0">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Boundary</CardTitle>
            </CardHeader>
            <CardContent>
              <ClientOnly fallback={<Skeleton className="h-[420px] w-full" />}>
                <Suspense fallback={<Skeleton className="h-[420px] w-full" />}>
                  <FieldMap editable ndvi={ndvi} initialRing={ring} onChange={setShape} />
                </Suspense>
              </ClientOnly>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {shape ? `Pending: ${formatHa(shape.areaHa)}` : "Drag vertices or redraw to adjust."}
                </p>
                <Button size="sm" onClick={() => updateBoundary.mutate()} disabled={!shape || updateBoundary.isPending}>
                  {updateBoundary.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                  Save boundary
                </Button>
              </div>
            </CardContent>
          </Card>
          <WeatherPanel
            data={weatherQuery.data}
            isLoading={weatherQuery.isLoading}
            error={weatherQuery.error ? (weatherQuery.error as Error).message : null}
            fieldName={field.name}
          />
        </TabsContent>

        <TabsContent value="trends" className="mt-4 space-y-4">
          <Card className="surface-card border-0">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Index history (120 days)</CardTitle>
              <p className="text-xs text-muted-foreground">
                {satTrendQuery.isLoading
                  ? "Loading live Sentinel-2 readings…"
                  : usingSatellite
                    ? `Measured from Sentinel-2 · clear passes only · latest ${latestDate}`
                    : satTrendQuery.error
                      ? `Satellite unavailable (${(satTrendQuery.error as Error).message}) — showing estimates.`
                      : "No clear satellite pass yet — showing estimates."}
              </p>
            </CardHeader>
            <CardContent>
              {historyQuery.isLoading || satTrendQuery.isLoading ? (
                <Skeleton className="h-[260px] w-full" />
              ) : (
                <IndexTrendChart rows={rows} visible={["NDVI", "EVI", "SAVI", "NDRE", "GNDVI"]} />
              )}
            </CardContent>
          </Card>
          <Card className="surface-card border-0">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Latest readings</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {Array.from(latestByType.entries()).map(([type, value]) => (
                <Badge key={type} variant="secondary">
                  {INDEX_LABELS[type as keyof typeof INDEX_LABELS] ?? type} · {value.toFixed(2)}
                </Badge>
              ))}
              {!latestByType.size && (
                <p className="text-sm text-muted-foreground">No readings yet — press Refresh.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai" className="mt-4">
          <AiPanels fieldId={fieldId} />
        </TabsContent>
      </Tabs>
    </DashboardShell>
  );
}
