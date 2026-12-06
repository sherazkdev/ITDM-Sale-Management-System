import { describe, expect, it } from "vitest";
import { formatCurrency } from "../src/lib/utils";
import { createPurchaseOrderSchema } from "../src/lib/validators/purchase-order";
import { ITDMS_NAV } from "../src/config/itdms-navigation";

describe("Client correction regression", () => {
  it("keeps procurement workflows adjacent and removes category navigation", () => {
    const procurement = ITDMS_NAV.find(section => section.title === "Procurement")!;
    expect(procurement.items.map(item => item.href)).toEqual(["/vendors", "/purchase-orders", "/low-value-orders", "/contracts"]);
    expect(ITDMS_NAV.flatMap(section => section.items).some(item => item.href === "/asset-categories")).toBe(false);
  });
  it("requires an explicit valid type without imposing a currency threshold", () => {
    const input = {poNumber: "TEST-1", vendorId: "1", poDate: "2026-12-04", currency: "PKR", lines: [{description: "Test service", lineType: "service", quantity: 1, unitPrice: 200000}]};
    expect(createPurchaseOrderSchema.safeParse(input).success).toBe(false);
    expect(createPurchaseOrderSchema.safeParse({...input, orderType: "INVALID"}).success).toBe(false);
    for (const orderType of ["PO", "LVO"]) expect(createPurchaseOrderSchema.safeParse({...input, orderType}).success).toBe(true);
  });
  it("editing USD to US, U and empty does not throw during currency preview", () => {
    for (const currency of ["USD", "US", "U", "", "P", "PK", "PKR", "??"]) expect(() => formatCurrency(200000, currency)).not.toThrow();
    expect(formatCurrency(10, "US")).toBe("10 US");
    expect(formatCurrency(10, "USD")).toContain("10");
  });
});
