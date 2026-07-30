const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";

export type CurrentWeather = {
  temperatureC: number | null;
  humidityPct: number | null;
  windKph: number | null;
  precipitationMm: number | null;
  condition: string | null;
};

export type ForecastDay = {
  date: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipitationMm: number | null;
  humidityPct: number | null;
  windKph: number | null;
  condition: string | null;
};

function credentials() {
  const lovableApiKey = process.env.LOVABLE_API_KEY;
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!lovableApiKey || !mapsKey) {
    throw new Error("Google Maps Platform is not connected for this project.");
  }
  return {
    Authorization: `Bearer ${lovableApiKey}`,
    "X-Connection-Api-Key": mapsKey,
  };
}

async function gatewayGet(path: string) {
  const response = await fetch(`${GATEWAY_URL}${path}`, { headers: credentials() });
  if (response.status === 403) {
    const details: Array<{ reason?: string }> =
      (await response.json().catch(() => null))?.error?.details ?? [];
    const reason = details.find((d) => d.reason)?.reason;
    if (reason === "API_KEY_HTTP_REFERRER_BLOCKED") {
      throw new Error(
        'Google Maps server key is referrer-restricted. In Google Cloud Console, set the server key\'s application restrictions to "None" or "IP addresses".',
      );
    }
    if (reason === "API_KEY_SERVICE_BLOCKED") {
      throw new Error(
        "Google Maps server key does not allow this API. In Google Cloud Console, add the Weather API to the server key's allowed-APIs list.",
      );
    }
    throw new Error("Google Maps request was denied (403). Check the server key restrictions.");
  }
  if (!response.ok) {
    const body = await response.text();
    console.error(`[weather] gateway failed [${response.status}]: ${body}`);
    throw new Error(`Weather request failed [${response.status}]`);
  }
  return response.json();
}

type GoogleCurrent = {
  temperature?: { degrees?: number };
  relativeHumidity?: number;
  wind?: { speed?: { value?: number } };
  precipitation?: { qpf?: { quantity?: number } };
  weatherCondition?: { description?: { text?: string } };
};

type GoogleForecastDay = {
  interval?: { startTime?: string };
  displayDate?: { year: number; month: number; day: number };
  daytimeForecast?: {
    weatherCondition?: { description?: { text?: string } };
    relativeHumidity?: number;
    wind?: { speed?: { value?: number } };
    precipitation?: { qpf?: { quantity?: number } };
  };
  maxTemperature?: { degrees?: number };
  minTemperature?: { degrees?: number };
};

export async function fetchCurrentWeather(lat: number, lng: number): Promise<CurrentWeather> {
  const data = (await gatewayGet(
    `/weather/v1/currentConditions:lookup?location.latitude=${lat}&location.longitude=${lng}&unitsSystem=METRIC`,
  )) as GoogleCurrent;
  return {
    temperatureC: data.temperature?.degrees ?? null,
    humidityPct: data.relativeHumidity ?? null,
    windKph: data.wind?.speed?.value ?? null,
    precipitationMm: data.precipitation?.qpf?.quantity ?? null,
    condition: data.weatherCondition?.description?.text ?? null,
  };
}

export async function fetchForecast(lat: number, lng: number, days = 7): Promise<ForecastDay[]> {
  const data = (await gatewayGet(
    `/weather/v1/forecast/days:lookup?location.latitude=${lat}&location.longitude=${lng}&days=${days}&unitsSystem=METRIC`,
  )) as { forecastDays?: GoogleForecastDay[] };

  return (data.forecastDays ?? []).map((day) => {
    const display = day.displayDate;
    const date = display
      ? `${display.year}-${String(display.month).padStart(2, "0")}-${String(display.day).padStart(2, "0")}`
      : (day.interval?.startTime ?? "").slice(0, 10);
    return {
      date,
      tempMaxC: day.maxTemperature?.degrees ?? null,
      tempMinC: day.minTemperature?.degrees ?? null,
      precipitationMm: day.daytimeForecast?.precipitation?.qpf?.quantity ?? null,
      humidityPct: day.daytimeForecast?.relativeHumidity ?? null,
      windKph: day.daytimeForecast?.wind?.speed?.value ?? null,
      condition: day.daytimeForecast?.weatherCondition?.description?.text ?? null,
    };
  });
}
