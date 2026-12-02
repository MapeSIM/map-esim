/**
 * Shared Simpaisa wallet checkout fields (operator + MSISDN).
 * Amounts are display-only; the server recomputes the PKR charge.
 * UI only shows admin-enabled JazzCash / Easypaisa options.
 */
"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Check } from "lucide-react";
import {
  formatSimpaisaPkrChargeLabel,
  quoteSimpaisaPkrChargeFromUsdCents,
} from "@/app/lib/payments/simpaisaPkrQuote";
import {
  formatSimpaisaMsisdnInput,
  isSimpaisaWalletOperatorId,
  normalizeSimpaisaMsisdn,
} from "@/app/lib/payments/simpaisaPolicy";
import {
  filterSimpaisaMobileWalletMethods,
} from "@/app/components/account/simpaisaWalletMethodPresentation";
import {
  SIMPAISA_WALLET_OPERATOR_SOFT_DEFAULT,
  enabledSimpaisaWalletOperatorIds,
  simpaisaWalletOperatorsUnavailableMessage,
} from "@/app/lib/payments/simpaisaWalletOperatorConfigShared";

type Props = {
  usdCents: number;
  disabled?: boolean;
  operatorError?: string;
  msisdnError?: string;
  /**
   * Admin-enabled operator ids from the server.
   * - `undefined` / omitted → soft JazzCash-only fallback (legacy callers).
   * - `[]` → none available (admin disabled both).
   * - non-empty → exactly those operators (never overwrite with soft default).
   */
  enabledOperatorIds?: readonly string[];
  /** UI-only: true when operator + MSISDN pass the same checks as server parse. */
  onValidityChange?: (ready: boolean) => void;
};

const operatorName = "walletOperatorId";

function defaultEnabledOperatorIds(): string[] {
  return enabledSimpaisaWalletOperatorIds(SIMPAISA_WALLET_OPERATOR_SOFT_DEFAULT);
}

