import { describe, expect, it } from "vitest";
import { inventoryDefaultSubcategories, inventoryIdentifierLabel } from "../src/lib/domain/inventory-identifier";
import { updateAssetMetadataSchema } from "../src/lib/validators/asset";
import { updateNonAssetStockMetadataSchema } from "../src/lib/validators/non-asset-stock";

describe("Inventory identifier labels", () => {
  it("offers the client-listed System Software in the default subcategory list", () => {
    expect(inventoryDefaultSubcategories).toContain("System Software");
    expect(inventoryIdentifierLabel("System Software")).toBe("Identifier");
  });

  it.each([
    ["Laptop", "Serial Number"],
    ["Laptops", "Serial Number"],
    ["Cellphone", "IMEI Number"],
    ["  HDMI   CABLE  ", "Part Number"],
    ["HP Toners", "Part Number"],
    ["System Software", "Identifier"],
    ["Custom equipment", "Identifier"],
    ["", "Identifier"],
  ])("labels %s as %s", (subcategory, expectedLabel) => {
    expect(inventoryIdentifierLabel(subcategory)).toBe(expectedLabel);
  });

  it("accepts existing fixed-asset and consumable identifiers after reclassification", () => {
    expect(updateAssetMetadataSchema.parse({ subcategory: "Cellphone", serialNumber: "OLD-A100" }))
      .toMatchObject({ serialNumber: "OLD-A100" });
    expect(updateNonAssetStockMetadataSchema.parse({ subcategory: "HP Toners", itemIdentifier: "LOT-12" }))
      .toMatchObject({ itemIdentifier: "LOT-12" });
  });
});
