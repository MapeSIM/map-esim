/**
 * Secured HTTP trigger for retail Google review ask emails (~90 min post-delivery).
 * Auth: Authorization Bearer CRON_SECRET (or x-cron-secret header).
 * Requires CRON_SECRET ≥16 chars — never allows unauthenticated HTTP.
 * PM2 interval (`startGoogleReviewEmailInterval`) is the in-process runner and
 * does not use this HTTP path.
 */
import { NextResponse } from "next/server";
import { processPendingGoogleReviewEmails } from "@/app/lib/email/googleReviewRunner";
import { reportServerErrorAsync } from "@/app/lib/monitoring/serverErrorMonitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function readConfiguredCronSecret(): string | null {
  const raw = (process.env.CRON_SECRET ?? "").trim();
  return raw.length >= 16 ? raw : null;
}

function extractProvidedSecret(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  if (bearer) return bearer;
  return (request.headers.get("x-cron-secret") ?? "").trim();
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function authorize(request: Request): boolean {
  const expected = readConfiguredCronSecret();
  if (!expected) return false;
  const provided = extractProvidedSecret(request);
  if (!provided) return false;
  return timingSafeEqualString(provided, expected);
}

async function handle(request: Request): Promise<Response> {
  if (!authorize(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const dryRun =
    url.searchParams.get("dryRun") === "1" ||
    request.headers.get("x-cron-dry-run") === "1";

  try {
    const result = await processPendingGoogleReviewEmails({ dryRun });
    return NextResponse.json(
      {
        ok: result.ok,
        counts: result.counts,
        errorCode: result.errorCode,
        dryRun: result.dryRun,
      },
      { status: result.ok ? 200 : 500 }
    );
  } catch (error) {
    await reportServerErrorAsync(error, {
      operation: "cron_review_emails",
      cronJob: "review-emails",
      errorCode: "unhandled",
    });
    return NextResponse.json({ ok: false, error: "internal" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
