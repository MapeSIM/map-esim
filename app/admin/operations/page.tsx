import { SafepayConfigPanel } from "@/app/components/admin/SafepayConfigPanel";
import { GuestCheckoutConfigPanel } from "@/app/components/admin/GuestCheckoutConfigPanel";
import { Suspense, cache, type ReactNode } from "react";
import {
  getOperationsHealthDashboard,
  requireActiveAdminForOperations,
  type OperationsHealthDashboard,
} from "@/app/lib/admin/operationsHealth";
import type { HealthStatus, OpsWarning } from "@/app/lib/admin/operationsHealthShared";
import { OperationalControlsPanel } from "@/app/components/admin/OperationalControlsPanel";
import { RunAlertNotificationsPanel } from "@/app/components/admin/RunAlertNotificationsPanel";
import { WhatsAppSupportPanel } from "@/app/components/admin/WhatsAppSupportPanel";
import { SimpaisaWalletOperatorsPanel } from "@/app/components/admin/SimpaisaWalletOperatorsPanel";
import { ProviderWalletPanel } from "@/app/components/admin/ProviderWalletPanel";
import { ManualPaymentConfigPanel } from "@/app/components/admin/ManualPaymentConfigPanel";
import {
  getMonitoringAlertSummary,
  type MonitoringAlertSummary,
} from "@/app/lib/admin/monitoringAlerts";
import {
  getWalletReservationMonitorSummary,
  type WalletReservationMonitorDashboard,
} from "@/app/lib/admin/walletReservationMonitor";
import {
  ADMIN_WALLET_RESERVATIONS_HREF,
} from "@/app/lib/admin/walletReservationMonitorShared";
import { isSafeAdminHref } from "@/app/lib/admin/monitoringAlertShared";
import { getAdminWhatsAppSupportView } from "@/app/lib/support/whatsappSupport";
import { getAdminSimpaisaWalletOperatorView } from "@/app/lib/payments/simpaisaWalletOperatorConfig";
import { prisma as db } from "@/app/lib/db";
import {
  AdminButton,
  AdminKpiCard,
  AdminStatusPill,
} from "@/app/components/admin/ui";
import { prisma } from "@/app/lib/db";
import { getGuestCheckoutConfigView } from "@/app/lib/vesim/guestCheckoutGate";

export const dynamic = "force-dynamic";
/** Allow "Run alert notifications" server work beyond Vercel's default 10s. */
export const maxDuration = 60;

const UNAVAILABLE =
  "Operations health data is temporarily unavailable. Please refresh shortly.";

const CARD_CLASS =
  "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4 sm:p-5";

const loadOpsHealth = cache(getOperationsHealthDashboard);
const loadAlertSummary = cache(getMonitoringAlertSummary);
const loadReservationSummary = cache(getWalletReservationMonitorSummary);

function Metric({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-semibold text-[var(--heading)]">
        {value}
      </p>
    </div>
  );
}

function HealthCard({
  title,
  children,
  checkedAtLabel,
  freshness,
  status,
}: {
  title: string;
  children: ReactNode;
  checkedAtLabel: string;
  freshness: string;
  status?: HealthStatus | string;
}) {
  return (
    <section className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight text-[var(--heading)]">
          {title}
        </h2>
        {status ? (
          <AdminStatusPill value={status}>{status}</AdminStatusPill>
        ) : null}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{children}</div>
      <p className="mt-4 text-[11px] text-[var(--text-soft)]">
        Checked {checkedAtLabel} · {freshness.replaceAll("_", " ")}
      </p>
    </section>
  );
}

