import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/render-with-providers";
import { AccountPrompt } from "./account-prompt";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn }),
}));

const ROMANS_8 = {
  kind: "chapter",
  label: "Romans 8",
  passageId: "Romans-8",
} as const;

beforeEach(() => {
  signIn.mockReset();
  signIn.mockResolvedValue({ signingIn: false });
});

describe("AccountPrompt", () => {
  it("names the chapter, and signs in to it", async () => {
    renderWithProviders(<AccountPrompt reason={ROMANS_8} onClose={vi.fn()} />);
    expect(
      screen.getByRole("dialog", { name: "Romans 8 needs a free account" }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );
    expect(signIn).toHaveBeenCalledWith("google", {
      redirectTo: "/passage/Romans-8",
    });
  });

  it("comes back to the sample's chapter after asking to memorize", async () => {
    renderWithProviders(
      <AccountPrompt reason={{ kind: "memorize" }} onClose={vi.fn()} />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );
    expect(signIn).toHaveBeenCalledWith("google", {
      redirectTo: "/passage/John-1",
    });
  });

  it("closes from Stay in John 1", async () => {
    const onClose = vi.fn();
    renderWithProviders(<AccountPrompt reason={ROMANS_8} onClose={onClose} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Stay in John 1" }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });

  it("says so when sign-in fails, and lets them try again", async () => {
    signIn.mockRejectedValue(new Error("offline"));
    renderWithProviders(<AccountPrompt reason={ROMANS_8} onClose={vi.fn()} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled();
  });
});
