import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getProfile, updateProfile } from "@/lib/farm.functions";

export const Route = createFileRoute("/_authenticated/settings/profile")({
  head: () => ({
    meta: [
      { title: "Profile settings — Industratum Global" },
      { name: "description", content: "Update your name, farm name and preferred measurement units." },
      { property: "og:title", content: "Profile settings — Industratum Global" },
      { property: "og:description", content: "Update your name, farm name and preferred measurement units." },
    ],
  }),
  component: ProfileSettingsPage,
});

function ProfileSettingsPage() {
  const queryClient = useQueryClient();
  const fetchProfile = useServerFn(getProfile);
  const saveProfile = useServerFn(updateProfile);

  const profileQuery = useQuery({ queryKey: ["profile"], queryFn: () => fetchProfile() });
  const [fullName, setFullName] = useState("");
  const [farmName, setFarmName] = useState("");
  const [unit, setUnit] = useState<"metric" | "imperial">("metric");

  useEffect(() => {
    if (!profileQuery.data) return;
    setFullName(profileQuery.data.full_name ?? "");
    setFarmName(profileQuery.data.farm_name ?? "");
    setUnit((profileQuery.data.preferred_unit as "metric" | "imperial") ?? "metric");
  }, [profileQuery.data]);

  const save = useMutation({
    mutationFn: () =>
      saveProfile({
        data: {
          full_name: fullName.trim() || null,
          farm_name: farmName.trim() || null,
          preferred_unit: unit,
        },
      }),
    onSuccess: () => {
      toast.success("Profile saved");
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <DashboardShell title="Settings" description="Your profile and units">
      <Card className="surface-card max-w-xl border-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {profileQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="full-name">Full name</Label>
                <Input id="full-name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="farm-name">Farm name</Label>
                <Input id="farm-name" value={farmName} onChange={(event) => setFarmName(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Units</Label>
                <Select value={unit} onValueChange={(value) => setUnit(value as "metric" | "imperial")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="metric">Metric (ha, °C, mm)</SelectItem>
                    <SelectItem value="imperial">Imperial (ac, °F, in)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Save className="mr-2 size-4" />
                )}
                Save changes
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
