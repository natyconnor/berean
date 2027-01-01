import { useAuthActions } from "@convex-dev/auth/react";
import { useState } from "react";

import { devLog, logInteraction } from "@/lib/dev-log";
import { userFacingErrorMessage } from "@/lib/user-facing-error";

/**
 * Google sign-in from the sample chapter. Google sends the browser back to
 * the chapter, so people land where they wanted to be.
 */
export function useGoogleSignIn() {
  const { signIn } = useAuthActions();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signInTo = (passageId: string) => {
    logInteraction("auth", "sign-in-started", {
      provider: "google",
      from: "sample",
    });
    setIsSigningIn(true);
    setError(null);
    const redirectTo = `/passage/${encodeURIComponent(passageId)}`;
    void signIn("google", { redirectTo }).catch((reason: unknown) => {
      devLog.error("auth", "Sign in failed:", reason);
      setIsSigningIn(false);
      setError(
        userFacingErrorMessage(reason, "Couldn’t sign in. Please try again."),
      );
    });
  };

  return { signInTo, isSigningIn, error };
}
