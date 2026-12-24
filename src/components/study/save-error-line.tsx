import type { JSX } from "react";

import { cn } from "@/lib/utils";

/** Says a try couldn't be saved. Announced when it appears. */
export function SaveErrorLine({
  id,
  error,
  className,
}: {
  id?: string;
  error: string | null;
  className?: string;
}): JSX.Element | null {
  if (!error) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("text-sm text-destructive", className)}
    >
      {error}
    </p>
  );
}
