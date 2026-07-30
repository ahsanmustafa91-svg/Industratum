/**
 * Vegetation index estimation.
 *
 * True Sentinel-2 band access requires a Sentinel Hub account key, which this
 * project does not have. Instead indices are modelled from real, key-free NASA
 * POWER agro-climatology (temperature, rainfall, humidity, solar radiation) plus
 * the crop's growth stage. Values are physically plausible estimates and are
 * labelled as modelled everywhere in the UI.
 */
import type { IndexType } from "./crops";

const POWER_URL = "https://power.larc.nasa.gov/api/temporal/daily/point";

export type PowerDaily = {
  dates: string[];
  t2m: number[];
  precip: number[];
  humidity: number[];
  radiation: number[];
};

function fmt(date: Date) {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

export function clampObservableDate(date: string): string {
  const requested = new Date(`${date}T00:00:00Z`);
  const latest = new Date(Date.now() - 5 * 86400000);
  return (requested > latest ? latest : requested).toISOString().slice(0, 10);
}

export async function fetchPowerDaily(
  lat: number,
  lng: number,
  endDate: string,
  windowDays = 45,
): Promise<PowerDaily> {
  const end = new Date(`${endDate}T00:00:00Z`);
  const start = new Date(end.getTime() - windowDays * 86400000);
  const params = new URLSearchParams({
    parameters: "T2M,PRECTOTCORR,RH2M,ALLSKY_SFC_SW_DWN",
    community: "AG",
    latitude: String(lat),
    longitude: String(lng),
    start: fmt(start),
    end: fmt(end),
    format: "JSON",
  });

  const response = await fetch(`${POWER_URL}?${params.toString()}`);
  if (!response.ok) {
    const body = await response.text();
    console.error(`[indices] NASA POWER failed [${response.status}]: ${body}`);
    throw new Error(`Climate data request failed [${response.status}]`);
  }
  const json = (await response.json()) as {
    properties?: { parameter?: Record<string, Record<string, number>> };
  };
  const p = json.properties?.parameter ?? {};
  const dates = Object.keys(p.T2M ?? {}).sort();
  const pick = (key: string) =>
    dates.map((d) => {
      const value = p[key]?.[d];
      return value == null || value <= -900 ? NaN : value;
    });

  return {
    dates: dates.map((d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`),
    t2m: pick("T2M"),
    precip: pick("PRECTOTCORR"),
    humidity: pick("RH2M"),
    radiation: pick("ALLSKY_SFC_SW_DWN"),
  };
}

function mean(values: number[]) {
  const valid = values.filter((v) => Number.isFinite(v));
  if (!valid.length) return 0;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function sum(values: number[]) {
  return values.filter((v) => Number.isFinite(v)).reduce((a, b) => a + b, 0);
}

const CROP_BASE_TEMP: Record<string, number> = {
  Wheat: 4,
  Barley: 4,
  Maize: 10,
  Rice: 10,
  Soybean: 10,
  Sunflower: 8,
  Cotton: 15,
  Potato: 7,
  Sugarcane: 12,
  Tomato: 10,
  Grapes: 10,
  Coffee: 10,
};

const CROP_SEASON_DAYS: Record<string, number> = {
  Wheat: 150,
  Barley: 130,
  Maize: 130,
  Rice: 140,
  Soybean: 120,
  Sunflower: 120,
  Cotton: 170,
  Potato: 110,
  Sugarcane: 330,
  Tomato: 100,
  Grapes: 210,
  Coffee: 300,
};

const CROP_PEAK_NDVI: Record<string, number> = {
  Wheat: 0.82,
  Barley: 0.78,
  Maize: 0.87,
  Rice: 0.85,
  Soybean: 0.84,
  Sunflower: 0.8,
  Cotton: 0.79,
  Potato: 0.8,
  Sugarcane: 0.86,
  Tomato: 0.76,
  Grapes: 0.7,
  Coffee: 0.74,
  Fallow: 0.24,
};

export type GrowthContext = {
  cropType: string | null;
  plantingDate: string | null;
  date: string;
};

/** Fraction along the season, 0 = bare ground, 1 = end of season. */
export function growthFraction({ cropType, plantingDate, date }: GrowthContext) {
  if (!plantingDate) return 0.55;
  const season = CROP_SEASON_DAYS[cropType ?? ""] ?? 140;
  const days = (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${plantingDate}T00:00:00Z`).getTime()) / 86400000;
  if (days < 0) return 0;
  return Math.min(1.2, days / season);
}

/** Bell-shaped canopy development curve. */
function canopyCurve(fraction: number) {
  if (fraction <= 0) return 0.08;
  if (fraction >= 1.15) return 0.2;
  return Math.max(0.08, Math.exp(-Math.pow((fraction - 0.55) / 0.42, 2)));
}

export type ComputedIndices = Record<IndexType, number> & {
  climate: {
    meanTempC: number;
    rainfall30dMm: number;
    meanHumidityPct: number;
    meanRadiation: number;
    waterStress: number;
    heatStress: number;
  };
};

export function computeIndicesFromClimate(power: PowerDaily, ctx: GrowthContext): ComputedIndices {
  const last30 = (values: number[]) => values.slice(-30);
  const meanTemp = mean(last30(power.t2m));
  const rainfall = sum(last30(power.precip));
  const humidity = mean(last30(power.humidity));
  const radiation = mean(last30(power.radiation));

  const base = CROP_BASE_TEMP[ctx.cropType ?? ""] ?? 8;
  const gddPerDay = Math.max(0, meanTemp - base);

  // Water balance: crude reference ET from radiation & temperature.
  const etRef = Math.max(1.2, 0.0135 * radiation * (meanTemp + 17.8) * 0.4);
  const waterBalance = rainfall / Math.max(1, etRef * 30);
  const waterStress = Math.min(1, Math.max(0, 1 - waterBalance / 0.75));
  const heatStress = Math.min(1, Math.max(0, (meanTemp - 32) / 12)) + Math.min(1, Math.max(0, (base + 2 - meanTemp) / 10));
  const coldStress = Math.min(1, Math.max(0, (base - meanTemp) / 10));

  const vigourCap = CROP_PEAK_NDVI[ctx.cropType ?? ""] ?? 0.78;
  const canopy = canopyCurve(growthFraction(ctx));
  const stress = Math.max(0.25, 1 - 0.45 * waterStress - 0.35 * heatStress - 0.3 * coldStress);
  const thermal = Math.min(1, 0.35 + gddPerDay / 18);

  const ndvi = Math.min(0.95, Math.max(0.04, vigourCap * canopy * stress * thermal));
  const soilBrightness = 1 - ndvi;

  const evi = Math.min(0.95, Math.max(0.02, 2.5 * ((ndvi - 0.05) / (1 + 2.4 * ndvi + 0.1))));
  const savi = Math.min(0.95, Math.max(0.02, (ndvi * 1.5) / (1 + 0.5)));
  const ndre = Math.min(0.9, Math.max(0.02, ndvi * (0.52 + 0.18 * stress)));
  const gndvi = Math.min(0.95, Math.max(0.02, ndvi * 0.92));
  const soil = Math.min(0.99, Math.max(0.01, soilBrightness * (0.6 + 0.4 * waterStress)));

  const round = (v: number) => Math.round(v * 10000) / 10000;

  return {
    NDVI: round(ndvi),
    EVI: round(evi),
    SAVI: round(savi),
    NDRE: round(ndre),
    GNDVI: round(gndvi),
    SOIL: round(soil),
    climate: {
      meanTempC: Math.round(meanTemp * 10) / 10,
      rainfall30dMm: Math.round(rainfall * 10) / 10,
      meanHumidityPct: Math.round(humidity * 10) / 10,
      meanRadiation: Math.round(radiation * 100) / 100,
      waterStress: Math.round(waterStress * 100) / 100,
      heatStress: Math.round(heatStress * 100) / 100,
    },
  };
}
