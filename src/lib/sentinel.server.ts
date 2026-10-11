import type { LatLng } from "./geo";
import type { SatelliteScene } from "./satellite.functions";

const BASE = "https://services.sentinel-hub.com";
let cached: { token: string; expires: number } | null = null;

async function getToken() {
  if (cached && cached.expires > Date.now() + 30000) return cached.token;
  const id = process.env.SENTINEL_HUB_CLIENT_ID;
  const secret = process.env.SENTINEL_HUB_CLIENT_SECRET;
  if (!id || !secret) throw new Error("Satellite service is not connected.");
  const res = await fetch(`${BASE}/auth/realms/main/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`[sentinel] token failed [${res.status}]: ${body}`);
    throw new Error(`Satellite login failed [${res.status}] — check the Sentinel Hub Client ID/Secret.`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

const EVALSCRIPT = `//VERSION=3
function setup(){return{input:[{bands:["B02","B03","B04","B05","B08","B11","SCL","dataMask"]}],output:{bands:4,sampleType:"UINT8"}};}
function evaluatePixel(s){
  var ndvi=(s.B08-s.B04)/(s.B08+s.B04+1e-6);
  var ndmi=(s.B08-s.B11)/(s.B08+s.B11+1e-6);
  var ndre=(s.B08-s.B05)/(s.B08+s.B05+1e-6);
  var bright=(s.B02+s.B03+s.B04+s.B11)/4;
  var som=Math.max(0,Math.min(1,1-bright/0.32));
  var cloud=s.SCL==3||s.SCL==8||s.SCL==9||s.SCL==10;
  return [(ndvi+1)*127.5,(ndmi+1)*127.5,(ndre+1)*127.5,(s.dataMask&&!cloud)?128+som*127:0];
}`;

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function fetchLatestScene(ring: LatLng[]): Promise<SatelliteScene | null> {
  const token = await getToken();
  const coords = ring.map((p) => [p.lng, p.lat]);
  coords.push(coords[0]);
  const geometry = { type: "Polygon", coordinates: [coords] };
  const lats = ring.map((p) => p.lat), lngs = ring.map((p) => p.lng);
  const bounds = {
    north: Math.max(...lats), south: Math.min(...lats),
    east: Math.max(...lngs), west: Math.min(...lngs),
  };

  const end = new Date();
  const start = new Date(end.getTime() - 45 * 86400000);
  const catRes = await fetch(`${BASE}/api/v1/catalog/1.0.0/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-l2a"],
      datetime: `${start.toISOString()}/${end.toISOString()}`,
      intersects: geometry,
      limit: 50,
      filter: "eo:cloud_cover < 60",
      "filter-lang": "cql2-text",
      fields: { include: ["properties.datetime", "properties.eo:cloud_cover"] },
    }),
  });
  if (!catRes.ok) {
    const body = await catRes.text();
    console.error(`[sentinel] catalog failed [${catRes.status}]: ${body}`);
    throw new Error(`Satellite search failed [${catRes.status}]`);
  }
  const cat = (await catRes.json()) as {
    features?: Array<{ properties: { datetime: string; "eo:cloud_cover"?: number } }>;
  };
  const scenes = (cat.features ?? [])
    .map((f) => ({ dt: f.properties.datetime, cc: f.properties["eo:cloud_cover"] ?? 100 }))
    .sort((a, b) => b.dt.localeCompare(a.dt));
  if (!scenes.length) return null;
  const pick = scenes.find((s) => s.cc < 20) ?? [...scenes].sort((a, b) => a.cc - b.cc)[0];
  const day = pick.dt.slice(0, 10);

  // ~10 m per pixel, clamped
  const midLat = (bounds.north + bounds.south) / 2;
  const wM = (bounds.east - bounds.west) * 111320 * Math.cos((midLat * Math.PI) / 180);
  const hM = (bounds.north - bounds.south) * 110540;
  const clamp = (v: number) => Math.max(16, Math.min(512, Math.round(v)));
  const width = clamp(wM / 10), height = clamp(hM / 10);

  const procRes = await fetch(`${BASE}/api/v1/process`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "image/png" },
    body: JSON.stringify({
      input: {
        bounds: { geometry, properties: { crs: "http://www.opengis.net/def/crs/OGC/1.3/CRS84" } },
        data: [{
          type: "sentinel-2-l2a",
          dataFilter: { timeRange: { from: `${day}T00:00:00Z`, to: `${day}T23:59:59Z` }, mosaickingOrder: "leastCC" },
        }],
      },
      output: { width, height, responses: [{ identifier: "default", format: { type: "image/png" } }] },
      evalscript: EVALSCRIPT,
    }),
  });
  if (!procRes.ok) {
    const body = await procRes.text();
    console.error(`[sentinel] process failed [${procRes.status}]: ${body}`);
    throw new Error(`Satellite image failed [${procRes.status}]`);
  }
  const image = `data:image/png;base64,${toBase64(await procRes.arrayBuffer())}`;
  return { date: day, cloudCover: Math.round(pick.cc), image, bounds };
}
