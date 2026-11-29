import type { Metadata } from "next";
import { BRAND_NAME } from "@/app/lib/brand";

export const metadata: Metadata = {
  title: `Under Maintenance · ${BRAND_NAME}`,
  description: `${BRAND_NAME} is temporarily under maintenance.`,
  robots: { index: false, follow: false },
};

export const dynamic = "force-static";

/** Shown when MAINTENANCE_MODE=true (middleware rewrite). */
export default function MaintenancePage() {
  return (
    <main className="fixed inset-0 z-[9999] flex items-center justify-center bg-[var(--page-bg)] px-6 text-center">
      <div className="max-w-md space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-strong)]">
          {BRAND_NAME}
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--heading)] sm:text-4xl">
          Under Maintenance
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
          We are performing scheduled updates. Please check back shortly —
          service will return as soon as maintenance is complete.
        </p>
      </div>
    </main>
  );
}
