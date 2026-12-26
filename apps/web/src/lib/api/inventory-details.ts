import type { FieldValues } from "react-hook-form";

export function inventoryEditBody(values: object) {
  return Object.fromEntries(Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => [field, value === "" ? null : value]));
}

export function changedInventoryFields<T extends FieldValues>(
  values: T,
  dirtyFields: object,
): T {
  const changed = new Set(Object.entries(dirtyFields).filter(([, dirty]) => dirty).map(([field]) => field));
  return Object.fromEntries(Object.entries(values)
    .filter(([field]) => changed.has(field))) as T;
}
