import { useEffect, useState } from "react";

const SCRIPT_ID = "google-maps-js";

type LoaderState = { ready: boolean; error: string | null };

function mapsLoaded() {
  return typeof window !== "undefined" && Boolean((window as unknown as { google?: { maps?: { Map?: unknown } } }).google?.maps?.Map);
}

let loadPromise: Promise<void> | null = null;

function loadGoogleMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (mapsLoaded()) return Promise.resolve();
  if (loadPromise) return loadPromise;

  const key = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined;
  const channel = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID as string | undefined;
  if (!key) return Promise.reject(new Error("Google Maps is not configured for this project."));

  loadPromise = new Promise<void>((resolve, reject) => {
    const globalKey = "__terrasenseMapsReady";
    (window as unknown as Record<string, unknown>)[globalKey] = () => resolve();

    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Google Maps failed to load.")));
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&libraries=geometry&callback=${globalKey}` +
      (channel ? `&channel=${channel}` : "");
    script.addEventListener("error", () => reject(new Error("Google Maps failed to load.")));
    document.head.appendChild(script);
  });

  return loadPromise;
}

export function useGoogleMaps(): LoaderState {
  const [state, setState] = useState<LoaderState>({
    ready: mapsLoaded(),
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then(() => {
        if (!cancelled) setState({ ready: true, error: null });
      })
      .catch((error: Error) => {
        if (!cancelled) setState({ ready: false, error: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
