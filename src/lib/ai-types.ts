export type DiseaseResult = {
  risk_score: number;
  risk_level: string;
  summary: string;
  diseases: Array<{
    name: string;
    likelihood_pct: number;
    drivers: string;
    mitigation: string;
  }>;
  scouting_advice: string;
};

export type CropResult = {
  summary: string;
  crops: Array<{
    crop: string;
    suitability_pct: number;
    rationale: string;
    considerations: string;
  }>;
  rotation_note: string;
};

export type InputsResult = {
  summary: string;
  growth_stage: string;
  fertilizer: Array<{
    product: string;
    nutrient: string;
    rate: string;
    timing: string;
    method: string;
  }>;
  irrigation: {
    recommendation: string;
    weekly_volume_mm: number;
    schedule: string;
    notes: string;
  };
  cautions: string;
};
