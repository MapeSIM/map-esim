/**
 * Offline QA: Partner / customer Add More Data CTA wiring.
 * White-label share pages must NOT expose Add More Data to end customers.
 * No DB. No token mint. Avoids server-only modules.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { humanizeAddDataBlockedReason } from "../app/lib/esim/addDataPurchaseLabelShared";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function main() {
  const partnerCard = read("app/components/partner/PartnerEsimOrderCard.tsx");
  assert.match(partnerCard, /row\.addDataEligible/);
  assert.match(
    partnerCard,
    /\$\{ordersRoot\}\/\$\{encodeURIComponent\(row\.orderId\)\}\/add-data/
  );
  assert.match(partnerCard, /addDataHref=\{addDataHref\}/);
  assert.doesNotMatch(partnerCard, /addDataHref=\{null\}/);
  assert.match(partnerCard, /Add More Data/);

  const partnerInstall = read(
    "app/components/partner/PartnerEsimInstallPanel.tsx"
  );
  assert.doesNotMatch(partnerInstall, /Add More Data/);

  const shareView = read("app/components/partner/PartnerEsimShareView.tsx");
  assert.doesNotMatch(shareView, /addDataEligible/);
  assert.doesNotMatch(shareView, /Add More Data/);
  assert.doesNotMatch(shareView, /\/add-data/);

  const shareAddData = read("app/share/[token]/add-data/page.tsx");
  assert.match(
    shareAddData,
    /redirect\(`\/share\/\$\{encodeURIComponent\(token\)\}`\)/
  );
  assert.doesNotMatch(shareAddData, /Request on WhatsApp|Request a top-up/);
  assert.doesNotMatch(shareAddData, /PartnerAddDataForm/);
  assert.doesNotMatch(shareAddData, /humanizeAddDataBlockedReason/);

  const shareRead = read("app/lib/partner/partnerEsimShareRead.ts");
  assert.doesNotMatch(shareRead, /addDataEligible/);
  assert.doesNotMatch(shareRead, /buildAddDataEligibility/);

  const customerDetail = read(
    "app/components/orders/CustomerOrderDetailView.tsx"
  );
  assert.match(customerDetail, /addDataEligible/);
  assert.match(customerDetail, /\/add-data/);

  const customerOrders = read("app/lib/orders/customerOrders.ts");
  assert.match(
    customerOrders,
    /catalog\.state === ["']catalog_unavailable["'][\s\S]*?addDataEligible:\s*false/
  );
  assert.match(customerOrders, /fetchOffersForCountry/);
  assert.match(customerOrders, /getBrokerToken/);
  assert.doesNotMatch(
    customerOrders,
    /Soft-allow when the order is otherwise ready/
  );

  const customerAddData = read("app/account/orders/[orderId]/add-data/page.tsx");
  assert.match(customerAddData, /humanizeAddDataBlockedReason/);
  assert.match(customerAddData, /ICCID top-up/);
  assert.match(customerAddData, /new eSIM \(new ICCID \+ QR\)/);

  const partnerAddData = read(
    "app/partner/(portal)/orders/[orderId]/add-data/page.tsx"
  );
  assert.match(partnerAddData, /humanizeAddDataBlockedReason/);
  assert.match(partnerAddData, /AddDataCheckoutBanner/);
  assert.match(partnerAddData, /variant="topup"/);
  assert.match(partnerAddData, /same ICCID/);

  const storefront = read("app/components/partner/PartnerStorefrontBuy.tsx");
  assert.match(storefront, /Add More Data/);
  assert.match(storefront, /\/partner\/orders/);

  assert.match(
    humanizeAddDataBlockedReason("not_supported"),
    /does not support adding more data/i
  );
  assert.match(
    humanizeAddDataBlockedReason("catalog_unavailable"),
    /temporarily unavailable/i
  );

  console.log("PASS partner_add_data_cta_wiring");
  console.log("OK qa-partner-add-data-cta");
}

main();
