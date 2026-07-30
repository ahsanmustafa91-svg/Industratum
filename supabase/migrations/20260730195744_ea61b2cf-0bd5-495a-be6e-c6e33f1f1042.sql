-- shared updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  full_name text,
  avatar_url text,
  farm_name text,
  preferred_unit text NOT NULL DEFAULT 'metric',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (NEW.id, NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'avatar_url')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- FARMS
CREATE TABLE public.farms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  country text,
  center_lat double precision,
  center_lng double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.farms TO authenticated;
GRANT ALL ON public.farms TO service_role;
ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own farms" ON public.farms FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER farms_updated_at BEFORE UPDATE ON public.farms FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX farms_user_idx ON public.farms (user_id);

-- FIELDS
CREATE TABLE public.fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  farm_id uuid NOT NULL REFERENCES public.farms(id) ON DELETE CASCADE,
  name text NOT NULL,
  crop_type text,
  planting_date date,
  area_ha numeric(12,4),
  soil_type text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fields TO authenticated;
GRANT ALL ON public.fields TO service_role;
ALTER TABLE public.fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own fields" ON public.fields FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER fields_updated_at BEFORE UPDATE ON public.fields FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX fields_user_idx ON public.fields (user_id);
CREATE INDEX fields_farm_idx ON public.fields (farm_id);

-- FIELD POLYGONS
CREATE TABLE public.field_polygons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  field_id uuid NOT NULL UNIQUE REFERENCES public.fields(id) ON DELETE CASCADE,
  geojson jsonb NOT NULL,
  area_ha numeric(12,4),
  centroid_lat double precision,
  centroid_lng double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.field_polygons TO authenticated;
GRANT ALL ON public.field_polygons TO service_role;
ALTER TABLE public.field_polygons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own polygons" ON public.field_polygons FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER field_polygons_updated_at BEFORE UPDATE ON public.field_polygons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- INDEX SNAPSHOTS
CREATE TABLE public.field_index_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  field_id uuid NOT NULL REFERENCES public.fields(id) ON DELETE CASCADE,
  captured_on date NOT NULL,
  index_type text NOT NULL,
  value numeric(8,4) NOT NULL,
  source text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (field_id, captured_on, index_type)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.field_index_snapshots TO authenticated;
GRANT ALL ON public.field_index_snapshots TO service_role;
ALTER TABLE public.field_index_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own index snapshots" ON public.field_index_snapshots FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX fis_field_date_idx ON public.field_index_snapshots (field_id, captured_on DESC);

-- WEATHER SNAPSHOTS
CREATE TABLE public.weather_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  field_id uuid NOT NULL REFERENCES public.fields(id) ON DELETE CASCADE,
  captured_on date NOT NULL,
  temp_max_c numeric(6,2),
  temp_min_c numeric(6,2),
  precipitation_mm numeric(8,2),
  humidity_pct numeric(6,2),
  wind_kph numeric(6,2),
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (field_id, captured_on)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.weather_snapshots TO authenticated;
GRANT ALL ON public.weather_snapshots TO service_role;
ALTER TABLE public.weather_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own weather" ON public.weather_snapshots FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX ws_field_date_idx ON public.weather_snapshots (field_id, captured_on DESC);

-- AI RECOMMENDATIONS
CREATE TABLE public.ai_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  field_id uuid NOT NULL REFERENCES public.fields(id) ON DELETE CASCADE,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_recommendations TO authenticated;
GRANT ALL ON public.ai_recommendations TO service_role;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own recommendations" ON public.ai_recommendations FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX air_field_kind_idx ON public.ai_recommendations (field_id, kind, created_at DESC);