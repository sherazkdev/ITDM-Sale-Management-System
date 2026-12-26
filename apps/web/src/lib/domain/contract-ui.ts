import { formatOrderCents, orderAmountCents } from "./po-classification";

export function formatContractValue(value?: string | null, currency?: string | null) {
  if (value == null) return "—";
  return currency ? formatOrderCents(orderAmountCents(value), currency) : `${value} (currency not set)`;
}
