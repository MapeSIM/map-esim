/**
 * Compare stored public offer snapshots to a complete live VeSIM catalog.
 * Dry-run by default. --apply removes only offer IDs missing from a complete
 * live fetch (subset). Never deletes orders, wallets, or purchases.
 */
import "./cli-next-runtime.cjs";
import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import { applyPublicOfferSnapshotCandidate } from "../app/lib/vesim/publicOfferSnapshotStore";

loadEnvConfig(process.cwd());

function offerIdOf(offer: { id?: string; offerId?: string }): string {
  return (offer.offerId || offer.id || "").trim();
}

async function publicOfferIdsFor(
  origin: string,
  destination: string
): Promise<string[]> {
  const response = await fetch(
    `${origin}/api/vesim/offers?country=${encodeURIComponent(destination)}`,
    { cache: "no-store" }
  );
  if (!response.ok) return [];
  const body = (await response.json()) as {
    offers?: { id?: string; offerId?: string }[];
  };
  return (body.offers ?? [])
    .map((offer) => offerIdOf(offer))
    .filter(Boolean);
}

async function diffPublicSite(origin: string) {
  const destinationResponse = await fetch(`${origin}/api/vesim/destinations`, {
    cache: "no-store",
  });
  if (!destinationResponse.ok) throw new Error("public_destinations_unavailable");
  const body = (await destinationResponse.json()) as {
    destinations?: { code?: string }[];
  };
  const codes = (body.destinations ?? [])
    .map((destination) => (destination.code ?? "").trim())
    .filter(Boolean);

  const { fetchStrictPublicOffersLive, getBrokerToken } = await import(
    "../app/lib/vesim/server"
  );
  await getBrokerToken();

  const missing: { destination: string; offerId: string }[] = [];
  const skipped: { destination: string; reason: string }[] = [];

  for (const code of codes) {
    const stored = await publicOfferIdsFor(origin, code);
    if (stored.length === 0) {
      skipped.push({ destination: code, reason: "public_empty" });
      continue;
    }
    let live: Awaited<ReturnType<typeof fetchStrictPublicOffersLive>>;
    try {
      live = await fetchStrictPublicOffersLive(code);
    } catch (error) {
      const reason =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code)
          : "fetch_failed";
      skipped.push({ destination: code, reason });
      continue;
    }
    const liveIds = new Set(live.map((offer) => offerIdOf(offer)).filter(Boolean));
    for (const offerId of stored) {
      if (!liveIds.has(offerId)) missing.push({ destination: code, offerId });
    }
  }

  console.log(
    JSON.stringify(
      {
        origin,
        destinations: codes.length,
        missingCount: missing.length,
        missing,
        skipped,
      },
      null,
      2
    )
  );
}

async function main() {
  const sourceArg = process.argv.find((value) => value.startsWith("--source="));
  if (sourceArg) {
    await diffPublicSite(sourceArg.slice("--source=".length).replace(/\/$/, ""));
    return;
  }

  const apply = process.argv.includes("--apply");
  const databaseUrl = (process.env.DATABASE_URL || "").trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const { fetchStrictPublicOffersLive, getBrokerToken } = await import(
    "../app/lib/vesim/server"
  );
  await getBrokerToken();

  const client = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  const missing: { destination: string; offerId: string }[] = [];
  const skipped: { destination: string; reason: string }[] = [];
  let applied = 0;

  try {
    const rows = await client.publicDestinationOfferSnapshot.findMany({
      select: { destinationCode: true, offerIds: true },
      orderBy: { destinationCode: "asc" },
    });

    for (const row of rows) {
      let live: Awaited<ReturnType<typeof fetchStrictPublicOffersLive>>;
      try {
        live = await fetchStrictPublicOffersLive(row.destinationCode);
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "fetch_failed";
        skipped.push({ destination: row.destinationCode, reason: code });
        continue;
      }

      const liveIds = new Set(
        live.map((offer) => offerIdOf(offer)).filter(Boolean)
      );
      const gone = row.offerIds.filter((id) => !liveIds.has(id));
      const extra = [...liveIds].filter((id) => !row.offerIds.includes(id));
      for (const offerId of gone) {
        missing.push({ destination: row.destinationCode, offerId });
      }
      if (extra.length > 0 && gone.length > 0) {
        skipped.push({
          destination: row.destinationCode,
          reason: "incomparable",
        });
        continue;
      }
      if (!apply || gone.length === 0) continue;

      const result = await applyPublicOfferSnapshotCandidate(client, {
        destinationCode: row.destinationCode,
        candidate: live,
        allowInsert: false,
      });
      if (result.outcome === "accepted") applied += 1;
      else {
        skipped.push({
          destination: row.destinationCode,
          reason: `apply_${result.outcome}_${result.reason}`,
        });
      }
    }

    console.log(
      JSON.stringify(
        {
          apply,
          destinations: rows.length,
          missingCount: missing.length,
          missing,
          appliedDestinations: applied,
          skipped,
        },
        null,
        2
      )
    );
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code)
      : "failed";
  console.error("diff_discontinued_public_offers", code);
  process.exit(1);
});
