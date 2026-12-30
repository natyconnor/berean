import { useConvexAuth } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { api } from "../../../convex/_generated/api";
import { AdminStatsErrorBoundary } from "@/components/admin-stats/admin-stats-error-boundary";
import { NotFoundPage } from "@/components/routes/not-found-page";
import { usePreviewAutoSignIn } from "@/hooks/use-preview-auto-sign-in";

/**
 * Exact `/admin` only. Auth or access still loading: the Settings spinner.
 * Anyone else, signed in or out, or a failed check: the normal not-found page.
 * The stats query does not run until this lets the app shell through.
 */
export function AdminRouteGate({ children }: { children: ReactNode }) {
  usePreviewAutoSignIn();
  return (
    <AdminStatsErrorBoundary fallback={<NotFoundPage />}>
      <AdminRouteAccess>{children}</AdminRouteAccess>
    </AdminStatsErrorBoundary>
  );
}

function AdminRouteAccess({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const allowed = useQuery(
    api.adminStats.isAllowed,
    isAuthenticated ? {} : "skip",
  );

  if (isLoading || (isAuthenticated && allowed === undefined)) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated || allowed !== true) {
    return <NotFoundPage />;
  }

  return children;
}
