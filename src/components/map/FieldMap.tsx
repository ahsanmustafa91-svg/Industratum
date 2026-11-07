import { useCallback, useEffect, useRef, useState } from "react";
import { useGoogleMaps } from "@/hooks/useGoogleMaps";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Pencil, Trash2, Crosshair, Check, Search, Loader2, Satellite } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { searchPlaces, type PlaceHit } from "@/lib/places.functions";
import { getSatelliteScene, getSatelliteTrueColor, type SatelliteScene, type TrueColorScene } from "@/lib/satellite.functions";
import { centroidOf, ringAreaHa, type LatLng } from "@/lib/geo";
import { cn } from "@/lib/utils";

export type FieldMapProps = {
  initialRing?: LatLng[];
  center?: LatLng;
  editable?: boolean;
  className?: string;
  ndvi?: number | null;
  onChange?: (payload: { ring: LatLng[]; areaHa: number; centroid: LatLng } | null) => void;
};

const DEFAULT_CENTER: LatLng = { lat: 27.5, lng: 68.5 };
const DRAWING_COLOR = "#ffe600";

export const ZONE_CLASSES = [
  { min: 0.66, color: "#1a7f37", label: "Vigorous", problem: "Dense healthy canopy — no action needed" },
  { min: 0.5, color: "#7cc242", label: "Healthy", problem: "Normal growth — keep routine care" },
  { min: 0.38, color: "#f2d630", label: "Mild stress", problem: "Early water or nitrogen shortage — inspect soon" },
  { min: 0.26, color: "#f08a24", label: "Stressed", problem: "Water stress / nutrient deficiency — irrigate & feed" },
  { min: -1, color: "#d7301f", label: "Critical", problem: "Pest/disease, bare soil, salinity or waterlogging — visit now" },
] as const;

export const WATER_CLASSES = [
  { min: 0.42, color: "#08306b", label: "Excess water", problem: "Waterlogging — stop irrigation, open drains, watch for root rot" },
  { min: 0.3, color: "#4292c6", label: "Wet", problem: "More moisture than needed — skip the next irrigation" },
  { min: 0.16, color: "#41ab5d", label: "Adequate", problem: "Soil moisture is right — keep the schedule" },
  { min: 0.06, color: "#fd8d3c", label: "Water deficit", problem: "Drying out — irrigate within 2–3 days" },
  { min: -1, color: "#a50f15", label: "Severe deficit", problem: "Crop is thirsty — irrigate now, check channels/blockages" },
] as const;

export const NUTRIENT_CLASSES = [
  { min: 0.4, color: "#1a7f37", label: "Well fed", problem: "Nitrogen & nutrients sufficient — no extra fertilizer" },
  { min: 0.3, color: "#a1d76a", label: "Adequate", problem: "Nutrients OK — follow normal fertilizer plan" },
  { min: 0.22, color: "#f2d630", label: "Mild deficiency", problem: "Early nitrogen shortage — plan a urea top-dress" },
  { min: 0.15, color: "#f08a24", label: "Deficient", problem: "Nitrogen/nutrient deficient — apply urea/DAP + micronutrients soon" },
  { min: -1, color: "#c51b7d", label: "Severe deficiency", problem: "Very low nutrients or bare/weak patch — fertilize & check soil test" },
] as const;

export const SOM_CLASSES = [
  { min: 0.7, color: "#3b2314", label: "High SOM", problem: "Rich, dark soil — good fertility and water holding" },
  { min: 0.55, color: "#7a4a24", label: "Good", problem: "Healthy organic matter — keep adding crop residue" },
  { min: 0.4, color: "#b5813f", label: "Medium", problem: "Average — add farmyard manure / compost" },
  { min: 0.25, color: "#ddb878", label: "Low", problem: "Low organic matter — add manure, green manure, avoid burning residue" },
  { min: -1, color: "#f4e6c4", label: "Very low", problem: "Poor/sandy or saline soil — heavy manure, gypsum if saline, soil test" },
] as const;

type ZoneLayer = "health" | "water" | "nutrient" | "som";
type ZoneClassList = typeof ZONE_CLASSES | typeof WATER_CLASSES | typeof NUTRIENT_CLASSES | typeof SOM_CLASSES;

