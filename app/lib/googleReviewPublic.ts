/**
 * Client-safe Google review URL helper (no server-only imports).
 */

export const GOOGLE_REVIEW_URL_DEFAULT =
  "https://g.page/r/CTOQlYhu_e49EBM/review";

export const GOOGLE_REVIEW_DISMISS_STORAGE_KEY = "map_esim_google_review_dismissed";

export function resolvePublicGoogleReviewUrl(): string {
  const fromEnv = (
    process.env.NEXT_PUBLIC_GOOGLE_REVIEW_URL ?? ""
  ).trim();
  if (fromEnv) {
    try {
      const u = new URL(fromEnv);
      if (u.protocol === "https:" || u.protocol === "http:") {
        return u.toString();
      }
    } catch {
      /* fall through */
    }
  }
  return GOOGLE_REVIEW_URL_DEFAULT;
}

/** True when this browser host is partner / sandbox / share (never show MAP review card). */
export function isNonRetailGoogleReviewSurface(): boolean {
  if (typeof window === "undefined") return true;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname || "";
  if (path.startsWith("/share/") || path.startsWith("/partner")) return true;
  if (
    host === "partneresim.com" ||
    host.endsWith(".partneresim.com") ||
    host === "mapesim.store" ||
    host.endsWith(".mapesim.store")
  ) {
    return true;
  }
  return false;
}
