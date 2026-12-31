import { createFileRoute } from "@tanstack/react-router";
import { AdminStatsPage } from "@/components/routes/admin-stats-page";

export const Route = createFileRoute("/admin")({
  component: AdminStatsPage,
});
