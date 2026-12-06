"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import {
  GOOGLE_REVIEW_DISMISS_STORAGE_KEY,
  isNonRetailGoogleReviewSurface,
  resolvePublicGoogleReviewUrl,
} from "@/app/lib/googleReviewPublic";

type Props = {
  className?: string;
};

/**
 * Retail MAP eSIM only — never mount on partneresim.com or /share/[token].
 */
export default function GoogleReviewCard({ className = "" }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isNonRetailGoogleReviewSurface()) {
      setVisible(false);
      return;
    }
    try {
      if (window.localStorage.getItem(GOOGLE_REVIEW_DISMISS_STORAGE_KEY) === "1") {
        setVisible(false);
        return;
      }
    } catch {
      /* private mode — still show */
    }
    setVisible(true);
  }, []);

  if (!visible) return null;

  const reviewUrl = resolvePublicGoogleReviewUrl();

  function dismiss() {
    try {
      window.localStorage.setItem(GOOGLE_REVIEW_DISMISS_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  }

  return (
    <section
      className={`rounded-2xl border border-[#1E3A5F] bg-[#061A33] px-4 py-4 shadow-[0_12px_28px_rgba(6,26,51,0.35)] sm:px-5 sm:py-5 ${className}`}
      aria-label="Rate MAP eSIM on Google"
    >
      <div className="flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <Star
            key={i}
            className="h-4 w-4 fill-amber-400 text-amber-400"
          />
        ))}
      </div>
      <h2 className="mt-3 text-base font-bold tracking-tight text-white sm:text-lg">
        Enjoying your MAP eSIM connection?
      </h2>
      <p className="mt-1.5 text-sm text-white/70">
        A quick Google review takes about 10 seconds and helps other travelers
        find us.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <a
          href={reviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center justify-center rounded-xl bg-[#00F05A] px-4 text-sm font-bold text-[#061A33] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
        >
          Rate Us on Google
        </a>
        <button
          type="button"
          onClick={dismiss}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-white/15 bg-transparent px-4 text-sm font-semibold text-white/75 transition hover:bg-white/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
        >
          Maybe later
        </button>
      </div>
    </section>
  );
}
