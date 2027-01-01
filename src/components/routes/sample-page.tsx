import { Navigate } from "@tanstack/react-router";
import { useConvexAuth } from "convex/react";
import { useEffect } from "react";

import { SampleReader } from "@/components/sample/sample-reader";
import { Route } from "@/routes/sample";
import { SAMPLE_CHAPTER } from "../../../shared/sample-chapter";

const SAMPLE_PAGE_TITLE = `${SAMPLE_CHAPTER.label} sample chapter | Berean`;

/** Anyone signed in gets their own John 1 instead. */
export function SamplePage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { startVerse, endVerse } = Route.useSearch();

  useEffect(() => {
    document.title = SAMPLE_PAGE_TITLE;
    return () => {
      document.title = "Berean";
    };
  }, []);

  if (isLoading) return <div className="h-svh bg-background" />;
  if (isAuthenticated) {
    return (
      <Navigate
        to="/passage/$passageId"
        params={{ passageId: SAMPLE_CHAPTER.passageId }}
        search={{}}
        replace
      />
    );
  }
  return (
    <SampleReader
      focusRange={
        startVerse !== undefined && endVerse !== undefined
          ? { startVerse, endVerse }
          : null
      }
    />
  );
}
