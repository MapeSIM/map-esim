import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";

/**
 * Legacy thin client-only US offers page — permanently redirect so it does not
 * compete with SSR destination catalog URLs for indexing.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function EsimPage() {
  permanentRedirect("/countries");
}
