import { createFileRoute, Link } from "@tanstack/react-router";
import { Leaf, Map, Satellite, Brain, CloudSun, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import heroImage from "@/assets/hero-fields.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Industratum Global — Satellite & AI Crop Intelligence" },
      {
        name: "description",
        content:
          "Draw your fields on satellite maps, track NDVI and weather, and get AI agronomy advice on disease, crops, fertilizer and irrigation.",
      },
      { property: "og:title", content: "Industratum Global — Satellite & AI Crop Intelligence" },
      {
        property: "og:description",
        content:
          "Draw your fields on satellite maps, track NDVI and weather, and get AI agronomy advice for every field.",
      },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: Map,
    title: "Draw your fields",
    body: "Tap corners on a hybrid satellite map to capture exact boundaries, with automatic area in hectares.",
  },
  {
    icon: Satellite,
    title: "Vegetation indices",
    body: "NDVI, EVI, SAVI, NDRE, GNDVI and soil moisture proxies tracked over the season for every field.",
  },
  {
    icon: CloudSun,
    title: "Field-level weather",
    body: "Current conditions and a 7-day forecast located to each field's centroid, cached daily.",
  },
  {
    icon: Brain,
    title: "AI agronomy",
    body: "Disease risk, crop suitability, fertilizer plans and irrigation schedules generated from your field data.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Leaf className="size-5" />
          </span>
          <span className="font-display text-lg font-semibold">Industratum Global</span>
        </div>
        <Button asChild size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 lg:grid-cols-2 lg:pt-14">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            <Satellite className="size-3.5" /> Satellite + AI agronomy
          </p>
          <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.1] sm:text-5xl">
            Know what every <span className="text-gradient-crop">field</span> needs, before the season decides for you.
          </h1>
          <p className="mt-5 max-w-xl text-base text-muted-foreground">
            Map your farm, watch crop vigour move week by week, and turn weather and vegetation
            indices into concrete decisions on disease, nutrition and irrigation.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/auth">
                Start mapping fields <ArrowRight className="ml-1.5 size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link to="/auth" search={{ mode: "signup" }}>
                Create an account
              </Link>
            </Button>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-border shadow-field">
          <img
            src={heroImage}
            alt="Aerial view of cultivated farm fields at golden hour"
            width={1600}
            height={1008}
            className="h-full w-full object-cover"
          />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20">
        <h2 className="font-display text-2xl font-semibold">Built for the whole season</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <Card key={title} className="surface-card border-0">
              <CardContent className="p-5">
                <span className="grid size-10 place-items-center rounded-lg bg-farm-crop/15 text-farm-crop">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-display text-base font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">
        Industratum Global · Crop intelligence for working farms
      </footer>
    </div>
  );
}
