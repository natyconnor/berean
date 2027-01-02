import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { useEffect, useRef } from "react";
import { SAMPLE_CHAPTER_PATH } from "../../shared/http-routes";

export function usePreviewAutoSignIn() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { signIn } = useAuthActions();
  const attempted = useRef(false);

  useEffect(() => {
    if (!__IS_PREVIEW__) return;
    // The sample is for people who aren't signed in.
    if (window.location.pathname === SAMPLE_CHAPTER_PATH) return;
    if (isLoading || isAuthenticated || attempted.current) return;
    attempted.current = true;
    void signIn("anonymous");
  }, [isAuthenticated, isLoading, signIn]);
}
