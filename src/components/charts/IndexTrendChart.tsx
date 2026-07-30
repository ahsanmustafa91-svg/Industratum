import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { INDEX_TYPES, type IndexType } from "@/lib/crops";

export type IndexRow = { captured_on: string; index_type: string; value: number | string };

const SERIES_COLORS: Record<IndexType, string> = {
  NDVI: "var(--chart-1)",
  EVI: "var(--chart-2)",
  SAVI: "var(--chart-3)",
  NDRE: "var(--chart-4)",
  GNDVI: "var(--chart-5)",
  SOIL: "var(--farm-soil)",
};

export function IndexTrendChart({
  rows,
  visible = ["NDVI", "EVI", "SAVI", "NDRE"],
  height = 280,
}: {
  rows: IndexRow[];
  visible?: IndexType[];
  height?: number;
}) {
  const byDate = new Map<string, Record<string, number | string>>();
  for (const row of rows) {
    const entry = byDate.get(row.captured_on) ?? { date: row.captured_on };
    entry[row.index_type] = Number(row.value);
    byDate.set(row.captured_on, entry);
  }
  const data = Array.from(byDate.values()).sort((a, b) =>
    String(a.date).localeCompare(String(b.date)),
  );

  if (!data.length) {
    return (
      <div className="grid h-[220px] place-items-center rounded-lg bg-secondary/50 text-sm text-muted-foreground">
        No index readings yet — refresh a field to build its history.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11 }}
          tickFormatter={(value: string) =>
            new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })
          }
        />
        <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
        <Tooltip
          contentStyle={{
            background: "var(--popover)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            fontSize: 12,
          }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {INDEX_TYPES.filter((type) => visible.includes(type)).map((type) => (
          <Line
            key={type}
            type="monotone"
            dataKey={type}
            stroke={SERIES_COLORS[type]}
            strokeWidth={2}
            dot={false}
            connectNulls
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
