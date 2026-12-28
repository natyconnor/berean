import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import { FeedbackFab } from "./feedback-fab";

vi.mock("convex/react", () => import("@/test/convex-mock"));

const submitFeedback = convexMock.mutation(api.feedback.submitFeedback);

describe("FeedbackFab", () => {
  it("brings the text back when a send fails after the dialog was closed", async () => {
    const user = userEvent.setup();
    let failSend: (error: Error) => void = () => {};
    submitFeedback.mockReturnValue(
      new Promise((_resolve, reject) => {
        failSend = reject;
      }),
    );
    renderWithProviders(<FeedbackFab />);

    await user.click(
      screen.getByRole("button", { name: "Give feedback on the app" }),
    );
    await user.selectOptions(screen.getByLabelText("Feedback type"), "feature");
    await user.type(screen.getByLabelText("Description"), "Bigger verses");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(submitFeedback).toHaveBeenCalled());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await act(async () => {
      failSend(new Error("offline"));
      await Promise.resolve();
    });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toHaveValue("Bigger verses");
    expect(screen.getByLabelText("Feedback type")).toHaveValue("feature");
  });
});
