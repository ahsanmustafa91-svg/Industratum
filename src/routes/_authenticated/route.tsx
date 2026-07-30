import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "authed">("loading");

  useEffect(() => {
    let active = true;

    const resolve = (hasSession: boolean) => {
      if (!active) return;
      if (hasSession) {
        setStatus("authed");
        const stored = sessionStorage.getItem("terrasense:next");
        if (stored) sessionStorage.removeItem("terrasense:next");
      } else {
        router.navigate({
          to: "/auth",
          search: { redirect: window.location.pathname },
        });
      }
    };

    supabase.auth.getSession().then(({ data }) => resolve(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      resolve(Boolean(session));
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router]);

  if (status === "loading") {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return <Outlet />;
}
