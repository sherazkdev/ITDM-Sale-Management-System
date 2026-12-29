import { Prisma } from "@prisma/client";
import { BudgetTransactionType, REPORTING_CURRENCY } from "./financial-rules.js";
import { sumDecimals, toDecimal } from "../money/decimal-math.js";

export type BudgetLedgerRow = {
  amountUsdReporting: Prisma.Decimal | null;
  transactionType: string;
};

const DisplayDecimal = Prisma.Decimal.clone({ precision: 48 });

/** Manual display equivalents per one USD. They never enter the invoice or payment ledger. */
export function budgetDisplayTotals(input: {
  allocatedAmount: Prisma.Decimal;
  currency: string;
  pkrPerUsd: Prisma.Decimal | null;
  plnPerUsd: Prisma.Decimal | null;
}) {
  const amount = input.currency.toUpperCase() === REPORTING_CURRENCY
    ? new DisplayDecimal(input.allocatedAmount.toString())
    : null;
  return {
    totalBudgetPkr: amount && input.pkrPerUsd ? amount.mul(input.pkrPerUsd.toString()).toFixed(2) : null,
    totalBudgetPln: amount && input.plnPerUsd ? amount.mul(input.plnPerUsd.toString()).toFixed(2) : null,
  };
}

export function localOverBudgetWarning(allocatedUsd: Prisma.Decimal | null, utilizedUsd: Prisma.Decimal) {
  return allocatedUsd && utilizedUsd.gt(allocatedUsd)
    ? "Over USD allocation. Posting continues under the provisional local review policy."
    : null;
}

export function sumUsdReportingByType(
  txs: BudgetLedgerRow[],
  type: string,
): { total: Prisma.Decimal; hasProvisional: boolean } {
  let hasProvisional = false;
  const values: Prisma.Decimal[] = [];
  for (const t of txs) {
    if (t.transactionType !== type) {
      continue;
    }
    if (t.amountUsdReporting === null) {
      hasProvisional = true;
      continue;
    }
    values.push(toDecimal(t.amountUsdReporting));
  }
  return { total: sumDecimals(values), hasProvisional };
}

/**
 * Existing posting-based budget ledger:
 * - Utilized = posted invoice commitments (COMMITTED_INVOICE), USD reporting amounts only
 * - Actual = payment expenditure (ACTUAL_PAYMENT), USD at manual payment-date FX
 * - Remaining = Allocated USD − Utilized (payments do not reduce remaining again)
 */
export function computeBudgetUsdMetrics(input: {
  allocatedAmount: Prisma.Decimal;
  currency: string;
  transactions: BudgetLedgerRow[];
}) {
  const utilized = sumUsdReportingByType(
    input.transactions,
    BudgetTransactionType.committedInvoice,
  );
  const actual = sumUsdReportingByType(
    input.transactions,
    BudgetTransactionType.actualPayment,
  );

  const allocatedUsd =
    input.currency.toUpperCase() === REPORTING_CURRENCY ? toDecimal(input.allocatedAmount) : null;

  const utilizedUsd = utilized.total;
  const actualUsd = actual.total;

  const remainingUsd =
    allocatedUsd !== null && !utilized.hasProvisional
      ? allocatedUsd.sub(utilizedUsd)
      : null;

  const utilizationPercent =
    allocatedUsd !== null && allocatedUsd.greaterThan(0) && !utilized.hasProvisional
      ? utilizedUsd.div(allocatedUsd).mul(100).toDecimalPlaces(2)
      : null;

  return {
    allocatedUsd,
    utilizedUsd,
    actualUsd,
    committedUsd: utilizedUsd,
    actualPaidUsd: actualUsd,
    remainingUsd,
    utilizationPercent,
    committedUsdProvisional: utilized.hasProvisional,
    actualUsdProvisional: actual.hasProvisional,
    provisionalNote:
      utilized.hasProvisional || allocatedUsd === null
        ? "Utilized or remaining USD figures require USD allocation currency and manual post-time FX for non-USD invoices."
        : null,
    semanticsNote:
      "Utilized USD is the sum of posted invoice commitments. Actual USD is summed payment expenditure at manual payment-date FX. Remaining USD = allocated − utilized; payments do not reduce remaining again.",
  };
}
