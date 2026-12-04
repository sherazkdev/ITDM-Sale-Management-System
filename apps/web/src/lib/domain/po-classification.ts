/**
 * Phase 03 — client-side PREVIEW of the server's LVO / PO rule (apps/api/src/shared/domain/po-classification.ts).
 * The server classifies authoritatively from saved lines using Decimal; this preview works in integer
 * cents so the boundary (USD 1,999.99 vs 2,000.00) matches for ordinary 2-decimal inputs.
 */
export const LVO_THRESHOLD_USD_CENTS = 200_000;

export type OrderPreview = {
  totalCents: number;
  usdCents: number | null;
  orderType: "LVO" | "PO" | null;
  basis: "USD_TOTAL" | "MANUAL_FX" | "NO_LINES" | "FX_REQUIRED";
};

/** Parses a plain decimal string/number into an exact scaled BigInt (no float math). */
function parseDecimal(v: unknown): { m: bigint; s: number } | null {
  const raw = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v ?? "").trim();
  if (!raw) return null;
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(raw);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const frac = match[3] ?? "";
  let m = BigInt((match[2] || "0") + frac) * sign;
  let s = frac.length - Number(match[4] ?? 0);
  if (s < 0) {
    m *= 10n ** BigInt(-s);
    s = 0;
  }
  return { m, s };
}

/** Rounds a scaled value to cents, half away from zero (PostgreSQL numeric / Decimal ROUND_HALF_UP). */
function toCentsExact(m: bigint, s: number): number {
  if (s <= 2) return Number(m * 10n ** BigInt(2 - s));
  const div = 10n ** BigInt(s - 2);
  const q = m / div;
  const r = m % div;
  const twice = (r < 0n ? -r : r) * 2n;
  const adj = twice >= div ? (m < 0n ? -1n : 1n) : 0n;
  return Number(q + adj);
}

function toCents(v: unknown): number {
  const d = parseDecimal(v);
  return d ? toCentsExact(d.m, d.s) : 0;
}

/** Exact quantity × unit price, rounded to cents like the API's Decimal(18,2) line subtotal. */
export function lineTotalCents(quantity: unknown, unitPrice: unknown): number {
  const q = parseDecimal(quantity);
  const p = parseDecimal(unitPrice);
  if (!q || !p) return 0;
  return toCentsExact(q.m * p.m, q.s + p.s);
}

export function previewOrderClassification(input: {
  lines: Array<{ quantity: unknown; unitPrice: unknown }>;
  currency: string;
  fxRateToUsd?: string | number | null;
}): OrderPreview {
  const totalCents = input.lines.reduce((acc, l) => acc + lineTotalCents(l.quantity, l.unitPrice), 0);
  if (totalCents <= 0) return { totalCents, usdCents: null, orderType: null, basis: "NO_LINES" };
  const currency = (input.currency || "").trim().toUpperCase();
  if (currency === "USD") {
    return {
      totalCents,
      usdCents: totalCents,
      orderType: totalCents < LVO_THRESHOLD_USD_CENTS ? "LVO" : "PO",
      basis: "USD_TOTAL",
    };
  }
  const rate = parseDecimal(input.fxRateToUsd);
  if (!rate || rate.m <= 0n) {
    return { totalCents, usdCents: null, orderType: null, basis: "FX_REQUIRED" };
  }
  // cents × rate, rounded half-up back to cents (server: total × rate → 2 dp ROUND_HALF_UP)
  const usdCents = toCentsExact(BigInt(totalCents) * rate.m, rate.s + 2);
  return {
    totalCents,
    usdCents,
    orderType: usdCents < LVO_THRESHOLD_USD_CENTS ? "LVO" : "PO",
    basis: "MANUAL_FX",
  };
}

export function orderTypeDisplay(orderType: "LVO" | "PO" | null | undefined, basis?: string): string {
  if (orderType === "LVO") return "LVO — Low Value Order";
  if (orderType === "PO") return "PO — Standard Purchase Order";
  if (basis === "FX_REQUIRED") return "Needs manual FX rate";
  return "Not classified (no lines)";
}

export function centsToAmount(cents: number): number {
  return cents / 100;
}

// Exported for unit tests.
export const __test = { toCents };
