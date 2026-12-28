import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

import { convexMock, LOADING } from "@/test/convex-mock";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { StudySessionView } from "./study-session-view";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

it("doesn't say there are no cards while a session reopened on Teach loads", () => {
  convexMock.mutation(api.studySessions.touch).mockResolvedValue(null);
  convexMock.query(api.userSettings.getTutorialStatus).mockReturnValue(LOADING);
  convexMock.query(api.studySessions.get).mockReturnValue({
    _id: "s1" as Id<"studySessions">,
    name: "Romans",
    scope: { books: ["Romans"], tags: [], tagMatchMode: "any" },
    lastView: "teach",
    createdAt: 1,
    lastOpenedAt: 1,
  });
  const resolveScope = convexMock.query(api.studySessions.resolveScope);
  resolveScope.mockReturnValue(LOADING);

  const { rerender } = render(<StudySessionView sessionId="s1" />);
  expect(screen.getByText("Back to overview")).toBeInTheDocument();
  expect(screen.queryByText(/No cards yet/)).not.toBeInTheDocument();
  expect(screen.queryByText(/0 notes/)).not.toBeInTheDocument();

  resolveScope.mockReturnValue({
    savedVerses: [],
    notes: [],
    teachPassagesCount: 0,
  });
  rerender(<StudySessionView sessionId="s1" />);
  expect(screen.getByText(/No cards yet/)).toBeInTheDocument();
  expect(screen.getByText(/0 notes/)).toBeInTheDocument();
});
