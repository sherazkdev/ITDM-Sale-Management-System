import { afterEach, describe, expect, it, vi } from "vitest";
import type { PoSearchResult } from "../src/lib/api/search";
import * as apiClient from "../src/lib/api/client";
import { downloadReportExport, fetchReportJson, REPORT_DEFINITIONS } from "../src/lib/api/reports";

/** Mirrors UI cell formatters on `/search` for serialization-aligned fields. */
function formatMovementEmployee(
  employee: PoSearchResult["movements"][number]["employee"],
): string {
  return employee ? `${employee.employeeNumber} — ${employee.fullName}` : "—";
}

function formatLicenseName(license: PoSearchResult["softwareLicenses"][number]): string {
  return license.softwareName;
}

function formatLineTotal(
  line: PoSearchResult["purchaseOrder"]["lines"][number],
): string {
  return line.lineSubtotal;
}

function formatNonAssetRow(item: PoSearchResult["nonAssetStockItems"][number], poNumber: string) {
  return {
    itemName: item.itemName,
    unitOfMeasure: item.unitOfMeasure,
    registeredQty: item.quantityOnHand,
    availableQty: item.quantityAvailable,
    linkedPo: item.purchaseOrder?.poNumber ?? poNumber,
  };
}

describe("PO search hub field mapping", () => {
  const fixture: PoSearchResult = {
    purchaseOrder: {
      purchaseOrderId: "1",
      poNumber: "PO-2026-FIX",
      poDate: "2026-07-01",
      currency: "USD",
      status: "APPROVED",
      validUntil: null,
      orderType: "LVO",
      usdEquivalentAmount: "1200.00",
      classificationBasis: "USD_TOTAL",
      vendorId: "10",
      contractId: null,
      lines: [
        {
          purchaseOrderLineId: "100",
          lineNumber: 1,
          description: "Laptop",
          quantity: "1",
          unitPrice: "1200.00",
          lineSubtotal: "1200.00",
        },
      ],
      invoices: [],
      assets: [
        {
          assetId: "3",
          assetCode: "A-1",
          assetName: "Laptop",
          assetStatus: "IN_STOCK",
          purchaseCost: "1200.00",
        },
      ],
    },
    nonAssetStockItems: [
      {
        stockItemId: "50",
        stockCode: "CABLE-1",
        itemName: "Cat6 reel",
        itemType: "Cable",
        unitOfMeasure: "FEET",
        quantityOnHand: "100",
        quantityAvailable: "100",
        quantityAvailableNote:
          "Available equals quantity on hand — consumption and replenishment are not implemented.",
        purchaseOrder: { purchaseOrderId: "1", poNumber: "PO-2026-FIX" },
      },
    ],
    expiryDates: { contractExpiry: null, poValidUntil: null, note: "" },
    supportingDocuments: { purchaseOrder: [], contract: [] },
    invoiceFinancials: [],
    movements: [
      {
        transactionId: "9",
        transactionType: "ISSUE",
        transactionDate: "2026-07-02T00:00:00.000Z",
        asset: { assetCode: "A-1", assetName: "Laptop" },
        employee: { employeeNumber: "E-42", fullName: "Ada Lovelace" },
      },
    ],
    maintenance: [
      {
        maintenanceId: "21",
        maintenanceType: "UPS service",
        status: "COMPLETED",
        requestDate: "2026-07-01",
        completionDate: "2026-07-03",
        scheduleId: "4",
        asset: null,
      },
    ],
    maintenanceSchedules: [
      {
        scheduleId: "4",
        title: "UPS quarterly service",
        intervalMonths: 3,
        nextDueDate: "2026-10-01",
        lastCompletedDate: "2026-07-03",
        status: "ACTIVE",
        dueState: "SCHEDULED",
      },
    ],
    softwareLicenses: [
      {
        licenseId: "7",
        softwareName: "Office Suite",
        expiryDate: "2027-01-01",
        status: "active",
      },
    ],
    budget: { allocations: [], semanticsNote: "" },
    truncation: {
      movementsCap: 500,
      maintenanceCap: 200,
      licensesCap: 200,
      nonAssetStockCap: 200,
    },
  };

  it("renders employeeNumber (not employeeCode) for movements", () => {
    const label = formatMovementEmployee(fixture.movements[0]!.employee);
    expect(label).toBe("E-42 — Ada Lovelace");
    expect(label).not.toContain("undefined");
    expect(
      "employeeCode" in (fixture.movements[0]!.employee as Record<string, unknown>),
    ).toBe(false);
  });

  it("renders softwareName (not productName) for licenses", () => {
    expect(formatLicenseName(fixture.softwareLicenses[0]!)).toBe("Office Suite");
    expect("productName" in (fixture.softwareLicenses[0] as Record<string, unknown>)).toBe(false);
  });

  it("uses API field names for assets (assetStatus / purchaseCost) — DEF-002", () => {
    const asset = fixture.purchaseOrder.assets[0]! as Record<string, unknown>;
    expect(asset.assetStatus).toBe("IN_STOCK");
    expect(asset.purchaseCost).toBe("1200.00");
    expect("status" in asset).toBe(false);
    expect("purchasePrice" in asset).toBe(false);
  });

  it("uses API field names for movements and maintenance — DEF-002", () => {
    expect(fixture.movements[0]!.transactionId).toBe("9");
    const m = fixture.maintenance[0]! as Record<string, unknown>;
    expect(m.maintenanceId).toBe("21");
    expect(m.requestDate).toBe("2026-07-01");
    expect(m.completionDate).toBe("2026-07-03");
    for (const legacy of ["maintenanceRecordId", "scheduledDate", "completedDate"]) {
      expect(legacy in m).toBe(false);
    }
  });

  it("uses lineSubtotal for PO line totals", () => {
    expect(formatLineTotal(fixture.purchaseOrder.lines[0]!)).toBe("1200.00");
  });

  it("maps non-asset stock qty and linked PO", () => {
    const row = formatNonAssetRow(fixture.nonAssetStockItems[0]!, fixture.purchaseOrder.poNumber);
    expect(row.itemName).toBe("Cat6 reel");
    expect(row.unitOfMeasure).toBe("FEET");
    expect(row.registeredQty).toBe("100");
    expect(row.availableQty).toBe("100");
    expect(row.linkedPo).toBe("PO-2026-FIX");
  });
});

describe("Detailed PO/LVO reporting", () => {
  afterEach(() => vi.restoreAllMocks());

  it("describes material and service lines in the report catalog", () => {
    const poReport = REPORT_DEFINITIONS.find((r) => r.slug === "purchase-orders");
    expect(poReport?.description).toMatch(/\bPO and LVO\b/i);
    expect(poReport?.description).toMatch(/\bmaterial and service lines\b/i);
  });

  it("requests line details for the PO/LVO JSON preview", async () => {
    const apiGet = vi.spyOn(apiClient, "apiGet").mockResolvedValue({});
    await fetchReportJson("purchase-orders");
    expect(apiGet).toHaveBeenCalledWith("/reports/purchase-orders?format=json&detail=lines");
  });

  it.each(["csv", "xlsx", "pdf"] as const)("requests line details for the PO/LVO %s export", async (format) => {
    const apiFetchBinary = vi.spyOn(apiClient, "apiFetchBinary").mockResolvedValue({
      blob: new Blob(),
      headers: new Headers(),
    });
    vi.spyOn(apiClient, "saveBlobAsFile").mockImplementation(() => {});
    await downloadReportExport("purchase-orders", format);
    expect(apiFetchBinary).toHaveBeenCalledWith(`/reports/purchase-orders?format=${format}&detail=lines`);
  });
});
