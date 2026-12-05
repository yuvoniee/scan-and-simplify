import "server-only";
import { headers } from "next/headers";

/**
 * Base URL for links in emails. In production it must come from APP_URL: the request's
 * Host header can be forged, and must never decide where a sign-in link points.
 */
export async function appUrl(): Promise<string> {
  const configured = process.env.APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("APP_URL is not set.");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
