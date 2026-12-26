import { describe, expect, it } from "vitest";
import { formatOrderCents, previewOrderClassification, previewExactOrderTotals, lineTotalCents } from "../src/lib/domain/po-classification";

it("keeps order cents exact beyond the safe integer range for Number", () => {
  const { totalCents } = previewExactOrderTotals({
    currency: "USD",
    lines: [{ quantity: "3", unitPrice: "1000000000000000.01" }],
  });
  expect(totalCents).toBe(300000000000000003n);
  expect(formatOrderCents(totalCents, "USD")).toBe("$3,000,000,000,000,000.03");
});
import { purchaseOrderStatusLabel } from "../src/lib/domain/purchase-order-ui";

describe("PO / LVO classification preview (mirrors API rule)", () => {
  it("USD 1,999.99 is LVO; USD 2,000.00 is PO", () => {
    expect(previewOrderClassification({ lines: [{ quantity: 1, unitPrice: 1999.99 }], currency: "USD" }).orderType).toBe("LVO");
    expect(previewOrderClassification({ lines: [{ quantity: 1, unitPrice: 2000 }], currency: "USD" }).orderType).toBe("PO");
    expect(
      previewOrderClassification({
        lines: [
          { quantity: 1, unitPrice: 1999.99 },
          { quantity: 1, unitPrice: 0.01 },
        ],
        currency: "usd",
      }).orderType,
    ).toBe("PO");
  });

  it("no lines → not classified; non-USD without a rate → needs FX", () => {
    expect(previewOrderClassification({ lines: [], currency: "USD" }).basis).toBe("NO_LINES");
    const pkr = previewOrderClassification({ lines: [{ quantity: 1, unitPrice: 500000 }], currency: "PKR" });
    expect(pkr.orderType).toBeNull();
    expect(pkr.basis).toBe("FX_REQUIRED");
  });

  it("non-USD uses the manual rate", () => {
    const r = previewOrderClassification({
      lines: [{ quantity: 1, unitPrice: 500000 }],
      currency: "PKR",
      fxRateToUsd: "0.0036",
    });
    expect(r.usdCents).toBe(180_000);
    expect(r.orderType).toBe("LVO");
  });

  it("line totals avoid float drift", () => {
    expect(lineTotalCents("3", "0.1")).toBe(30);
    expect(lineTotalCents("0.5", "19.99")).toBe(1000);
  });

  it("labels the stored APPROVED status as externally approved (no in-app approval)", () => {
    expect(purchaseOrderStatusLabel("APPROVED")).toMatch(/approved externally/i);
  });
});
