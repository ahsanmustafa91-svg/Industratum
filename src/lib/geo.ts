export type LatLng = { lat: number; lng: number };

export type PolygonGeoJSON = {
  type: "Polygon";
  coordinates: number[][][]; // [ [ [lng, lat], ... ] ]
};

const EARTH_RADIUS_M = 6378137;

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

/** Spherical excess area of a ring of lat/lng points, in square metres. */
export function ringAreaM2(ring: LatLng[]): number {
  if (ring.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    total +=
      (toRad(p2.lng) - toRad(p1.lng)) *
      (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

export function ringAreaHa(ring: LatLng[]): number {
  return ringAreaM2(ring) / 10000;
}

export function centroidOf(ring: LatLng[]): LatLng {
  if (!ring.length) return { lat: 0, lng: 0 };
  const sum = ring.reduce(
    (acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }),
    { lat: 0, lng: 0 },
  );
  return { lat: sum.lat / ring.length, lng: sum.lng / ring.length };
}

export function ringToGeoJSON(ring: LatLng[]): PolygonGeoJSON {
  const coords = ring.map((p) => [p.lng, p.lat]);
  if (coords.length && (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1])) {
    coords.push([...coords[0]]);
  }
  return { type: "Polygon", coordinates: [coords] };
}

export function geoJSONToRing(geo: unknown): LatLng[] {
  const polygon = geo as PolygonGeoJSON | null;
  const ring = polygon?.coordinates?.[0];
  if (!Array.isArray(ring)) return [];
  const points = ring.map(([lng, lat]) => ({ lat, lng }));
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) points.pop();
  }
  return points;
}

export function formatHa(value: number | null | undefined) {
  if (value == null) return "—";
  return `${Number(value).toFixed(2)} ha`;
}
