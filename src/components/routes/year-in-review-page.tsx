import { getRouteApi } from "@tanstack/react-router";

const route = getRouteApi("/year-in-review");

export function YearInReviewPage() {
  const search = route.useSearch();
  const year = search.year ?? new Date().getFullYear();
  return (
    <div className="h-full overflow-y-auto p-6">
      <h1 className="text-2xl">Your {year} in the Word</h1>
    </div>
  );
}
