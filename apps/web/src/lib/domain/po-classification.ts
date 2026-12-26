/** Legacy threshold calculation; never authoritative for new or edited order types. */
/**
 * Retained legacy calculation for compatibility and currency previews. New order types
 * are explicit; callers must not use this calculation to choose or change a stored type.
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
  const exponent = Number(match[4] ?? 0);
  if (Math.abs(exponent) > 100) return null;
  let m = BigInt((match[2] || "0") + frac) * sign;
  let s = frac.length - exponent;
  if (s < 0) {
    m *= 10n ** BigInt(-s);
    s = 0;
  }
  return { m, s };
}

/** Rounds a scaled value to cents, half away from zero (PostgreSQL numeric / Decimal ROUND_HALF_UP). */
function toCentsExact(m: bigint, s: number): bigint {
  if (s <= 2) return m * 10n ** BigInt(2 - s);
  const div = 10n ** BigInt(s - 2);
  const q = m / div;
  const r = m % div;
  const twice = (r < 0n ? -r : r) * 2n;
  const adj = twice >= div ? (m < 0n ? -1n : 1n) : 0n;
  return q + adj;
}

function toCents(v: unknown): number {
  return Number(orderAmountCents(v));
}

export function orderAmountCents(v: unknown): bigint {
  const d = parseDecimal(v);
  return d ? toCentsExact(d.m, d.s) : 0n;
}

/** Exact quantity × unit price, rounded to cents like the API's Decimal(18,2) line subtotal. */
export function lineTotalCents(quantity: unknown, unitPrice: unknown): number {
  return Number(exactLineTotalCents(quantity, unitPrice));
}

export function exactLineTotalCents(quantity: unknown, unitPrice: unknown): bigint {
  const q = parseDecimal(quantity);
  const p = parseDecimal(unitPrice);
  if (!q || !p) return 0n;
  return toCentsExact(q.m * p.m, q.s + p.s);
}

type OrderPreviewInput = {
  lines: Array<{ quantity: unknown; unitPrice: unknown }>;
  currency: string;
  fxRateToUsd?: string | number | null;
};

export function previewOrderClassification(input: OrderPreviewInput): OrderPreview {
  const exact = previewExactOrderTotals(input);
  return {
    ...exact,
    totalCents: Number(exact.totalCents),
    usdCents: exact.usdCents === null ? null : Number(exact.usdCents),
  };
}

export function previewExactOrderTotals(input: OrderPreviewInput): Omit<OrderPreview, "totalCents" | "usdCents"> & {
  totalCents: bigint; usdCents: bigint | null;
} {
  const totalCents = input.lines.reduce((acc, l) => acc + exactLineTotalCents(l.quantity, l.unitPrice), 0n);
  if (totalCents <= 0n) return { totalCents, usdCents: null, orderType: null, basis: "NO_LINES" };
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
  const usdCents = toCentsExact(totalCents * rate.m, rate.s + 2);
  return {
    totalCents,
    usdCents,
    orderType: usdCents < LVO_THRESHOLD_USD_CENTS ? "LVO" : "PO",
    basis: "MANUAL_FX",
  };
}

export function formatOrderCents(cents: bigint, currency: string) {
  const fraction = (cents < 0n ? -cents : cents) % 100n;
  const digits = fraction === 0n ? 0 : 2;
  const validCurrency = /^[A-Z]{3}$/i.test(currency);
  const format = new Intl.NumberFormat("en-US", {
    ...(validCurrency ? { style: "currency", currency } : {}),
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  const amount = format.formatToParts(cents < 0n && cents > -100n ? -0 : cents / 100n)
    .map((part) => part.type === "fraction" ? fraction.toString().padStart(2, "0") : part.value).join("");
  return validCurrency ? amount : `${amount} ${currency}`.trim();
}

export function orderTypeDisplay(orderType: "LVO" | "PO" | null | undefined, basis?: string): string {
  if (orderType === "LVO") return "LVO — Low Value Order";
  if (orderType === "PO") return "PO — Standard Purchase Order";
  if (basis === "FX_REQUIRED") return "Needs manual FX rate";
  return "Historical type not recorded";
}

export function centsToAmount(cents: number): number {
  return cents / 100;
}

// Exported for unit tests.
export const __test = { toCents };