function WarningList({ warnings }: { warnings: OpsWarning[] }) {
  if (warnings.length === 0) {
    return (
      <p className="text-sm text-[var(--text-muted)]">
        No operational warnings at this time.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {warnings.map((w) => (
        <li
          key={w.code}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <AdminStatusPill value={w.severity.toUpperCase()}>
              {w.severity.toUpperCase()}
            </AdminStatusPill>
            {w.href ? (
              <AdminButton
                href={w.href}
                variant="ghost"
                size="sm"
                className="!h-auto !px-0"
              >
                {w.message}
              </AdminButton>
            ) : (
              <span className="text-sm font-medium text-[var(--heading)]">
                {w.message}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function OperationsPriorityView({
  data,
  alertSummary,
  reservationSummary,
}: {
  data: OperationsHealthDashboard;
  alertSummary: MonitoringAlertSummary;
  reservationSummary: WalletReservationMonitorDashboard | null;
}) {
  const recon = data.reconciliation;
  const controls = data.operationalControls;
  const reservationsHref = isSafeAdminHref(ADMIN_WALLET_RESERVATIONS_HREF)
    ? ADMIN_WALLET_RESERVATIONS_HREF
    : "/admin/operations";

  const issuesNeedingAttention =
    recon.needActionCount +
    (alertSummary.detectionStatus === "UNAVAILABLE"
      ? 0
      : alertSummary.criticalCount + alertSummary.highCount);
  const reservedWalletAmount =
    reservationSummary?.totalReservedUsdLabel ?? "—";
  const pendingItems = reservationSummary?.openCount ?? recon.openCount;
  const systemWarnings =
    data.warnings.length +
    (alertSummary.detectionStatus === "UNAVAILABLE"
      ? 0
      : alertSummary.warningCount);

  return (
    <div className="min-w-0 space-y-8">
      <header className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">
          Operations Dashboard
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)]">
          System health and safe runtime pause switches. Health cards are
          read-only. Controls pause new work only — they never refund, email, or
          mutate wallets, orders, ICCIDs, or stuck cases.
        </p>
        <p className="mt-2 text-xs text-[var(--text-soft)]">
          Generated {data.generatedAtLabel}
        </p>
        <p className="mt-3 flex flex-wrap gap-2">
          <AdminButton
            href={reservationsHref}
            variant="secondary"
            size="sm"
          >
            Wallet Holds
          </AdminButton>
          <AdminButton href="/admin/alerts" variant="ghost" size="sm">
            System Alerts
          </AdminButton>
          <AdminButton
            href="/admin/reconciliation?filter=funds_reserved"
            variant="ghost"
            size="sm"
          >
            Stuck cases (funds reserved)
          </AdminButton>
        </p>
      </header>

      <section
        aria-label="Operations summary"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        data-operations-simple-summary="true"
      >
        <AdminKpiCard
          label="Issues needing attention"
          value={issuesNeedingAttention}
        />
        <AdminKpiCard
          label="Reserved wallet amount"
          value={reservedWalletAmount}
        />
        <AdminKpiCard label="Pending items" value={pendingItems} />
        <AdminKpiCard label="System warnings" value={systemWarnings} />
      </section>

      <section className={CARD_CLASS} aria-labelledby="ops-alerts-summary-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2
            id="ops-alerts-summary-heading"
            className="text-base font-semibold tracking-tight text-[var(--heading)]"
          >
            System Alerts summary
          </h2>
          <AdminStatusPill value={alertSummary.detectionStatus}>
            {alertSummary.detectionStatus}
          </AdminStatusPill>
        </div>
        {alertSummary.detectionStatus === "UNAVAILABLE" ? (
          <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="status">
            Alert detection is temporarily unavailable. Do not treat this as healthy.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <AdminKpiCard label="Active alerts" value={alertSummary.totalActive} />
            <AdminKpiCard label="Critical" value={alertSummary.criticalCount} />
            <AdminKpiCard label="High" value={alertSummary.highCount} />
            <AdminKpiCard
              label="Oldest active age"
              value={alertSummary.oldestActiveAgeLabel}
            />
          </div>
        )}
        <p className="mt-4 text-[11px] text-[var(--text-soft)]">
          Checked {alertSummary.checkedAtLabel} ·{" "}
          {alertSummary.freshness.replaceAll("_", " ")}
        </p>
        <div className="mt-3">
          <AdminButton href="/admin/alerts" variant="primary" size="sm">
            Open System Alerts
          </AdminButton>
        </div>
      </section>

      <section
        className={CARD_CLASS}
        aria-labelledby="ops-wallet-reservations-summary-heading"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2
            id="ops-wallet-reservations-summary-heading"
            className="text-base font-semibold tracking-tight text-[var(--heading)]"
          >
            Wallet Holds summary
          </h2>
        </div>
        {reservationSummary ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminKpiCard
                label="Open wallet holds"
                value={reservationSummary.openCount}
              />
              <AdminKpiCard
                label="Total reserved USD"
                value={reservationSummary.totalReservedUsdLabel}
              />
              <AdminKpiCard
                label="Stale reservations"
                value={reservationSummary.staleCount}
              />
              <AdminKpiCard
                label="Split payment holds"
                value={reservationSummary.splitCount}
              />
            </div>
            <p className="mt-4 text-[11px] text-[var(--text-soft)]">
              Checked {reservationSummary.checkedAtLabel} · stale ≥{" "}
              {reservationSummary.staleMinutes} minutes
              {reservationSummary.truncated
                ? " · inventory sample truncated"
                : ""}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-muted)]" role="status">
            Wallet Holds summary is temporarily unavailable. Open the inventory
            for a full check.
          </p>
        )}
        <div className="mt-3">
          <AdminButton href={reservationsHref} variant="primary" size="sm">
            Open Wallet Holds
          </AdminButton>
        </div>
      </section>

      <section className={CARD_CLASS} aria-labelledby="ops-warnings-heading">
        <h2
          id="ops-warnings-heading"
          className="text-base font-semibold tracking-tight text-[var(--heading)]"
        >
          Operational warnings
        </h2>
        <div className="mt-3">
          <WarningList warnings={data.warnings} />
        </div>
      </section>

      <section className={CARD_CLASS} aria-labelledby="ops-control-status-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2
            id="ops-control-status-heading"
            className="text-base font-semibold tracking-tight text-[var(--heading)]"
          >
            Transaction controls status
          </h2>
          <AdminStatusPill value={controls.overallTransactionsStatus}>
            {controls.overallTransactionsStatus}
          </AdminStatusPill>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {controls.controls.map((c) => (
            <div key={c.key} className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                {c.name}
              </p>
              <p className="mt-1">
                <AdminStatusPill value={c.state}>{c.state}</AdminStatusPill>
              </p>
            </div>
          ))}
          <Metric
            label="Guest checkout"
            value={controls.guestCheckoutStatus}
          />
        </div>
        <p className="mt-4 text-[11px] text-[var(--text-soft)]">
          Checked {controls.checkedAtLabel} ·{" "}
          {controls.freshness.replaceAll("_", " ")}
        </p>
      </section>
    </div>
  );
}

function OperationsDeferredView({
  data,
  whatsappSupport,
  simpaisaWalletOperators,
  safepayConfig,
  guestCheckoutConfig,
}: {
  data: OperationsHealthDashboard;
  whatsappSupport: Awaited<ReturnType<typeof getAdminWhatsAppSupportView>>;
  simpaisaWalletOperators: Awaited<
    ReturnType<typeof getAdminSimpaisaWalletOperatorView>
  >;
  safepayConfig: {
    enabled: boolean;
    updatedAt: string | null;
    updatedByEmail: string | null;
  };
  guestCheckoutConfig: {
    enabled: boolean;
    dbEnabled: boolean;
    envForcedOff: boolean;
    updatedAt: string | null;
  };
}) {
  const app = data.applicationDatabase;
  const recon = data.reconciliation;
  const email = data.email;
  const provider = data.provider;
  const payment = data.payment;
  const security = data.security;
  const controls = data.operationalControls;

  return (
    <div className="min-w-0 space-y-8">
      <OperationalControlsPanel
        controls={controls.controls}
        overallStatus={controls.overallTransactionsStatus}
        guestCheckoutStatus={controls.guestCheckoutStatus}
      />

      <WhatsAppSupportPanel initial={whatsappSupport} />

      <SimpaisaWalletOperatorsPanel initial={simpaisaWalletOperators} />

      <SafepayConfigPanel initial={safepayConfig} />

      <GuestCheckoutConfigPanel initial={guestCheckoutConfig} />

      <ManualPaymentConfigPanel />

      <ProviderWalletPanel />

      <RunAlertNotificationsPanel />

      <div className="grid gap-4 lg:grid-cols-2">
        <HealthCard
          title="Application & database"
          status={app.databaseStatus}
          checkedAtLabel={app.checkedAtLabel}
          freshness={app.freshness}
        >
          <Metric label="Application" value={app.applicationStatus} />
          <Metric label="Database" value={app.databaseStatus} />
          <Metric
            label="DB latency"
            value={
              app.databaseLatencyMs == null ? "—" : `${app.databaseLatencyMs} ms`
            }
          />
          <Metric label="Environment" value={app.environmentLabel} />
          <Metric
            label="Deployment version"
            value={app.deploymentVersion ?? "Unavailable"}
          />
        </HealthCard>

        <HealthCard
          title="Reconciliation operations"
          checkedAtLabel={recon.checkedAtLabel}
          freshness={recon.freshness}
          status={
            recon.criticalPriorityCount > 0
              ? "DEGRADED"
              : recon.needActionCount > 0
                ? "DEGRADED"
                : "HEALTHY"
          }
        >
          <Metric label="Need action" value={recon.needActionCount} />
          <Metric label="Waiting" value={recon.waitingCount} />
          <Metric label="Open (unlocked)" value={recon.openCount} />
          <Metric label="Locked" value={recon.lockedCount} />
          <Metric label="Resolved (sample)" value={recon.resolvedCount} />
          <Metric label="HIGH priority" value={recon.highPriorityCount} />
          <Metric label="CRITICAL priority" value={recon.criticalPriorityCount} />
          <Metric
            label="Provider uncertain"
            value={recon.providerUncertainCount}
          />
          <Metric
            label="Finalization failed"
            value={recon.finalizationFailedCount}
          />
          <Metric label="Refund pending" value={recon.refundPendingCount} />
          <Metric label="Failed emails" value={recon.failedEmailCount} />
          <Metric label="ICCID pending/conflict" value={recon.iccidPendingCount} />
          <Metric
            label="Oldest unresolved age"
            value={recon.oldestUnresolvedAgeLabel}
          />
          <Metric
            label="Refresh/recovery in progress"
            value={recon.refreshOrRecoveryInProgressCount}
          />
          {recon.truncated ? (
            <p className="sm:col-span-2 text-xs text-[var(--text-muted)]">
              Counts may be truncated for large workloads. Open Stuck Cases for
              the full filtered list.
            </p>
          ) : null}
          <div className="sm:col-span-2">
            <AdminButton href="/admin/reconciliation" variant="primary" size="sm">
              Open Stuck Cases
            </AdminButton>
          </div>
        </HealthCard>

        <HealthCard
          title="Email & notifications"
          status={email.smtpOverallStatus}
          checkedAtLabel={email.checkedAtLabel}
          freshness={email.freshness}
        >
          <Metric label="SMTP overall" value={email.smtpOverallStatus} />
          <Metric label="Security SMTP" value={email.securitySmtpStatus} />
          <Metric label="Orders SMTP" value={email.ordersSmtpStatus} />
          <Metric label="Billing SMTP" value={email.billingSmtpStatus} />
          <Metric label="Support SMTP" value={email.supportSmtpStatus} />
          <Metric
            label="Order email failures"
            value={email.orderEmailFailureCount}
          />
          <Metric
            label="Wallet notification failures"
            value={email.walletNotificationFailureCount}
          />
          <Metric
            label="Not-configured emails"
            value={email.notConfiguredEmailCount}
          />
          <Metric
            label="Oldest unresolved email age"
            value={email.oldestUnresolvedEmailAgeLabel}
          />
          <Metric label="Latest success" value={email.latestSuccessLabel} />
          <Metric label="Latest failure" value={email.latestFailureLabel} />
        </HealthCard>

        <HealthCard
          title="VeSIM / provider readiness"
          status={provider.environmentStatus}
          checkedAtLabel={provider.checkedAtLabel}
          freshness={provider.freshness}
        >
          <Metric label="Environment status" value={provider.environmentStatus} />
          <Metric label="Mode" value={provider.modeLabel} />
          <Metric
            label="Configuration"
            value={provider.configurationValid ? "valid" : "invalid"}
          />
          <Metric label="Broker host class" value={provider.brokerHostClass} />
          <Metric
            label="Latest success observation"
            value={provider.latestSuccessfulObservationLabel}
          />
          <Metric
            label="Latest failure/uncertainty"
            value={provider.latestFailureOrUncertaintyLabel}
          />
          <Metric
            label="Provider-uncertain cases"
            value={provider.providerUncertainCount}
          />
          <Metric
            label="Refresh in progress"
            value={provider.refreshInProgressCount}
          />
          <Metric
            label="Provider balance"
            value={provider.balanceSupport}
          />
        </HealthCard>

        <HealthCard
          title="Payment gateway readiness"
          status={payment.integrationStatus}
          checkedAtLabel={payment.checkedAtLabel}
          freshness={payment.freshness}
        >
          <Metric label="Integration" value={payment.integrationStatus} />
          <Metric
            label="Production credentials"
            value={payment.productionCredentials}
          />
          <Metric
            label="Webhook verification"
            value={payment.webhookVerification}
          />
          <Metric
            label="Payment reconciliation"
            value={payment.paymentReconciliation}
          />
          <Metric label="Guest checkout" value={payment.guestCheckout} />
        </HealthCard>

        <HealthCard
          title="Security & production readiness"
          checkedAtLabel={security.checkedAtLabel}
          freshness={security.freshness}
        >
          <Metric label="AUTH_SECRET" value={security.authSecretConfigured} />
          <Metric
            label="ICCID encryption key"
            value={security.iccidEncryptionConfigured}
          />
          <Metric label="AUTH_URL secure" value={security.authUrlSecure} />
          <Metric label="HSTS expectation" value={security.hstsExpectation} />
          <Metric label="CSP mode" value={security.cspMode} />
          <Metric label="Security SMTP" value={security.securitySmtpConfigured} />
          <Metric label="Orders SMTP" value={security.ordersSmtpConfigured} />
          <Metric label="Billing SMTP" value={security.billingSmtpConfigured} />
          <Metric label="Support SMTP" value={security.supportSmtpConfigured} />
          <Metric
            label="All SMTP channels"
            value={security.allSmtpChannelsConfigured}
          />
          <Metric label="Google OAuth" value={security.googleOAuthConfigured} />
          <Metric
            label="VeSIM configuration"
            value={security.vesimConfigurationValid}
          />
          <Metric
            label="Guest checkout enabled"
            value={security.guestCheckoutEnabled}
          />
          <Metric label="Environment" value={security.environmentLabel} />
          <Metric
            label="Deployment version"
            value={security.deploymentVersion ?? "Unavailable"}
          />
          <Metric
            label="Latest migration"
            value={security.latestMigrationName ?? "Unavailable"}
          />
          <Metric
            label="Migration finished"
            value={security.latestMigrationFinishedLabel}
          />
        </HealthCard>
      </div>
    </div>
  );
}

function PriorityFallback() {
  return (
    <div
      className={`${CARD_CLASS} px-5 py-8`}
      role="status"
      aria-busy="true"
    >
      <p className="text-sm font-medium text-[var(--heading)]">
        Loading operations KPIs and alerts…
      </p>
    </div>
  );
}

function DeferredFallback() {
  return (
    <div
      className={`${CARD_CLASS} px-5 py-8`}
      role="status"
      aria-busy="true"
    >
      <p className="text-sm font-medium text-[var(--heading)]">
        Loading controls and detailed health cards…
      </p>
    </div>
  );
}

async function OperationsPrioritySection() {
  let data: OperationsHealthDashboard | null = null;
  let alertSummary: MonitoringAlertSummary | null = null;
  let reservationSummary: WalletReservationMonitorDashboard | null = null;
  let failed = false;
  try {
    const [health, alerts, reservations] = await Promise.all([
      loadOpsHealth(),
      loadAlertSummary(),
      loadReservationSummary().catch(() => null),
    ]);
    data = health;
    alertSummary = alerts;
    reservationSummary = reservations;
  } catch {
    failed = true;
  }

  if (failed || !data || !alertSummary) {
    return (
      <div className="min-w-0 space-y-6">
        <header className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">
            Operations Dashboard
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)]">
            System health and safe runtime pause switches.
          </p>
        </header>
        <div
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-5 py-8"
          role="status"
        >
          <p className="text-sm font-medium text-[var(--heading)]">
            {UNAVAILABLE}
          </p>
        </div>
      </div>
    );
  }

  return (
    <OperationsPriorityView
      data={data}
      alertSummary={alertSummary}
      reservationSummary={reservationSummary}
    />
  );
}

async function OperationsDeferredSection() {
  let data: OperationsHealthDashboard | null = null;
  let whatsappSupport: Awaited<
    ReturnType<typeof getAdminWhatsAppSupportView>
  > | null = null;
  let simpaisaWalletOperators: Awaited<
    ReturnType<typeof getAdminSimpaisaWalletOperatorView>
  > | null = null;
  let safepayConfig: {
    enabled: boolean;
    updatedAt: string | null;
    updatedByEmail: string | null;
  } = { enabled: false, updatedAt: null, updatedByEmail: null };
  let guestCheckoutConfig: {
    enabled: boolean;
    dbEnabled: boolean;
    envForcedOff: boolean;
    updatedAt: string | null;
  } = {
    enabled: true,
    dbEnabled: true,
    envForcedOff: false,
    updatedAt: null,
  };
  let failed = false;
  try {
    const [health, whatsapp, operators, safepayRow, guestView] =
      await Promise.all([
        loadOpsHealth(),
        getAdminWhatsAppSupportView(),
        getAdminSimpaisaWalletOperatorView(),
        prisma.safepayConfig.findUnique({
          where: { id: "default" },
          select: { enabled: true, updatedAt: true },
        }),
        getGuestCheckoutConfigView(),
      ]);
    data = health;
    whatsappSupport = whatsapp;
    simpaisaWalletOperators = operators;
    safepayConfig = {
      enabled: safepayRow?.enabled ?? false,
      updatedAt: safepayRow?.updatedAt?.toISOString() ?? null,
      updatedByEmail: null,
    };
    guestCheckoutConfig = guestView;
  } catch {
    failed = true;
  }

  if (!failed && data && whatsappSupport && simpaisaWalletOperators) {
    return (
      <OperationsDeferredView
        data={data}
        whatsappSupport={whatsappSupport}
        simpaisaWalletOperators={simpaisaWalletOperators}
        safepayConfig={safepayConfig}
        guestCheckoutConfig={guestCheckoutConfig}
      />
    );
  }

  try {
    const [whatsapp, operators] = await Promise.all([
      getAdminWhatsAppSupportView(),
      getAdminSimpaisaWalletOperatorView(),
    ]);
    return (
      <div className="min-w-0 space-y-8">
        <WhatsAppSupportPanel initial={whatsapp} />
        <SimpaisaWalletOperatorsPanel initial={operators} />
      </div>
    );
  } catch {
    return null;
  }
}

export default async function AdminOperationsPage() {
  await requireActiveAdminForOperations();

  return (
    <div className="min-w-0 space-y-8">
      <Suspense fallback={<PriorityFallback />}>
        <OperationsPrioritySection />
      </Suspense>
      <Suspense fallback={<DeferredFallback />}>
        <OperationsDeferredSection />
      </Suspense>
    </div>
  );
}