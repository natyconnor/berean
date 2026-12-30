import { ConvexError } from "convex/values";

/**
 * The message to show a person for a failed action.
 *
 * Convex functions throw `ConvexError("…")` for messages written for users
 * (limits, overlaps, "Start memorizing this verse first."). The client gets
 * that string back as `error.data` in every environment. A plain `Error`
 * thrown on the server is an internal failure: production replaces its text
 * with "Server Error", and even in development the message is wrapped as
 * "[CONVEX M(module:fn)] … Called by client", so it's never shown. Errors
 * thrown on the client itself keep their message.
 */
export function userFacingErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "string" && data.length > 0) return data;
    if (
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof data.message === "string" &&
      data.message.length > 0
    ) {
      return data.message;
    }
    return fallback;
  }
  if (
    error instanceof Error &&
    error.message.length > 0 &&
    !isConvexWrappedMessage(error.message)
  ) {
    return error.message;
  }
  return fallback;
}

function isConvexWrappedMessage(message: string): boolean {
  return message.startsWith("[CONVEX ");
}
