import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

import { convexMock, LOADING, pageOf } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { StudyHub } from "./study-hub";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("./study-session-card", () => ({
  StudySessionCard: ({ onDelete }: { onDelete: () => void }) => (
    <button onClick={onDelete}>Delete Romans</button>
  ),
}));

it("says when a session couldn't be deleted, and closes once it is", async () => {
  const user = userEvent.setup();
  convexMock.query(api.userSettings.getTutorialStatus).mockReturnValue(LOADING);
  convexMock.query(api.studySessions.listMine).mockReturnValue(
    pageOf([
      {
        _id: "s1" as Id<"studySessions">,
        name: "Romans",
        scope: { books: ["Romans"], tags: [], tagMatchMode: "any" as const },
        lastView: undefined,
        createdAt: 1,
        lastOpenedAt: 1,
        savedVersesCount: 0,
        notesCount: 0,
        teachPassagesCount: 0,
      },
    ]),
  );
  const remove = convexMock.mutation(api.studySessions.remove);
  remove.mockRejectedValueOnce(new Error("Session not found"));
  remove.mockResolvedValueOnce(null);

  renderWithProviders(<StudyHub />);
  await user.click(screen.getByRole("button", { name: "Delete Romans" }));
  await user.click(screen.getByRole("button", { name: "Delete session" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn’t delete this session. Try again.",
  );

  await user.click(screen.getByRole("button", { name: "Delete session" }));
  await vi.waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});