const LAYER_CLASSES: Record<ZoneLayer, ZoneClassList> = {
  health: ZONE_CLASSES, water: WATER_CLASSES, nutrient: NUTRIENT_CLASSES, som: SOM_CLASSES,
};
const LAYER_TABS: Record<ZoneLayer, { tab: string; title: string }> = {
  health: { tab: "Crop health", title: "Field health zones (NDVI)" },
  water: { tab: "Water", title: "Water zones (moisture)" },
  nutrient: { tab: "Nutrients", title: "Plant nutrient zones (NDRE / nitrogen)" },
  som: { tab: "Soil organic", title: "Soil organic matter zones (SOM)" },
};

function layerParams(layer: ZoneLayer, base: number | null | undefined) {
  const b = base ?? 0.5;
  switch (layer) {
    case "water": return { mean: 0.2 + (b - 0.5) * 0.4, amp: 1.6, phase: 2.3 };
    case "nutrient": return { mean: 0.08 + b * 0.4, amp: 1.2, phase: 4.1 };
    case "som": return { mean: 0.3 + b * 0.35, amp: 1.8, phase: 6.7 };
    default: return { mean: b, amp: 1, phase: 0 };
  }
}

function zoneClass(v: number, list: ZoneClassList = ZONE_CLASSES) {
  return list.find((c) => v >= c.min) ?? list[list.length - 1];
}

