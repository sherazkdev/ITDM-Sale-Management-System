import type { StatusKind } from "@/components/common/StatusPill";

export const ASSET_STATUS_LABELS: Record<string, string> = {
  IN_STOCK: "In stock",
  ISSUED: "Issued",
  UNDER_MAINTENANCE: "Under maintenance",
  RETIRED: "Retired",
  DISPOSED: "Disposed off",
  WRITTEN_OFF: "Written off",
};

/** Mirrors the API transition table (apps/api/src/shared/domain/asset-status.ts). */
export const MANUAL_ASSET_TRANSITIONS: Record<string, Array<"IN_STOCK" | "UNDER_MAINTENANCE" | "DISPOSED" | "WRITTEN_OFF">> = {
  IN_STOCK: ["UNDER_MAINTENANCE", "DISPOSED", "WRITTEN_OFF"],
  UNDER_MAINTENANCE: ["IN_STOCK", "DISPOSED", "WRITTEN_OFF"],
};

export function assetTransitionRequiresReason(to: string): boolean {
  return to === "DISPOSED" || to === "WRITTEN_OFF";
}

export function assetStatusToPill(status: string): StatusKind {
  switch (status) {
    case "IN_STOCK":
      return "active";
    case "ISSUED":
      return "in_progress";
    case "UNDER_MAINTENANCE":
      return "pending";
    case "RETIRED":
    case "DISPOSED":
    case "WRITTEN_OFF":
      return "inactive";
    default:
      return "draft";
  }
}
