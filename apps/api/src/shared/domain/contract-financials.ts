import { Prisma } from "@prisma/client";
import { toDecimal } from "../money/decimal-math.js";

/**
 * Phase 04 — contract utilisation (client-confirmed direction):
 *  - POSTED invoices consume the contract (draft invoices never do).
 *  - Payments change Paid / Outstanding only — they never reduce "remaining uninvoiced" again.
 *  - Amounts in different currencies are never summed together; only invoices in the contract
 *    currency reduce the contract remaining. Other currencies are reported separately.
 */
export type ContractInvoiceRow = {
  invoiceId: bigint;
  invoiceNumber: string;
  currency: string;
  invoiceAmount: Prisma.Decimal | number | string;
  postedAt: Date | null;
  payments: Array<{ amount: Prisma.Decimal | number | string }>;
};

export type CurrencyBucket = {
  currency: string;
  postedInvoiced: string;
  draftInvoiced: string;
  paid: string;
  outstanding: string;
  postedInvoiceCount: number;
  draftInvoiceCount: number;
};

export function summarizeContractFinancials(input: {
  contractValue: Prisma.Decimal | number | string | null;
  contractCurrency: string | null;
  invoices: ContractInvoiceRow[];
}) {
  const buckets = new Map<
    string,
    { posted: Prisma.Decimal; draft: Prisma.Decimal; paid: Prisma.Decimal; postedCount: number; draftCount: number }
  >();
  const seen = new Set<string>();
  for (const inv of input.invoices) {
    const id = String(inv.invoiceId);
    if (seen.has(id)) continue; // distinct qualifying invoices only
    seen.add(id);
    const currency = inv.currency.trim().toUpperCase();
    const b = buckets.get(currency) ?? {
      posted: toDecimal(0),
      draft: toDecimal(0),
      paid: toDecimal(0),
      postedCount: 0,
      draftCount: 0,
    };
    const amount = toDecimal(inv.invoiceAmount);
    if (inv.postedAt) {
      b.posted = b.posted.add(amount);
      b.postedCount += 1;
      for (const p of inv.payments) b.paid = b.paid.add(toDecimal(p.amount));
    } else {
      b.draft = b.draft.add(amount);
      b.draftCount += 1;
    }
    buckets.set(currency, b);
  }

  const byCurrency: CurrencyBucket[] = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, b]) => ({
      currency,
      postedInvoiced: b.posted.toFixed(2),
      draftInvoiced: b.draft.toFixed(2),
      paid: b.paid.toFixed(2),
      outstanding: b.posted.sub(b.paid).toFixed(2),
      postedInvoiceCount: b.postedCount,
      draftInvoiceCount: b.draftCount,
    }));

  const contractCurrency = input.contractCurrency?.trim().toUpperCase() || null;
  const inContract = contractCurrency ? buckets.get(contractCurrency) : undefined;
  const contractValue = input.contractValue === null ? null : toDecimal(input.contractValue);
  const postedInContractCurrency = inContract?.posted ?? toDecimal(0);
  const remainingUninvoiced =
    contractValue !== null && contractCurrency ? contractValue.sub(postedInContractCurrency) : null;
  const otherCurrencies = byCurrency.filter((b) => b.currency !== contractCurrency).map((b) => b.currency);
  const mixedCurrency = contractCurrency !== null &&
    byCurrency.some((bucket) => bucket.currency !== contractCurrency && bucket.postedInvoiceCount > 0);

  return {
    contractCurrency,
    contractTotal: contractValue?.toFixed(2) ?? null,
    postedInvoiced: contractCurrency ? postedInContractCurrency.toFixed(2) : null,
    paid: contractCurrency ? (inContract?.paid ?? toDecimal(0)).toFixed(2) : null,
    outstanding: contractCurrency
      ? postedInContractCurrency.sub(inContract?.paid ?? toDecimal(0)).toFixed(2)
      : null,
    draftInvoiced: contractCurrency ? (inContract?.draft ?? toDecimal(0)).toFixed(2) : null,
    remainingUninvoiced: remainingUninvoiced?.toFixed(2) ?? null,
    remainingValue: mixedCurrency ? null : remainingUninvoiced?.toFixed(2) ?? null,
    mixedCurrency,
    /** Posted invoices exceed the contract value — reported, not blocked (override policy unconfirmed). */
    overInvoiced: remainingUninvoiced !== null && remainingUninvoiced.lessThan(0),
    byCurrency,
    otherCurrencies,
    notes: [
      ...(contractCurrency ? [] : ["Contract currency not set — totals are shown per invoice currency only."]),
      ...(contractValue === null ? ["Contract value not recorded — remaining uninvoiced cannot be computed."] : []),
      ...(otherCurrencies.length > 0 && contractCurrency
        ? [`Invoices in ${otherCurrencies.join(", ")} are listed separately and do not reduce the ${contractCurrency} contract remaining.`]
        : []),
    ],
  };
}
