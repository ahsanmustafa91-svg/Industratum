# FieldSense Intelligence

# Agricultural Intelligence Platform — Build Plan

## Overview

Build a full-stack crop intelligence dashboard. Users sign in, draw farm fields on a Google Map, view satellite-derived vegetation indices (NDVI/EVI/SAVI/NDRE), see weather forecasts, and receive AI-powered disease prediction, crop recommendations, and fertilizer/irrigation advice.

**Stack decisions already resolved:**

- Backend/auth/database: Lovable Cloud

- User profiles: yes (`profiles` table)

- Interactive map: Google Maps Platform

- Satellite/weather data: open/public APIs (Sentinel Hub, NASA POWER, Open-Meteo)

- AI: Lovable AI Gateway

---

## Phase 1 — Foundation: Auth, Profiles, Dashboard, Map, Polygons, Database

### 1.1 Design system & global layout

- Update `src/styles.css` with an earthy but modern semantic palette (soil, crop-green, sky, warm neutrals) using `oklch`.

- Add custom tokens: `--farm-soil`, `--farm-crop`, `--farm-sky`, `--farm-warning`, `--farm-success`.

- Create a dashboard shell: responsive sidebar + top bar, collapsible on mobile.

### 1.2 Authentication & profiles

- Configure email/password + Google sign-in via `supabase--configure_social_auth`.

- Build public `/auth` route with sign-in/sign-up forms, password reset link, and Google button.

- Create `/reset-password` route for setting a new password after recovery email.

- Create `_authenticated` layout gate (integration-managed pattern) redirecting to `/auth`.

- Add `profiles` table:

  ```sql

  CREATE TABLE public.profiles (

    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,

    full_name text,

    avatar_url text,

    farm_name text,

    preferred_unit text DEFAULT 'metric',

    created_at timestamptz DEFAULT now(),

    updated_at timestamptz DEFAULT now()

  );

  ```

- Add trigger to auto-create profile on signup.

- Add RLS policies and GRANTs so users read/update only their own profile.

- Build profile settings page under `/_authenticated/settings/profile`.

### 1.3 Database schema (core entities)

Create migrations for:

- `farms` — user-owned farms (name, location centroid, country).

- `fields` — belongs to farm (name, crop_type, planting_date, area_ha).

- `field_polygons` — polygon GeoJSON per field, with area calculation.

- `field_index_snapshots` — cached NDVI/EVI/SAVI/NDRE/soil index values per field per date.

- `weather_snapshots` — cached daily weather per field per date.

- `ai_recommendations` — cached AI outputs per field (disease risk, crop recommendation, fertilizer, irrigation).

All tables get GRANTs, RLS enabled, and owner-scoped policies.

### 1.4 Dashboard & navigation

- Replace `src/routes/index.tsx` placeholder with a public landing page or redirect to `/dashboard`.

- Create `/_authenticated/dashboard.tsx` as the signed-in home.

- Sidebar links: Dashboard, Fields, Analytics, Recommendations, Settings.

- Dashboard shows summary cards: total fields, average NDVI, active alerts, weather widget.

### 1.5 Interactive Google Map with polygon drawing

- Load Google Maps JS API asynchronously with drawing tools.

- Create `FieldMap` component:

  - Default center from user’s first farm or geolocation fallback.

  - Drawing manager for polygons.

  - Edit/delete existing polygons.

  - Compute area in hectares using spherical geometry.

- Create `/_authenticated/fields/new.tsx` to draw a field, name it, pick crop type, and save polygon + metadata.

- Create `/_authenticated/fields/$fieldId.tsx` to view/edit a field.

### 1.6 Server functions

- `getFarms`, `createFarm`, `updateFarm`

- `getFields`, `getField`, `createField`, `updateField`, `deleteField`

- `saveFieldPolygon`, `getFieldPolygon`

- `getProfile`, `updateProfile`

All user-scoped functions use `requireSupabaseAuth` and act through RLS.

---

## Phase 2 — Satellite Imagery, NDVI, Field Management, Weather

### 2.1 Google Maps Platform connector

- Link Google Maps Platform via `standard_connectors--connect` so the browser Maps JS API key and any server keys are available.

### 2.2 Satellite imagery source

- Use Sentinel Hub public APIs (or NASA/USGS if simpler) for true-color and NDVI raster tiles.

- Server function `getSatelliteTileUrl(fieldId, date, layer)` returns a tile URL or WMS parameters.

- Overlay satellite layer on the field map with date picker and opacity slider.

- Cache recent tile metadata in `field_index_snapshots`.

### 2.3 NDVI computation

- Server function `computeNDVI(fieldId, date)` fetches Sentinel-2 red/NIR bands for the polygon and calculates mean NDVI.

- Store result in `field_index_snapshots`.

- Display NDVI color scale on the map and a summary chart over time.

### 2.4 Field management

- Field list view with search/filter by crop type.

- Field detail page with tabs: Overview, Map, Satellite, Indices, Weather.

