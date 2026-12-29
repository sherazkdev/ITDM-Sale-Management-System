import { describe, expect, it } from "vitest";
import { createInvoiceSchema, recordPaymentSchema } from "@/lib/validators/invoice";
import { invoiceMoney } from "@/lib/domain/invoice-ui";
import { getWritePermissionForPath } from "@/config/route-write-permissions";
import { PermissionKeys } from "@/lib/permissions";

describe("Invoice Record", () => {
  it("preserves exact text amounts and requires one valid reference and a real date", () => {
    const data = { invoiceNumber: "IR-SO", invoiceDate: "2026-12-01", invoiceAmount: "9007199254740993.01",
      serviceOrderNumber: "SO-9", currency: "PKR", onHold: true, plant: "P002" };
    expect(createInvoiceSchema.parse(data).invoiceAmount).toBe(data.invoiceAmount);
    expect(invoiceMoney(data.invoiceAmount, "PKR")).toBe("PKR 9,007,199,254,740,993.01");
    expect(invoiceMoney(null, "PKR")).toBe("—");
    for (const invalid of [{ purchaseOrderId: "9" }, { currency: undefined }, { invoiceDate: "2026-02-29" },
      { invoiceAmount: "10.001" }, { plant: "P003" }]) {
      expect(createInvoiceSchema.safeParse({ ...data, ...invalid }).success).toBe(false);
    }
    expect(recordPaymentSchema.parse({ amount: "4000.01" }).amount).toBe("4000.01");
    expect(getWritePermissionForPath("/invoices/4/edit")).toBe(PermissionKeys.invoicesManage);
  });
});