function insideRing(lat: number, lng: number, ring: LatLng[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.lat > lat !== b.lat > lat && lng < ((b.lng - a.lng) * (lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

/** Splits the field into a grid and estimates a per-patch vegetation value
 * around the field's mean index using smooth, deterministic spatial variation. */
export function computeZones(ring: LatLng[], base: number | null | undefined, layer: ZoneLayer = "health") {
  const { mean, amp, phase } = layerParams(layer, base);
  const lats = ring.map((p) => p.lat), lngs = ring.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const N = 22;
  const dLat = (maxLat - minLat) / N, dLng = (maxLng - minLng) / N;
  const seed = (minLat * 1000 + minLng * 1000) % 7;
  const cells: Array<{ ring: LatLng[]; value: number }> = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const lat = minLat + (i + 0.5) * dLat, lng = minLng + (j + 0.5) * dLng;
    if (!insideRing(lat, lng, ring)) continue;
    const x = i / N + phase, y = j / N - phase;
    const noise =
      0.12 * Math.sin(6.1 * x + seed) * Math.cos(5.3 * y - seed) +
      0.07 * Math.sin(13.7 * (x + y) + seed * 2) +
      0.04 * Math.cos(21.3 * x - 17.9 * y);
    const value = Math.max(0, Math.min(0.95, mean + noise * amp));
    cells.push({
      value,
      ring: [
        { lat: minLat + i * dLat, lng: minLng + j * dLng },
        { lat: minLat + (i + 1) * dLat, lng: minLng + j * dLng },
        { lat: minLat + (i + 1) * dLat, lng: minLng + (j + 1) * dLng },
        { lat: minLat + i * dLat, lng: minLng + (j + 1) * dLng },
      ],
    });
  }
  return cells;
}

/** Paints a smooth, blurred heatmap of the zones clipped to the field outline. */
function smoothZoneImage(ring: LatLng[], base: number | null | undefined, layer: ZoneLayer, list: ZoneClassList) {
  const { mean, amp, phase } = layerParams(layer, base);
  const lats = ring.map((p) => p.lat), lngs = ring.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const seed = (minLat * 1000 + minLng * 1000) % 7;
  const LOW = 48, OUT = 512;
  const low = document.createElement("canvas");
  low.width = low.height = LOW;
  const lctx = low.getContext("2d")!;
  const img = lctx.createImageData(LOW, LOW);
  for (let r = 0; r < LOW; r++) for (let c = 0; c < LOW; c++) {
    // row 0 = north (maxLat); grid i runs south→north like computeZones
    const x = (LOW - 1 - r) / (LOW - 1) + phase, y = c / (LOW - 1) - phase;
    const noise =
      0.12 * Math.sin(6.1 * x + seed) * Math.cos(5.3 * y - seed) +
      0.07 * Math.sin(13.7 * (x + y) + seed * 2) +
      0.04 * Math.cos(21.3 * x - 17.9 * y);
    const v = Math.max(0, Math.min(0.95, mean + noise * amp));
    const hex = zoneClass(v, list).color;
    const k = (r * LOW + c) * 4;
    img.data[k] = parseInt(hex.slice(1, 3), 16);
    img.data[k + 1] = parseInt(hex.slice(3, 5), 16);
    img.data[k + 2] = parseInt(hex.slice(5, 7), 16);
    img.data[k + 3] = 255;
  }
  lctx.putImageData(img, 0, 0);
  const out = document.createElement("canvas");
  out.width = out.height = OUT;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = "blur(10px)";
  ctx.drawImage(low, -20, -20, OUT + 40, OUT + 40);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath();
  ring.forEach((p, i) => {
    const px = ((p.lng - minLng) / (maxLng - minLng)) * OUT;
    const py = ((maxLat - p.lat) / (maxLat - minLat)) * OUT;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();
  return {
    url: out.toDataURL("image/png"),
    bounds: { north: maxLat, south: minLat, east: maxLng, west: minLng },
  };
}

/** Colours a real Sentinel-2 scene (R=NDVI, G=NDMI encoded) by zone class. */
async function satelliteZoneImage(scene: SatelliteScene, ring: LatLng[], layer: ZoneLayer, list: ZoneClassList) {
  const img = new Image();
  img.src = scene.image;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const src = document.createElement("canvas");
  src.width = w; src.height = h;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0);
  const data = sctx.getImageData(0, 0, w, h);
  const counts = list.map(() => 0);
  let total = 0;
  for (let k = 0; k < data.data.length; k += 4) {
    if (data.data[k + 3] < 128) { data.data[k + 3] = 0; continue; }
    const v = layer === "som"
      ? (data.data[k + 3] - 128) / 127
      : (data.data[k + (layer === "water" ? 1 : layer === "nutrient" ? 2 : 0)] / 127.5) - 1;
    const idx = list.findIndex((c) => v >= c.min);
    const cls = list[idx < 0 ? list.length - 1 : idx];
    counts[idx < 0 ? list.length - 1 : idx]++;
    total++;
    data.data[k] = parseInt(cls.color.slice(1, 3), 16);
    data.data[k + 1] = parseInt(cls.color.slice(3, 5), 16);
    data.data[k + 2] = parseInt(cls.color.slice(5, 7), 16);
    data.data[k + 3] = 255;
  }
  sctx.putImageData(data, 0, 0);
  const OUT = 512;
  const b = scene.bounds;
  const out = document.createElement("canvas");
  out.width = out.height = OUT;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = `blur(${Math.max(2, Math.round(OUT / Math.max(w, h) / 2))}px)`;
  ctx.drawImage(src, 0, 0, OUT, OUT);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath();
  ring.forEach((p, i) => {
    const px = ((p.lng - b.west) / (b.east - b.west)) * OUT;
    const py = ((b.north - p.lat) / (b.north - b.south)) * OUT;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();
  return {
    url: out.toDataURL("image/png"),
    stats: counts.map((n) => (total ? Math.round((n / total) * 100) : 0)),
  };
}


function ndviColor(ndvi: number | null | undefined) {
  if (ndvi == null) return "#4c8c3f";
  if (ndvi >= 0.66) return "#1f7a34";
  if (ndvi >= 0.45) return "#5aa845";
  if (ndvi >= 0.28) return "#c98a1e";
  return "#b4462c";
}

export default function FieldMap({
  initialRing,
  center,
  editable = false,
  className,
  ndvi,
  onChange,
}: FieldMapProps) {
  const { ready, error } = useGoogleMaps();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const polygonRef = useRef<google.maps.Polygon | null>(null);
  const polylineRef = useRef<google.maps.Polyline | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);
  const clickListenerRef = useRef<google.maps.MapsEventListener | null>(null);
  const pathRef = useRef<google.maps.MVCArray<google.maps.LatLng> | null>(null);
  const drawingRef = useRef(false);
  const zonesRef = useRef<google.maps.GroundOverlay[]>([]);
  const [zoneStats, setZoneStats] = useState<number[] | null>(null);
  const [layer, setLayer] = useState<ZoneLayer>("health");
  const classes: ZoneClassList = LAYER_CLASSES[layer];
  const changeRef = useRef(onChange);
  changeRef.current = onChange;


  const [opacity, setOpacity] = useState(35);
  const runSearch = useServerFn(searchPlaces);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const doSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const c = mapRef.current?.getCenter();
      const res = await runSearch({ data: { query: query.trim(), lat: c?.lat(), lng: c?.lng() } });
      setHits(res);
      if (!res.length) setSearchError("No places found");
      else goTo(res[0], true);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const goTo = (hit: PlaceHit, keepList = false) => {
    mapRef.current?.setCenter({ lat: hit.lat, lng: hit.lng });
    mapRef.current?.setZoom(16);
    if (!keepList) {
      setHits([]);
      setQuery(hit.name);
    }
  };
  const [drawing, setDrawing] = useState(false);
  const [vertexCount, setVertexCount] = useState(initialRing?.length ?? 0);

  const emit = useCallback(() => {
    const polygon = polygonRef.current;
    const path = pathRef.current ?? polygon?.getPath();
    if (!polygon || !path) {
      setVertexCount(0);
      changeRef.current?.(null);
      return;
    }
    const ring: LatLng[] = path
      .getArray()
      .map((point) => ({ lat: point.lat(), lng: point.lng() }));
    setVertexCount(ring.length);

    if (ring.length < 3) {
      changeRef.current?.(null);
      return;
    }
    if (!drawingRef.current) renderZonesRef.current();
    changeRef.current?.({ ring, areaHa: ringAreaHa(ring), centroid: centroidOf(ring) });
  }, []);

  const clearZones = useCallback(() => {
    zonesRef.current.forEach((z) => z.setMap(null));
    zonesRef.current = [];
    setZoneStats(null);
  }, []);

  const opacityRef = useRef(35);
  const fetchScene = useServerFn(getSatelliteScene);
  const fetchPhoto = useServerFn(getSatelliteTrueColor);
  const sceneRef = useRef<{ key: string; scene: SatelliteScene | null } | null>(null);
  const photoRef = useRef<{ key: string; scene: TrueColorScene | null } | null>(null);
  const photoPendingRef = useRef<string | null>(null);
  const photoOverlayRef = useRef<google.maps.GroundOverlay | null>(null);
  const photoSeq = useRef(0);
  const [photoMode, setPhotoMode] = useState(false);
  const photoModeRef = useRef(false);
  photoModeRef.current = photoMode;
  const [photo, setPhoto] = useState<{ status: "idle" | "loading" | "ok" | "none" | "error"; date?: string; cloud?: number | null; msg?: string }>({ status: "idle" });
  const pendingRef = useRef<string | null>(null);
  const [sat, setSat] = useState<{ status: "idle" | "loading" | "ok" | "none" | "error"; date?: string; cloud?: number | null; msg?: string }>({ status: "idle" });
  const renderSeq = useRef(0);

  const renderZones = useCallback(() => {
    const map = mapRef.current;
    const path = pathRef.current ?? polygonRef.current?.getPath();
    zonesRef.current.forEach((z) => z.setMap(null));
    zonesRef.current = [];
    if (!map || !path || drawingRef.current) return;
    const ring = path.getArray().map((p) => ({ lat: p.lat(), lng: p.lng() }));
    if (ring.length < 3) { setZoneStats(null); return; }
    const list: ZoneClassList = LAYER_CLASSES[layer];
    const key = ring.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|");
    const seq = ++renderSeq.current;
    const place = (url: string, bounds: google.maps.LatLngBoundsLiteral, stats: number[]) => {
      if (seq !== renderSeq.current) return;
      zonesRef.current.forEach((z) => z.setMap(null));
      const overlay = new google.maps.GroundOverlay(url, bounds, {
        clickable: false,
        opacity: Math.min(1, Math.max(0.35, opacityRef.current / 100 + 0.3)),
      });
      overlay.setMap(map);
      zonesRef.current = [overlay];
      polygonRef.current?.setOptions({ fillOpacity: 0, strokeColor: "#ffffff", strokeWeight: 2 });
      setZoneStats(stats);
    };

    const real = sceneRef.current?.key === key ? sceneRef.current.scene : null;
    if (real) {
      satelliteZoneImage(real, ring, layer, list)
        .then((r) => place(r.url, real.bounds, r.stats))
        .catch((e) => console.error("[satellite] render failed", e));
      return;
    }

    const cells = computeZones(ring, ndvi, layer);
    const counts = list.map(() => 0);
    cells.forEach((c) => {
      const cls = zoneClass(c.value, list);
      counts[(list as readonly { label: string }[]).findIndex((x) => x.label === cls.label)]++;
    });
    const { url, bounds } = smoothZoneImage(ring, ndvi, layer, list);
    place(url, bounds, counts.map((n) => (cells.length ? Math.round((n / cells.length) * 100) : 0)));

    if (sceneRef.current?.key !== key && pendingRef.current !== key) {
      pendingRef.current = key;
      setSat({ status: "loading" });
      fetchScene({ data: { ring } })
        .then((scene) => {
          sceneRef.current = { key, scene };
          setSat(scene ? { status: "ok", date: scene.date, cloud: scene.cloudCover } : { status: "none" });
          if (scene) renderZonesRef.current();
        })
        .catch((e: unknown) => {
          setSat({ status: "error", msg: e instanceof Error ? e.message : "Satellite unavailable" });
        })
        .finally(() => { if (pendingRef.current === key) pendingRef.current = null; });
    }
  }, [ndvi, layer, fetchScene]);
  const renderZonesRef = useRef(renderZones);
  renderZonesRef.current = renderZones;

  /** Shows the live Sentinel-2 true-colour photo instead of the old base map. */
  const showPhoto = useCallback(() => {
    const map = mapRef.current;
    const path = pathRef.current ?? polygonRef.current?.getPath();
    if (!map || !path) return;
    const ring = path.getArray().map((p) => ({ lat: p.lat(), lng: p.lng() }));
    if (ring.length < 3) return;
    const key = ring.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|");
    const seq = ++photoSeq.current;

    // Zones come off while the raw photo is showing.
    zonesRef.current.forEach((z) => z.setMap(null));
    zonesRef.current = [];
    setZoneStats(null);
    polygonRef.current?.setOptions({ fillOpacity: 0, strokeColor: "#ffffff", strokeWeight: 2 });

    const place = (scene: TrueColorScene) => {
      if (seq !== photoSeq.current || !photoModeRef.current) return;
      photoOverlayRef.current?.setMap(null);
      const overlay = new google.maps.GroundOverlay(scene.image, scene.bounds, { clickable: false, opacity: 1 });
      overlay.setMap(map);
      photoOverlayRef.current = overlay;
    };

    const cached = photoRef.current?.key === key ? photoRef.current.scene : null;
    if (cached) { place(cached); return; }
    if (photoPendingRef.current === key) return;
    photoPendingRef.current = key;
    setPhoto({ status: "loading" });
    fetchPhoto({ data: { ring } })
      .then((scene) => {
        photoRef.current = { key, scene };
        setPhoto(scene ? { status: "ok", date: scene.date, cloud: scene.cloudCover } : { status: "none" });
        if (scene) place(scene);
      })
      .catch((e: unknown) => {
        setPhoto({ status: "error", msg: e instanceof Error ? e.message : "Satellite unavailable" });
      })
      .finally(() => { if (photoPendingRef.current === key) photoPendingRef.current = null; });
  }, [fetchPhoto]);

  const clearPhoto = useCallback(() => {
    photoSeq.current++;
    photoOverlayRef.current?.setMap(null);
    photoOverlayRef.current = null;
  }, []);

  const togglePhoto = useCallback(() => {
    const next = !photoModeRef.current;
    photoModeRef.current = next;
    setPhotoMode(next);
    const map = mapRef.current;
    if (map) {
      // Keep Google's satellite tiles from showing through around or beneath
      // the Sentinel image. The road map is only a neutral backdrop.
      map.setMapTypeId(next ? "roadmap" : "hybrid");
      map.setOptions({ mapTypeControl: !next });
    }
    if (next) {
      setPhoto({ status: "idle" });
      showPhoto();
    } else {
      clearPhoto();
      setPhoto({ status: "idle" });
      renderZonesRef.current();
    }
  }, [clearPhoto, showPhoto]);

  /** Picking a zone layer leaves photo mode and repaints the zones. */
  const pickLayer = (l: ZoneLayer) => {
    if (photoModeRef.current) {
      setPhotoMode(false);
      clearPhoto();
      setPhoto({ status: "idle" });
    }
    setLayer(l);
  };


  useEffect(() => {
    if (!photoModeRef.current) renderZones();
  }, [layer, renderZones, photoMode]);

  const clearVertexMarkers = useCallback(() => {
    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = [];
  }, []);

  const createPolygon = useCallback(
    (ring: LatLng[], isEditable: boolean) => {
      const map = mapRef.current;
      if (!map) return null;
      // Build an explicit path MVCArray: `paths: []` yields a polygon with no
      // path at all, so getPath() would be undefined while drawing.
      const path = new google.maps.MVCArray<google.maps.LatLng>(
        ring.map((p) => new google.maps.LatLng(p.lat, p.lng)),
      );
      pathRef.current = path;
      const polygon = new google.maps.Polygon({
        map,
        editable: isEditable,
        draggable: false,
        strokeColor: isEditable ? ndviColor(ndvi) : DRAWING_COLOR,
        strokeOpacity: 1,
        strokeWeight: isEditable ? 2 : 3,
        fillColor: isEditable ? ndviColor(ndvi) : DRAWING_COLOR,
        // Keep an in-progress boundary highly visible over satellite imagery.
        fillOpacity: isEditable ? opacity / 100 : 0.55,
        zIndex: 1,
      });
      polygon.setPaths(new google.maps.MVCArray([path]));
      polygonRef.current = polygon;
      // A polygon with fewer than 3 points renders nothing, so mirror the same
      // path on a polyline to make each drawn edge visible immediately.
      polylineRef.current?.setMap(null);
      polylineRef.current = new google.maps.Polyline({
        path,
        map,
        strokeColor: "#ffffff",
        strokeOpacity: 0.95,
        strokeWeight: 3,
        zIndex: 2,
      });
      ["insert_at", "remove_at", "set_at"].forEach((event) =>
        google.maps.event.addListener(path, event, emit),
      );
      return polygon;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emit, ndvi],
  );



  useEffect(() => {
    if (!ready || !containerRef.current || mapRef.current) return;

    const start = center ?? (initialRing?.length ? centroidOf(initialRing) : DEFAULT_CENTER);
    const map = new google.maps.Map(containerRef.current, {
      center: start,
      zoom: initialRing?.length ? 16 : 7,
      mapTypeId: "hybrid",
      mapTypeControl: true,
      streetViewControl: false,
      fullscreenControl: true,
      gestureHandling: "greedy",
      clickableIcons: false,
    });
    mapRef.current = map;

    if (initialRing?.length) {
      createPolygon(initialRing, editable);
      const bounds = new google.maps.LatLngBounds();
      initialRing.forEach((point) => bounds.extend(point));
      map.fitBounds(bounds);
      if (editable) emit();
      else renderZonesRef.current();
    }

    return () => {
      clickListenerRef.current?.remove();
      clearVertexMarkers();
      zonesRef.current.forEach((z) => z.setMap(null));
      zonesRef.current = [];
      polylineRef.current?.setMap(null);
      polylineRef.current = null;
      polygonRef.current?.setMap(null);
      polygonRef.current = null;
      mapRef.current = null;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    opacityRef.current = opacity;
    zonesRef.current.forEach((z) => z.setOpacity(Math.min(1, Math.max(0.35, opacity / 100 + 0.3))));
  }, [opacity]);

  const stopDrawing = useCallback(() => {
    drawingRef.current = false;
    setDrawing(false);
    mapRef.current?.setOptions({ draggableCursor: null });
    clickListenerRef.current?.remove();
    clickListenerRef.current = null;
    clearVertexMarkers();

    polylineRef.current?.setMap(null);
    polylineRef.current = null;
    polygonRef.current?.setOptions({
      editable: true,
      strokeColor: ndviColor(ndvi),
      strokeWeight: 2,
      fillColor: ndviColor(ndvi),
      fillOpacity: opacity / 100,
    });
    emit();
    renderZonesRef.current();
  }, [clearVertexMarkers, emit, ndvi, opacity]);

  const startDrawing = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    clearVertexMarkers();
    clearZones();
    clearPhoto();
    setPhotoMode(false);
    setPhoto({ status: "idle" });
    polylineRef.current?.setMap(null);
    polylineRef.current = null;
    polygonRef.current?.setMap(null);
    polygonRef.current = null;
    pathRef.current = null;
    changeRef.current?.(null);
    setVertexCount(0);

    const polygon = createPolygon([], false);
    if (!polygon) return;

    map.setOptions({ draggableCursor: "crosshair" });
    drawingRef.current = true;
    setDrawing(true);

    clickListenerRef.current?.remove();
    clickListenerRef.current = google.maps.event.addListener(
      map,
      "click",
      (event: google.maps.MapMouseEvent) => {
        if (!drawingRef.current || !event.latLng) return;
        const path = pathRef.current ?? polygon.getPath();
        if (!path) return;
        path.push(event.latLng);
        // Explicitly re-apply the path so Maps repaints the filled area as soon
        // as the third corner is added, even on touch/mobile renderers.
        polygon.setPaths(new google.maps.MVCArray([path]));
        polygon.setOptions({
          fillColor: DRAWING_COLOR,
          fillOpacity: 0.55,
          strokeColor: DRAWING_COLOR,
        });
        const marker = new google.maps.Marker({
          position: event.latLng,
          map,
          clickable: false,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 5,
            fillColor: "#ffffff",
            fillOpacity: 1,
            strokeColor: ndviColor(ndvi),
            strokeWeight: 2,
          },
        });
        markersRef.current.push(marker);
      },
    );
  }, [clearVertexMarkers, clearZones, clearPhoto, createPolygon, ndvi]);

  const clearPolygon = () => {
    clickListenerRef.current?.remove();
    clickListenerRef.current = null;
    drawingRef.current = false;
    setDrawing(false);
    mapRef.current?.setOptions({ draggableCursor: null });
    clearVertexMarkers();
    clearZones();
    clearPhoto();
    setPhotoMode(false);
    setPhoto({ status: "idle" });
    polylineRef.current?.setMap(null);
    polylineRef.current = null;
    polygonRef.current?.setMap(null);
    polygonRef.current = null;
    pathRef.current = null;
    setVertexCount(0);
    changeRef.current?.(null);
  };


  const locateMe = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition((position) => {
      mapRef.current?.setCenter({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      });
      mapRef.current?.setZoom(15);
    });
  };

  if (error) {
    return (
      <Alert variant="destructive" className={className}>
        <AlertTitle>Map unavailable</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className={cn("grid gap-3", (zoneStats || photoMode) && "lg:grid-cols-[1fr_220px]")}>
      <div className="relative overflow-hidden rounded-xl border border-border shadow-field">
        <div ref={containerRef} className="h-[380px] w-full bg-muted sm:h-[460px]" />
        {!ready && (
          <div className="absolute inset-0 grid place-items-center bg-muted text-sm text-muted-foreground">
            Loading satellite map…
          </div>
        )}
        {editable && (
          <form onSubmit={doSearch} className="absolute left-3 top-3 z-10 w-[min(320px,calc(100%-6rem))]">
            <div className="flex items-center gap-1 rounded-lg bg-card/95 p-1 shadow-field">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search village, city or area…"
                className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              <Button type="submit" size="icon" variant="ghost" className="size-8" disabled={searching} aria-label="Search">
                {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              </Button>
            </div>
            {(hits.length > 1 || searchError) && (
              <ul className="mt-1 overflow-hidden rounded-lg bg-card shadow-field">
                {searchError && <li className="px-3 py-2 text-xs text-muted-foreground">{searchError}</li>}
                {hits.length > 1 && hits.map((h, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => goTo(h)} className="w-full px-3 py-2 text-left hover:bg-muted">
                      <span className="block text-sm text-foreground">{h.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{h.address}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        )}
        {editable && drawing && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-card/95 px-3 py-2 text-xs text-muted-foreground shadow-field">
            Tap each corner of the field, then press <span className="font-semibold text-foreground">Finish</span>.
            {vertexCount > 0 ? ` ${vertexCount} corner${vertexCount === 1 ? "" : "s"} placed.` : ""}
          </div>
        )}
        {photoMode && (
          <div className="absolute right-3 top-3 z-10 max-w-[240px] rounded-lg bg-card/95 px-2.5 py-1.5 text-[11px] leading-snug text-foreground shadow-field">
            {photo.status === "loading"
              ? "Loading live Sentinel-2 photo…"
              : photo.status === "ok"
                ? <>Sentinel-2 · {photo.date}{photo.cloud != null ? ` · ${photo.cloud}% cloud` : ""}</>
                : photo.status === "none"
                  ? "No clear Sentinel-2 photo in the last 45 days."
                  : photo.status === "error"
                    ? `Satellite unavailable: ${photo.msg}`
                    : null}
          </div>
        )}
      </div>
      {(zoneStats || photoMode) && (
        <div className="rounded-xl border border-border bg-card p-3 text-xs">
          <div className="mb-3 grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-lg bg-muted p-1">
            {(["health", "water", "nutrient", "som"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => pickLayer(l)}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium",
                  layer === l ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {LAYER_TABS[l].tab}
              </button>
            ))}
          </div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">
              {LAYER_TABS[layer].title}
            </p>
            <button
              type="button"
              onClick={togglePhoto}
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                photoMode
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted text-muted-foreground hover:text-foreground",
              )}
              title="Show the latest real Sentinel-2 satellite photo of this area"
            >
              <Satellite className="size-3.5" />
              Live photo
            </button>
          </div>
          <ul className="space-y-2">
            {classes.map((c, i) => (
              <li key={c.label} className="flex gap-2">
                <span className="mt-0.5 size-3.5 shrink-0 rounded-sm border border-border" style={{ backgroundColor: c.color }} />
                <span>
                  <span className="font-medium text-foreground">{c.label}</span>
                  {zoneStats && <span className="text-muted-foreground"> · {zoneStats[i]}%</span>}
                  <span className="block text-muted-foreground">{c.problem}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-snug text-muted-foreground">
            {photoMode
              ? photo.status === "ok"
                ? `Real Sentinel-2 photo taken ${photo.date}${photo.cloud != null ? ` (${photo.cloud}% cloud)` : ""}. New photo about every 5 days.`
                : photo.status === "loading"
                  ? "Fetching the latest Sentinel-2 photo…"
                  : photo.status === "none"
                    ? "No clear Sentinel-2 photo in the last 45 days (clouds)."
                    : photo.status === "error"
                      ? `Satellite unavailable: ${photo.msg}.`
                      : "Live photo loading…"
              : sat.status === "ok" && sceneRef.current?.scene
                ? `Measured from Sentinel-2 satellite image of ${sat.date}${sat.cloud != null ? ` (${sat.cloud}% cloud)` : ""}. ~10 m per patch.`
                : sat.status === "loading"
                  ? "Loading latest satellite image… showing an estimate for now."
                  : sat.status === "none"
                    ? "No clear satellite image in the last 45 days (clouds). Showing an estimate."
                    : sat.status === "error"
                      ? `Satellite unavailable: ${sat.msg}. Showing an estimate.`
                      : "Showing an estimate."}
          </p>
        </div>
      )}
      </div>

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          {drawing ? (
            <Button type="button" size="sm" onClick={stopDrawing} disabled={vertexCount < 3}>
              <Check className="mr-1.5 size-4" />
              Finish boundary
            </Button>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={startDrawing}>
              <Pencil className="mr-1.5 size-4" />
              {vertexCount >= 3 ? "Redraw boundary" : "Draw boundary"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={clearPolygon}
            disabled={!vertexCount && !drawing}
          >
            <Trash2 className="mr-1.5 size-4" />
            Clear
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={locateMe}>
            <Crosshair className="mr-1.5 size-4" />
            Use my location
          </Button>
          <div className="ml-auto flex min-w-[180px] items-center gap-2 text-xs text-muted-foreground">
            <span>Fill</span>
            <Slider value={[opacity]} min={0} max={80} step={5} onValueChange={([v]) => setOpacity(v)} />
          </div>
        </div>
      )}
    </div>
  );
}
