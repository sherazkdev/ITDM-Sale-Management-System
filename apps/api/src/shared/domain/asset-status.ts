/** PROPOSED lifecycle states (D11 not client-approved). Issuance/return transitions enforced in P09 service. */
export const AssetStatus = {
  inStock: "IN_STOCK",
  issued: "ISSUED",
  underMaintenance: "UNDER_MAINTENANCE",
  retired: "RETIRED",
  /** Phase 02 — "Dispose Off" (sold/scrapped/handed over). Terminal. */
  disposed: "DISPOSED",
  /** Phase 02 — "Write-Off" (lost/damaged beyond repair). Terminal. */
  writtenOff: "WRITTEN_OFF",
} as const;

export type AssetStatusValue = (typeof AssetStatus)[keyof typeof AssetStatus];

/** Terminal states: no return, issue or status change can resurrect these assets. */
export const TERMINAL_ASSET_STATUSES: ReadonlySet<string> = new Set([
  AssetStatus.retired,
  AssetStatus.disposed,
  AssetStatus.writtenOff,
]);

/**
 * Phase 02 manual transitions (Update Status / Dispose Off / Write-Off).
 * ISSUED is deliberately absent as a source: custody must be closed by the Return workflow first,
 * and ISSUED can never be a manual target (only the Issue workflow sets it).
 */
const MANUAL_TRANSITIONS: Record<string, readonly string[]> = {
  [AssetStatus.inStock]: [AssetStatus.underMaintenance, AssetStatus.disposed, AssetStatus.writtenOff],
  [AssetStatus.underMaintenance]: [AssetStatus.inStock, AssetStatus.disposed, AssetStatus.writtenOff],
};

export const MANUAL_STATUS_TARGETS = [
  AssetStatus.inStock,
  AssetStatus.underMaintenance,
  AssetStatus.disposed,
  AssetStatus.writtenOff,
] as const;

export function canManuallyTransition(from: string, to: string): boolean {
  return (MANUAL_TRANSITIONS[from] ?? []).includes(to);
}

/** Dispose Off and Write-Off require a recorded reason. */
export function transitionRequiresReason(to: string): boolean {
  return to === AssetStatus.disposed || to === AssetStatus.writtenOff;
}

export function normalizeAssetCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function canRetireFromStatus(status: string): boolean {
  return status === AssetStatus.inStock;
}

export function assertIssueEligible(status: string): void {
  if (status !== AssetStatus.inStock) {
    throw new Error(`Asset not issue-eligible: ${status}`);
  }
}

export function assertReturnEligible(status: string): void {
  if (status !== AssetStatus.issued) {
    throw new Error(`Asset not return-eligible: ${status}`);
  }
}
