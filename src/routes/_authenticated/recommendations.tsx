import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Brain } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getRecommendations } from "@/lib/ai.functions";

export const Route = createFileRoute("/_authenticated/recommendations")({
  head: () => ({
    meta: [
      { title: "Recommendations — Industratum Global" },
      { name: "description", content: "History of AI agronomy recommendations on disease, crop choice, fertilizer and irrigation." },
      { property: "og:title", content: "Recommendations — Industratum Global" },
      { property: "og:description", content: "History of AI agronomy recommendations across your fields." },
    ],
  }),
  component: RecommendationsPage,
});

const KIND_LABEL: Record<string, string> = {
  disease: "Disease risk",
  crop: "Crop choice",
  inputs: "Fertilizer & irrigation",
};

function summaryOf(payload: unknown) {
  if (payload && typeof payload === "object" && "summary" in payload) {
    const summary = (payload as { summary?: unknown }).summary;
    if (typeof summary === "string") return summary;
  }
  return "No summary recorded.";
}

function RecommendationsPage() {
  const fetchRecommendations = useServerFn(getRecommendations);
  const query = useQuery({
    queryKey: ["recommendations"],
    queryFn: () => fetchRecommendations({ data: { limit: 50 } }),
  });

  const rows = query.data ?? [];

  return (
    <DashboardShell title="Recommendations" description="Everything the AI advisor has suggested">
      {query.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <Card className="surface-card border-0">
          <CardContent className="p-8 text-center">
            <Brain className="mx-auto size-7 text-muted-foreground" />
            <p className="mt-3 font-display text-lg font-semibold">No recommendations yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a field and run the AI advisor to generate disease, crop and input guidance.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const fieldInfo = Array.isArray(row.fields) ? row.fields[0] : row.fields;
            return (
              <Card key={row.id} className="surface-card border-0">
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{KIND_LABEL[row.kind] ?? row.kind}</Badge>
                    {row.field_id && (
                      <Link
                        to="/fields/$fieldId"
                        params={{ fieldId: row.field_id }}
                        className="text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {fieldInfo?.name ?? "Field"}
                      </Link>
                    )}
                    <span className="ml-auto text-xs text-muted-foreground">
                      {new Date(row.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{summaryOf(row.payload)}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </DashboardShell>
  );
}
