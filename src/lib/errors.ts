import { ConvexError } from "convex/values";

/** The message to show for a failed request: the server's own words when it sent some. */
export function message(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  const text = e instanceof Error ? e.message : String(e);
  if (/InvalidSecret|InvalidAccountId|Invalid credentials/i.test(text)) return "That email and password don't match.";
  if (/already exists/i.test(text)) return "There's already an account with that email. Sign in instead.";
  if (/Failed to fetch|NetworkError|network/i.test(text)) return "Can't reach the server. Check your connection and try again.";
  return "Something went wrong. Try again.";
}