- Field edit/delete actions.

### 2.5 Weather integration

- Use Open-Meteo API for current conditions and 7-day forecast.

- Server function `getWeatherForField(fieldId)`.

- Weather widget on dashboard and field detail page.

- Cache daily snapshots in `weather_snapshots`.

---

## Phase 3 — GIS Analysis Tools, Charts, Analytics

### 3.1 Vegetation & soil indices

Extend `computeNDVI` into a generic `computeFieldIndices(fieldId, date)` that returns:

- NDVI

- EVI

- SAVI

- NDRE

- GNDVI (optional)

- Soil-adjusted indices where feasible

Store all in `field_index_snapshots` with an `index_type` column.

### 3.2 Index visualization

- Time-series line chart (Recharts) showing multiple indices over the season.

- Histogram/bar chart comparing indices across fields.

- Color-coded field cards based on latest NDVI.

### 3.3 Analytics dashboard

- `/_authenticated/analytics.tsx`:

  - Average index trends

  - Field health distribution

  - Weather correlation summary

  - Date range selector

### 3.4 Scheduled data refresh

- Add a TanStack server route `/api/public/hooks/refresh-field-data`.

- Use `pg_cron` + `pg_net` to call it daily, fetching latest weather and indices for all fields.

---

## Phase 4 — AI Disease Prediction, Crop Recommendation, Fertilizer & Irrigation

### 4.1 AI integration setup

- Use Lovable AI Gateway via `ai_gateway--create`.

- Create server-only helper `callLovableAI` that sends structured prompts and parses JSON.

### 4.2 Disease prediction

- Server function `predictDisease(fieldId)`:

  - Inputs: latest NDVI, weather (humidity, temp, rainfall), crop type, region.

  - Prompts AI to return disease risk score, top 3 likely diseases, confidence, and mitigation steps.

- Display risk badge and actionable cards on field detail.

- Store result in `ai_recommendations`.

### 4.3 Crop recommendation

- Server function `recommendCrop(fieldId)`:

  - Inputs: soil type (if known), climate/weather, current/past crop, region.

  - Returns top 3 recommended crops with rationale.

- Display on analytics page and field detail.

### 4.4 Fertilizer & irrigation suggestions

- Server function `recommendFertilizerAndIrrigation(fieldId)`:

  - Inputs: crop type, growth stage, NDVI trend, weather forecast, soil index.

  - Returns fertilizer type/rate/schedule and irrigation schedule/volume.

- Display as a recommendation panel with export/print option.

### 4.5 Recommendation history

- `/_authenticated/recommendations.tsx` lists all AI outputs per field with timestamps.

- Allow regenerating recommendations.

---

## Phase 5 — Testing, Optimization, Responsive UI, Deployment, Documentation

### 5.1 Responsive UI polish

- Mobile-first sidebar (sheet/drawer on small screens).

- Touch-friendly map controls.

- Optimized chart legends and tooltips for small screens.

- Loading skeletons and empty states for all data views.

### 5.2 Performance optimization

- Virtualize long field lists.

- Debounce map drawing events.

- Cache satellite tiles and weather data.

- Lazy-load heavy map and chart components with `React.lazy` + `<ClientOnly>`.

### 5.3 Error handling & validation

- Route `errorComponent` and `notFoundComponent` for all routes.

- Toast notifications via `sonner`.

- Form validation with Zod + `react-hook-form`.

### 5.4 SEO & metadata

- Unique `head()` for every content route (title, description, og tags).

- No placeholder “Lovable App” text.

### 5.5 Testing

- Manual end-to-end checks via Playwright for:

  - Sign-up / sign-in / sign-out

  - Drawing and saving a field polygon

  - Viewing NDVI and weather

  - Generating AI recommendations

- Fix any runtime errors and verify build passes.

### 5.6 Documentation

- Update `README.md` with:

  - Project overview

  - Tech stack

  - Local dev instructions

  - Environment variables

  - Feature list per phase

  - Deployment notes

### 5.7 Deployment

- Publish the app via `preview_ui--publish`.

- Verify published URL, auth flow, and core features.

---

## Deliverables

- Fully functional web app at the Lovable preview/published URL.

- Lovable Cloud backend with auth, profiles, and all data tables.

- Google Maps integration with polygon drawing.

- Satellite imagery + NDVI/EVI/SAVI/NDRE analytics.

- Weather integration.

- AI-powered recommendations.

- Responsive UI and documentation.

## Risks & Notes

- Sentinel Hub may require a free account/API key for higher-resolution data. If unavailable, fall back to NASA POWER/Open-Meteo for indices and use Google Maps satellite tiles for visual context.

- AI recommendations are advisory; UI must label them clearly and not replace professional agronomy.

- Large satellite raster processing should happen server-side to avoid leaking API keys and to handle geometry clipping.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://industratum.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/45d473ce-4ffa-4dbf-91fb-2bbbb129fe92).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
