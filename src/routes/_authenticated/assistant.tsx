import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/assistant")({
  component: AssistantRouteLayout,
});

function AssistantRouteLayout() {
  return <Outlet />;
}
