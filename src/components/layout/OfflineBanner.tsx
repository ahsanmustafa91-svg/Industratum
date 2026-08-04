import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div className="flex items-center justify-center gap-2 bg-farm-warning/15 px-4 py-2 text-center text-xs font-medium text-foreground">
      <WifiOff className="size-3.5" />
      Offline — showing your last saved fields, weather and advice. New AI answers need signal.
    </div>
  );
}
