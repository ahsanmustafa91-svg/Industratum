import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Sprout } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getFields } from "@/lib/farm.functions";
import { getLatestIndices } from "@/lib/agro.functions";
import { ndviHealth } from "@/lib/crops";
import { formatHa } from "@/lib/geo";

export const Route = createFileRoute("/_authenticated/fields/")({
  head: () => ({
    meta: [
      { title: "Fields — Industratum Global" },
      { name: "description", content: "Every mapped field with crop, area and latest vegetation index reading." },
      { property: "og:title", content: "Fields — Industratum Global" },
      { property: "og:description", content: "Every mapped field with crop, area and latest vegetation index reading." },
    ],
  }),
  component: FieldsPage,
});

function FieldsPage() {
  const fetchFields = useServerFn(getFields);
  const fetchLatest = useServerFn(getLatestIndices);
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const latestQuery = useQuery({ queryKey: ["latest-indices"], queryFn: () => fetchLatest() });

  const ndviByField = new Map((latestQuery.data ?? []).map((row) => [row.field_id, row.value]));
  const fields = fieldsQuery.data ?? [];

  return (
    <DashboardShell
      title="Fields"
      description={`${fields.length} mapped field${fields.length === 1 ? "" : "s"}`}
      actions={
        <Button size="sm" asChild>
          <Link to="/fields/new">
            <Plus className="mr-1.5 size-4" /> New field
          </Link>
        </Button>
      }
    >
      {fieldsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : fields.length === 0 ? (
        <Card className="surface-card border-0">
          <CardContent className="p-8 text-center">
            <Sprout className="mx-auto size-7 text-muted-foreground" />
            <p className="mt-3 font-display text-lg font-semibold">No fields yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Draw a boundary on the satellite map and Industratum Global handles area, weather and indices.
            </p>
            <Button className="mt-4" asChild>
              <Link to="/fields/new">Add your first field</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {fields.map((field) => {
            const ndvi = ndviByField.get(field.id) ?? null;
            const health = ndviHealth(ndvi);
            return (
              <Link key={field.id} to="/fields/$fieldId" params={{ fieldId: field.id }}>
                <Card className="surface-card h-full border-0 transition-transform hover:-translate-y-0.5">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-display text-base font-semibold">{field.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {field.crop_type ?? "No crop set"}
                        </p>
                      </div>
                      <Badge variant="secondary">{health.label}</Badge>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Area</dt>
                        <dd className="font-medium">{formatHa(field.area_ha)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">NDVI</dt>
                        <dd className="font-medium">{ndvi == null ? "—" : ndvi.toFixed(2)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Soil</dt>
                        <dd className="font-medium">{field.soil_type ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Planted</dt>
                        <dd className="font-medium">{field.planting_date ?? "—"}</dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </DashboardShell>
  );
}
