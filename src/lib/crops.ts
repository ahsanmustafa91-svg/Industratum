export const CROP_TYPES = [
  "Wheat",
  "Maize",
  "Rice",
  "Soybean",
  "Barley",
  "Sunflower",
  "Cotton",
  "Potato",
  "Sugarcane",
  "Tomato",
  "Grapes",
  "Coffee",
  "Fallow",
  "Other",
] as const;

export const SOIL_TYPES = [
  "Sandy",
  "Loam",
  "Silt",
  "Clay",
  "Sandy loam",
  "Clay loam",
  "Peat",
  "Chalky",
] as const;

export const INDEX_TYPES = ["NDVI", "EVI", "SAVI", "NDRE", "GNDVI", "SOIL"] as const;
export type IndexType = (typeof INDEX_TYPES)[number];

export const INDEX_LABELS: Record<IndexType, string> = {
  NDVI: "NDVI — canopy vigour",
  EVI: "EVI — enhanced vegetation",
  SAVI: "SAVI — soil adjusted",
  NDRE: "NDRE — red edge / nitrogen",
  GNDVI: "GNDVI — chlorophyll",
  SOIL: "Soil index — bare soil / moisture",
};

export function ndviHealth(value: number | null | undefined) {
  if (value == null) return { label: "No data", tone: "muted" as const };
  if (value >= 0.66) return { label: "Vigorous", tone: "success" as const };
  if (value >= 0.45) return { label: "Healthy", tone: "crop" as const };
  if (value >= 0.28) return { label: "Stressed", tone: "warning" as const };
  return { label: "Critical", tone: "destructive" as const };
}