export default function SimpaisaWalletFields({
  usdCents,
  disabled = false,
  operatorError,
  msisdnError,
  enabledOperatorIds,
  onValidityChange,
}: Props) {
  const legendId = useId();
  const operatorGroupId = useId();
  const msisdnId = useId();
  const quote = quoteSimpaisaPkrChargeFromUsdCents(usdCents);
  const methods = useMemo(() => {
    // Explicit empty array must stay empty (both admin-disabled).
    if (Array.isArray(enabledOperatorIds)) {
      return filterSimpaisaMobileWalletMethods(enabledOperatorIds);
    }
    return filterSimpaisaMobileWalletMethods(defaultEnabledOperatorIds());
  }, [enabledOperatorIds]);
  const soleOperatorId = methods.length === 1 ? methods[0]!.id : "";
  const [operatorId, setOperatorId] = useState(soleOperatorId);
  const [msisdn, setMsisdn] = useState("");

  useEffect(() => {
    if (methods.length === 1) {
      setOperatorId(methods[0]!.id);
      return;
    }
    if (operatorId && !methods.some((m) => m.id === operatorId)) {
      setOperatorId("");
    }
  }, [methods, operatorId]);

  const fieldsReady =
    methods.length > 0 &&
    isSimpaisaWalletOperatorId(operatorId) &&
    Boolean(normalizeSimpaisaMsisdn(msisdn));

  useEffect(() => {
    onValidityChange?.(fieldsReady);
  }, [fieldsReady, onValidityChange]);

  useEffect(() => {
    return () => {
      onValidityChange?.(false);
    };
  }, [onValidityChange]);

  if (methods.length === 0) {
    return (
      <div className="mt-3 min-w-0 space-y-4">
        <div
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5"
          role="alert"
        >
          <p className="text-sm text-[var(--heading)]">
            {simpaisaWalletOperatorsUnavailableMessage()}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 min-w-0 space-y-4">
      <fieldset disabled={disabled} className="min-w-0 space-y-2.5">
        <legend
          id={legendId}
          className="text-sm font-semibold text-[var(--heading)]"
        >
          Pay with
        </legend>

        <div
          id={operatorGroupId}
          role="radiogroup"
          aria-labelledby={legendId}
          aria-invalid={operatorError ? true : undefined}
          aria-describedby={
            operatorError ? `${operatorGroupId}-error` : undefined
          }
          className={[
            "grid min-w-0 gap-2 sm:gap-2.5",
            methods.length === 1 ? "grid-cols-1 sm:max-w-xs" : "grid-cols-2",
          ].join(" ")}
        >
          {methods.map((method) => (
            <label
              key={method.id}
              className={[
                "group relative flex min-h-[6.75rem] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border bg-[#071e2e] px-2 py-3 text-center transition sm:min-h-[7.5rem] sm:gap-2 sm:px-3 sm:py-3.5",
                "border-[#1a4a63] hover:border-[#2f6f90]",
                "has-[:checked]:border-[var(--accent-strong)] has-[:checked]:bg-[color-mix(in_srgb,var(--accent-strong)_10%,#071e2e)]",
                "has-[:checked]:shadow-[0_0_0_1px_color-mix(in_srgb,var(--accent-strong)_35%,transparent)]",
                "focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--accent-strong)]/60 focus-within:ring-offset-2 focus-within:ring-offset-[var(--surface)]",
                disabled ? "cursor-not-allowed opacity-60" : "",
              ].join(" ")}
            >
              <input
                type="radio"
                name={operatorName}
                value={method.id}
                required
                disabled={disabled}
                checked={operatorId === method.id}
                onChange={() => setOperatorId(method.id)}
                className="peer sr-only"
              />

              <span
                aria-hidden="true"
                className="absolute top-2 right-2 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#1e5470] bg-[#082433] text-transparent transition sm:top-2.5 sm:right-2.5 sm:h-4 sm:w-4 group-has-[:checked]:border-[var(--accent-strong)] group-has-[:checked]:bg-[var(--accent-strong)] group-has-[:checked]:text-[var(--accent-ink)]"
              >
                <Check className="h-2 w-2 sm:h-2.5 sm:w-2.5" strokeWidth={3} />
              </span>

              <span className="flex h-10 w-full max-w-full items-center justify-center px-1 sm:h-14">
                <img
                  src={method.logoSrc}
                  alt=""
                  className={method.logoClassName}
                  aria-hidden="true"
                />
              </span>

              <span className="block max-w-full truncate px-0.5 text-[11px] font-semibold leading-tight text-white sm:text-sm">
                {method.label}
              </span>

              <span className="sr-only">{method.logoAlt}</span>
            </label>
          ))}
        </div>

        {operatorError ? (
          <p
            id={`${operatorGroupId}-error`}
            className="text-sm text-[var(--heading)]"
            role="alert"
          >
            {operatorError}
          </p>
        ) : null}
      </fieldset>

      <div className="min-w-0 space-y-1.5">
        <label
          htmlFor={msisdnId}
          className="block text-sm font-semibold text-[var(--heading)]"
        >
          Mobile number
        </label>
        <div
          className={[
            "flex w-full min-w-0 overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface)]",
            "focus-within:ring-2 focus-within:ring-[var(--accent-strong)]/60",
            disabled ? "opacity-60" : "",
          ].join(" ")}
        >
          <span
            aria-hidden="true"
            className="inline-flex shrink-0 items-center border-r border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm font-medium tabular-nums text-[var(--text-muted)]"
          >
            +92
          </span>
          <input
            id={msisdnId}
            name="customerMsisdn"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            required
            disabled={disabled}
            value={msisdn}
            maxLength={10}
            pattern="3[0-9]{9}"
            title="10-digit Pakistani mobile starting with 3"
            onChange={(event) =>
              setMsisdn(formatSimpaisaMsisdnInput(event.currentTarget.value))
            }
            onPaste={(event) => {
              event.preventDefault();
              const pasted = event.clipboardData.getData("text");
              const el = event.currentTarget;
              const start = el.selectionStart ?? msisdn.length;
              const end = el.selectionEnd ?? msisdn.length;
              const next =
                msisdn.slice(0, start) + pasted + msisdn.slice(end);
              setMsisdn(formatSimpaisaMsisdnInput(next));
            }}
            placeholder="3XXXXXXXXX"
            className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2.5 text-sm text-[var(--heading)] outline-none"
          />
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          +92 (3XX) XXXXXXX — 10 digits starting with 3 (e.g. 3001234567).
        </p>
        {msisdnError ? (
          <p className="text-sm text-[var(--heading)]" role="alert">
            {msisdnError}
          </p>
        ) : null}
      </div>

      {quote ? (
        <div
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5"
          role="note"
        >
          <p className="text-sm text-[var(--heading)]">
            Amount:{" "}
            <span className="font-semibold">
              {formatSimpaisaPkrChargeLabel(quote.pkrRupees)}
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}
