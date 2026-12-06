import { notFound, redirect } from "next/navigation";
import { resolvePartnerEsimShareToken } from "@/app/lib/partner/partnerEsimShareToken";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Public white-label share links never expose top-up to end customers.
 * Any visit to `/share/[token]/add-data` redirects back to the install page
 * (or 404s when the token is invalid). Partner/customer top-up stays on portals.
 */
export default async function PartnerShareAddDataPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token: tokenRaw } = await params;
  const token = (tokenRaw ?? "").trim();
  if (!token) notFound();

  const resolved = await resolvePartnerEsimShareToken(token);
  if (!resolved.ok) notFound();

  redirect(`/share/${encodeURIComponent(token)}`);
}
