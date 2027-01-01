import { Link } from "@tanstack/react-router";

import { ThemeDropdown } from "@/components/layout/theme-dropdown";
import { Button } from "@/components/ui/button";
import { SAMPLE_CHAPTER } from "../../../shared/sample-chapter";
import { useGoogleSignIn } from "./use-google-sign-in";

/** Where the app's tab bar would be: the way home, and the way in. */
export function SampleBar() {
  const { signInTo, isSigningIn, error } = useGoogleSignIn();

  return (
    <div
      className="flex min-h-10 shrink-0 items-center gap-3 border-b bg-muted/30 px-3 py-1"
      data-passage-dismiss-exempt
    >
      <Link
        to="/"
        className="shrink-0 rounded-sm font-serif text-base font-semibold tracking-tight hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Berean
      </Link>
      <p
        role={error ? "alert" : undefined}
        className="min-w-0 flex-1 text-right text-xs leading-tight text-balance text-muted-foreground"
      >
        {error ?? "Your notes are saved in this browser until you sign in."}
      </p>
      <Button
        size="xs"
        className="shrink-0"
        disabled={isSigningIn}
        onClick={() => signInTo(SAMPLE_CHAPTER.passageId)}
      >
        {isSigningIn ? "Signing in…" : "Sign in"}
      </Button>
      <ThemeDropdown />
    </div>
  );
}
