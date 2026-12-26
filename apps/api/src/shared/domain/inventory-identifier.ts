const subcategoriesByIdentifier = {
  "Serial Number": [
    "Laptop", "Desktop", "LED Display", "Portable SSD", "Portable HDD", "Portable DVD",
    "Desktop Telephone Sets", "Switches", "Firewall", "Routers", "APs", "Cameras",
    "Face Station", "Printers", "UPS", "VHF",
  ],
  "Part Number": [
    "Wireless Combo Set", "Wireless Mouse", "USB Flash", "Backpack", "Carrying Case",
    "Power Cable", "HDMI Cable", "VGS Cable", "Display Cable", "Power Adaptor",
    "Patch Cord", "DVD-R", "CD-R", "HP Toners", "Xerox Toners",
  ],
  "IMEI Number": ["Cellphone"],
} as const;

export function inventorySubcategoryKey(name?: string | null) {
  return name?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
}

export const inventoryIdentifierSubcategories = Object.values(subcategoriesByIdentifier).flat();

const identifierLabels = new Map(Object.entries(subcategoriesByIdentifier).flatMap(([label, names]) =>
  names.map((name) => [inventorySubcategoryKey(name), label] as const),
));
// Preserve the classification of the existing "Laptops" sample catalog entry.
identifierLabels.set("laptops", "Serial Number");

export function inventoryIdentifierLabel(subcategory?: string | null) {
  return identifierLabels.get(inventorySubcategoryKey(subcategory)) ?? "Identifier";
}
