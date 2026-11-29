/**
 * Site-wide maintenance gate — env only, no DB.
 * Enable with MAINTENANCE_MODE=true (exact string match).
 */

export function isMaintenanceModeEnabled(): boolean {
  return process.env.MAINTENANCE_MODE === "true";
}
