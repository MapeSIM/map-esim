import CheckoutClient from "@/app/checkout/CheckoutClient";
import { isGuestVesimCheckoutEnabled } from "@/app/lib/vesim/guestCheckoutGate";
import { getSimpaisaWalletOperatorConfig } from "@/app/lib/payments/simpaisaWalletOperatorConfig";

/**
 * Server entry — guest purchase authorization is evaluated only on the server.
 * Clients cannot override GuestCheckoutConfig or the env kill switch.
 * Simpaisa JazzCash/Easypaisa radios use the same admin operator toggles as
 * account checkout (never hard-coded).
 */
export default async function CheckoutPage() {
  const [guestCheckoutEnabled, simpaisaOperators] = await Promise.all([
    isGuestVesimCheckoutEnabled(),
    getSimpaisaWalletOperatorConfig(),
  ]);
  return (
    <CheckoutClient
      guestCheckoutEnabled={guestCheckoutEnabled}
      enabledSimpaisaOperatorIds={simpaisaOperators.enabledOperatorIds}
    />
  );
}
