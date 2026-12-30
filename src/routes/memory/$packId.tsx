import { createFileRoute } from "@tanstack/react-router";
import { MemoryPackPage } from "@/components/routes/memory-pack-page";
import { validateMemoryPanelPageSearch } from "@/lib/memory-panel";

export const Route = createFileRoute("/memory/$packId")({
  validateSearch: validateMemoryPanelPageSearch,
  component: MemoryPackPage,
});
