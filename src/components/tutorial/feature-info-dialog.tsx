import type { ReactNode } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  useMarkHintShownWhenPending,
  type FeatureHintState,
} from "./use-feature-hint";

interface FeatureInfoDialogProps {
  state: FeatureHintState;
  title: ReactNode;
  description: ReactNode;
  body?: ReactNode;
}

/** One-time explanation shown the first time the user opens a feature. */
export function FeatureInfoDialog({
  state,
  title,
  description,
  body,
}: FeatureInfoDialogProps) {
  useMarkHintShownWhenPending(state);

  return (
    <Dialog
      open={state.pending}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) state.complete();
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body ? <div className="text-sm text-foreground">{body}</div> : null}
        <DialogFooter>
          <Button onClick={() => state.complete()}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
