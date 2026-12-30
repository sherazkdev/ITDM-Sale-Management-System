import { inventoryIdentifierSubcategories } from "../../../../api/src/shared/domain/inventory-identifier";

export {
  inventoryIdentifierLabel,
  inventorySubcategoryKey,
} from "../../../../api/src/shared/domain/inventory-identifier";

export const inventoryDefaultSubcategories = [...inventoryIdentifierSubcategories, "System Software"];
