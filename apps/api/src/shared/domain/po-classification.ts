/** Legacy threshold calculation; never authoritative for new or edited order types. */
import { Prisma } from "@prisma/client";
import { toDecimal } from "../money/decimal-math.js";

/**
 * Legacy Phase 03 heuristic (not verified client policy): Low Value Order strictly below USD 2,000; standard PO at USD 2,000+.
 * Classification uses the SAVED line total (never a $0 header) and, for non-USD orders, only a
 * MANUALLY recorded FX rate. No live FX and no assumed USD/PKR rate.
 */
export const LVO_THRESHOLD_USD = new Prisma.Decimal(2000);
const FxDecimal = Prisma.Decimal.clone({ precision: 40 });

export const OrderType = {
  lowValue: "LVO",
  standard: "PO",
} as const;

export type OrderTypeValue = (typeof OrderType)[keyof typeof OrderType];

export type OrderClassification = {
  orderType: OrderTypeValue | null;
  usdEquivalentAmount: Prisma.Decimal | null;
  /** Machine-readable reason, also shown in the UI. */
  basis: "USD_TOTAL" | "MANUAL_FX" | "NO_LINES" | "FX_REQUIRED";
};

export function classifyOrder(input: {
  totalAmount: Prisma.Decimal | number | string;
  currency: string;
  fxRateToUsd?: Prisma.Decimal | number | string | null;
}): OrderClassification {
  const total = toDecimal(input.totalAmount);
  if (total.lessThanOrEqualTo(0)) {
    return { orderType: null, usdEquivalentAmount: null, basis: "NO_LINES" };
  }
  let usd: Prisma.Decimal;
  let basis: OrderClassification["basis"];
  if (input.currency.trim().toUpperCase() === "USD") {
    usd = total;
    basis = "USD_TOTAL";
  } else {
    if (input.fxRateToUsd === null || input.fxRateToUsd === undefined) {
      return { orderType: null, usdEquivalentAmount: null, basis: "FX_REQUIRED" };
    }
    const rate = toDecimal(input.fxRateToUsd);
    if (rate.lessThanOrEqualTo(0)) {
      return { orderType: null, usdEquivalentAmount: null, basis: "FX_REQUIRED" };
    }
    usd = new FxDecimal(total.toString()).mul(rate.toString());
    basis = "MANUAL_FX";
  }
  const rounded = usd.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    orderType: rounded.lessThan(LVO_THRESHOLD_USD) ? OrderType.lowValue : OrderType.standard,
    usdEquivalentAmount: rounded,
    basis,
  };
}
