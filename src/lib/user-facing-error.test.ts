import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { userFacingErrorMessage } from "./user-facing-error";

describe("userFacingErrorMessage", () => {
  it("shows a ConvexError's string data", () => {
    const error = new ConvexError("Description is too long");
    expect(userFacingErrorMessage(error, "fallback")).toBe(
      "Description is too long",
    );
  });

  it("shows a ConvexError's message field", () => {
    const error = new ConvexError({ code: "limit", message: "Too many" });
    expect(userFacingErrorMessage(error, "fallback")).toBe("Too many");
  });

  it("falls back for a ConvexError without a message", () => {
    expect(userFacingErrorMessage(new ConvexError({ code: 1 }), "fb")).toBe(
      "fb",
    );
  });

  it("hides a wrapped server Error", () => {
    const error = new Error(
      "[CONVEX M(notes:create)] [Request ID: abc] Server Error\n  Called by client",
    );
    expect(userFacingErrorMessage(error, "Couldn't save.")).toBe(
      "Couldn't save.",
    );
  });

  it("keeps a client-side Error's message", () => {
    expect(userFacingErrorMessage(new Error("Bad file"), "fb")).toBe(
      "Bad file",
    );
  });

  it("falls back for non-errors and empty messages", () => {
    expect(userFacingErrorMessage("boom", "fb")).toBe("fb");
    expect(userFacingErrorMessage(new Error(""), "fb")).toBe("fb");
  });
});
