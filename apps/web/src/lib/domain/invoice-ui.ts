import type { StatusKind } from "@/components/common/StatusPill";

export function invoiceMoney(value: string | null | undefined, currency: string | undefined) {
  if (!value || !/^\d+(\.\d{1,2})?$/.test(value)) return "—";
  const [whole = "0", cents = ""] = value.split(".");
  const amount = `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents.padEnd(2, "0")}`;
  return currency ? `${currency.trim()} ${amount}` : amount;
}

export const INVOICE_PAYMENT_LABELS: Record<string, string> = {
  UNPAID: "Unpaid",
  PARTIAL: "Partial",
  PAID: "Paid",
};

export function invoicePaymentToPill(status: string): StatusKind {
  switch (status) {
    case "PAID":
      return "active";
    case "PARTIAL":
      return "pending";
    case "UNPAID":
    default:
      return "draft";
  }
}
