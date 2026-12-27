import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { convexMock } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import { DeleteAccountSection } from "./delete-account-section";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), signOut: vi.fn() }));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signOut: mocks.signOut }),
}));

const deleteMyAccount = convexMock.mutation(api.users.deleteMyAccount);

async function confirmDelete() {
  const user = userEvent.setup();
  renderWithProviders(<DeleteAccountSection />);
  await user.click(screen.getByRole("button", { name: "Delete my account…" }));
  await user.type(screen.getByRole("textbox"), "i understand");
  await user.click(screen.getByRole("button", { name: "Delete account" }));
  return user;
}

describe("DeleteAccountSection", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.signOut.mockReset();
  });

  it("says so when the account couldn't be deleted, and lets them retry", async () => {
    deleteMyAccount.mockRejectedValueOnce(new Error("Server Error"));
    const user = await confirmDelete();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't delete your account. Try again.",
    );
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();

    deleteMyAccount.mockResolvedValueOnce(null);
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
