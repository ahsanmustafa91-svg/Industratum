import { CloudRain, Droplets, Thermometer, Wind } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export type WeatherData = {
  current: {
    temperatureC: number | null;
    humidityPct: number | null;
    windKph: number | null;
    precipitationMm: number | null;
    condition: string | null;
  } | null;
  forecast: Array<{
    date: string;
    tempMaxC: number | null;
    tempMinC: number | null;
    precipitationMm: number | null;
    condition: string | null;
  }>;
};

function num(value: number | null | undefined, unit: string, digits = 0) {
  if (value == null) return "—";
  return `${value.toFixed(digits)}${unit}`;
}

export function WeatherPanel({
  data,
  isLoading,
  error,
  title = "Weather",
  fieldName,
}: {
  data?: WeatherData;
  isLoading?: boolean;
  error?: string | null;
  title?: string;
  fieldName?: string;
}) {
  return (
    <Card className="surface-card border-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {title}
          {fieldName ? <span className="text-muted-foreground"> · {fieldName}</span> : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}
        {!isLoading && error && <p className="text-sm text-muted-foreground">{error}</p>}
        {!isLoading && !error && data && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric icon={<Thermometer className="size-4" />} label="Temp" value={num(data.current?.temperatureC, "°C", 1)} />
              <Metric icon={<Droplets className="size-4" />} label="Humidity" value={num(data.current?.humidityPct, "%")} />
              <Metric icon={<Wind className="size-4" />} label="Wind" value={num(data.current?.windKph, " km/h")} />
              <Metric icon={<CloudRain className="size-4" />} label="Rain" value={num(data.current?.precipitationMm, " mm", 1)} />
            </div>
            {data.current?.condition && (
              <p className="text-sm text-muted-foreground">{data.current.condition}</p>
            )}
            <div className="grid gap-2 sm:grid-cols-7">
              {data.forecast.slice(0, 7).map((day) => (
                <div key={day.date} className="rounded-lg bg-secondary/60 p-2 text-center">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" })}
                  </p>
                  <p className="text-sm font-semibold">{num(day.tempMaxC, "°", 0)}</p>
                  <p className="text-[11px] text-muted-foreground">{num(day.tempMinC, "°", 0)}</p>
                  <p className="text-[11px] text-farm-sky">{num(day.precipitationMm, "mm", 1)}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-secondary/60 p-3">
      <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-1 font-display text-lg font-semibold">{value}</p>
    </div>
  );
}
