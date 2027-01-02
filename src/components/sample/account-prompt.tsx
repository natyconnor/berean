import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SAMPLE_CHAPTER } from "../../../shared/sample-chapter";
import { useGoogleSignIn } from "./use-google-sign-in";

/** What the visitor reached for that the sample doesn't have. */
export type AccountPromptReason =
  { kind: "chapter"; label: string; passageId: string } | { kind: "memorize" };

const SAMPLE_WORK_COMES_ALONG =
  "Everything you’ve written here will be loaded into your account.";

function promptCopy(reason: AccountPromptReason) {
  switch (reason.kind) {
    case "chapter":
      return {
        title: `${reason.label} needs a free account`,
        description: `This sample is just ${SAMPLE_CHAPTER.label}. Sign in with Google to create an account and read the whole Bible. ${SAMPLE_WORK_COMES_ALONG}`,
        passageId: reason.passageId,
      };
    case "memorize":
      return {
        title: "Memorizing needs a free account",
        description: `Sign in with Google to create an account and start memorizing. ${SAMPLE_WORK_COMES_ALONG}`,
        passageId: SAMPLE_CHAPTER.passageId,
      };
  }
}

/** Says an account is needed, and signs in. `null` closes it. */
export function AccountPrompt({
  reason,
  onClose,
}: {
  reason: AccountPromptReason | null;
  onClose: () => void;
}) {
  const { signInTo, isSigningIn, error } = useGoogleSignIn();
  // Keep the last reason so the words stay while the dialog fades out.
  const [shown, setShown] = useState(reason);
  if (reason && reason !== shown) setShown(reason);
  const copy = shown ? promptCopy(shown) : null;

  return (
    <Dialog
      open={reason !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {copy ? (
        // Exempt: clicking here must not close an open note behind it.
        <DialogContent
          className="sm:max-w-md"
          data-passage-dismiss-exempt
          overlayProps={{ "data-passage-dismiss-exempt": "" } as object}
        >
          <DialogHeader>
            <DialogTitle className="pr-6 leading-snug">
              {copy.title}
            </DialogTitle>
            <DialogDescription>{copy.description}</DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Stay in {SAMPLE_CHAPTER.label}
            </Button>
            <Button
              disabled={isSigningIn}
              onClick={() => signInTo(copy.passageId)}
            >
              {isSigningIn ? "Signing in…" : "Sign in with Google"}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
