import { useCallback, useEffect, useRef, useState } from "react";
import { useGoogleMaps } from "@/hooks/useGoogleMaps";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Pencil, Trash2, Crosshair, Check } from "lucide-react";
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

const DEFAULT_CENTER: LatLng = { lat: 41.878, lng: -93.0977 };
const DRAWING_COLOR = "#ffe600";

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
  const changeRef = useRef(onChange);
  changeRef.current = onChange;


  const [opacity, setOpacity] = useState(35);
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
    changeRef.current?.({ ring, areaHa: ringAreaHa(ring), centroid: centroidOf(ring) });
  }, []);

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
      zoom: initialRing?.length ? 16 : 12,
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
    }

    return () => {
      clickListenerRef.current?.remove();
      clearVertexMarkers();
      polylineRef.current?.setMap(null);
      polylineRef.current = null;
      polygonRef.current?.setMap(null);
      polygonRef.current = null;
      mapRef.current = null;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!drawingRef.current) {
      polygonRef.current?.setOptions({ fillOpacity: opacity / 100 });
    }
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
  }, [clearVertexMarkers, emit, ndvi, opacity]);

  const startDrawing = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    clearVertexMarkers();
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
  }, [clearVertexMarkers, createPolygon, ndvi]);

  const clearPolygon = () => {
    clickListenerRef.current?.remove();
    clickListenerRef.current = null;
    drawingRef.current = false;
    setDrawing(false);
    mapRef.current?.setOptions({ draggableCursor: null });
    clearVertexMarkers();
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
      <div className="relative overflow-hidden rounded-xl border border-border shadow-field">
        <div ref={containerRef} className="h-[380px] w-full bg-muted sm:h-[460px]" />
        {!ready && (
          <div className="absolute inset-0 grid place-items-center bg-muted text-sm text-muted-foreground">
            Loading satellite map…
          </div>
        )}
        {editable && drawing && (
          <div className="pointer-events-none absolute inset-x-3 top-3 rounded-lg bg-card/95 px-3 py-2 text-xs text-muted-foreground shadow-field">
            Tap each corner of the field, then press <span className="font-semibold text-foreground">Finish</span>.
            {vertexCount > 0 ? ` ${vertexCount} corner${vertexCount === 1 ? "" : "s"} placed.` : ""}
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
