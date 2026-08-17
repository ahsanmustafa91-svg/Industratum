export type WeeklyReportAdvice = {
  headline: string;
  overview: string;
  crop_stage: string;
  weather_outlook: string;
  index_reading: string;
  suggestions: Array<{ title: string; detail: string; priority: string; when: string }>;
  irrigation_plan: string;
  fertilizer_plan: string;
  risks: Array<{ risk: string; likelihood: string; action: string }>;
  watchlist: string;
};

export type WeeklyReport = {
  generatedAt: string;
  weekStart: string;
  weekEnd: string;
  field: {
    id: string;
    name: string;
    cropType: string | null;
    soilType: string | null;
    areaHa: number | null;
    growthStagePct: number;
  };
  weather: {
    days: Array<{
      date: string;
      tempMaxC: number | null;
      tempMinC: number | null;
      precipitationMm: number | null;
      humidityPct: number | null;
      windKph: number | null;
      condition?: string | null;
    }>;
    totalRainMm: number;
    maxTempC: number | null;
    minTempC: number | null;
  };
  indices: Array<{ type: string; value: number; changeVsLastWeek: number | null }>;
  advice: WeeklyReportAdvice;
};
