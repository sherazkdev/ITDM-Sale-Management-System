import { Prisma } from "@prisma/client";
import { sumDecimals } from "../../shared/money/decimal-math.js";

export const invoiceOrderRelations = {
  contract: { select: { contractId: true, contractNumber: true, currency: true, accountAssignmentCategory: true } },
} satisfies Prisma.PurchaseOrderInclude;

export function invoiceFilters(search?: string, paymentStatus?: string): Prisma.InvoiceWhereInput {
  const term = search?.trim();
  const matches = term ? { contains: term, mode: "insensitive" } as const : undefined;
  return {
    paymentStatus: paymentStatus?.trim() || undefined,
    ...(matches && { OR: [
      { invoiceNumber: matches },
      { purchaseOrder: { poNumber: matches } },
      { serviceOrderNumber: matches },
    ] }),
  };
}

export function invoiceAccounting(invoice: Prisma.InvoiceGetPayload<{
  include: { purchaseOrder: { include: typeof invoiceOrderRelations } };
}>) {
  const order = invoice.purchaseOrder;
  return {
    orderReference: order?.poNumber ?? invoice.serviceOrderNumber,
    plant: invoice.plant ?? order?.plant ?? null,
    accountAssignmentCategory: invoice.accountAssignmentCategory ?? order?.contract?.accountAssignmentCategory ?? null,
    glAccountOrCostCenter: invoice.glAccountOrCostCenter ?? order?.glAccountOrCostCenter ?? null,
    orderNetwork: invoice.orderNetwork ?? order?.orderNetwork ?? null,
  };
}

export function invoiceTotals(invoice: {
  currency: string;
  invoiceAmount: Prisma.Decimal;
}, payments: { currency: string; amount: Prisma.Decimal }[]) {
  // Old or imported payment rows in another currency need reconciliation before these totals can be stated.
  const currency = invoice.currency.trim().toUpperCase();
  const sameCurrency = payments.every((payment) => payment.currency.trim().toUpperCase() === currency);
  const paidTotal = sameCurrency ? sumDecimals(payments.map((payment) => payment.amount)) : null;
  return {
    totalValue: invoice.invoiceAmount,
    paidTotal,
    outstanding: paidTotal === null ? null : Prisma.Decimal.max(0, invoice.invoiceAmount.sub(paidTotal)),
  };
}

export function invoiceWorkflowStatus(onHold: boolean, totals: ReturnType<typeof invoiceTotals>) {
  if (totals.paidTotal?.gt(0) && totals.paidTotal.gte(totals.totalValue)) return "Paid";
  return onHold ? "Hold" : "Under Process";
}
