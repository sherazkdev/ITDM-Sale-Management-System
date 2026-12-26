import type { ReactNode } from "react";
import Link from "next/link";
import { SectionCard } from "@/components/common/SectionCard";
import { DetailField } from "@/components/crud/DetailRecordLayout";
import { inventoryIdentifierLabel } from "@/lib/domain/inventory-identifier";

export function InventoryOrderLink({
  id,
  number,
  orderType,
  conflict,
}: {
  id?: string | null;
  number?: string | null;
  orderType?: string | null;
  conflict?: boolean;
}) {
  if (conflict)
    return <span className="text-destructive">Conflicting PO links</span>;
  if (!id || !number)
    return <span aria-label="No linked purchase order">—</span>;
  const base = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  return (
    <Link
      className="text-primary hover:underline [overflow-wrap:anywhere]"
      href={`${base}/${id}`}
    >
      {number}
    </Link>
  );
}

type InventoryDetailSectionsProps = {
  category: "Fixed Asset" | "Consumable Items";
  code: string;
  itemType?: string | null;
  subcategory?: string | null;
  identifier?: string | null;
  make?: string | null;
  model?: string | null;
  description?: string | null;
  purchaseOrder: ReactNode;
  purchaseDate?: string | null;
  purchaseCost?: string | null;
  showPrice: boolean;
  location?: string | null;
  stockInfo?: ReactNode;
};

export function InventoryDetailSections({
  category,
  code,
  itemType,
  subcategory,
  identifier,
  make,
  model,
  description,
  purchaseOrder,
  purchaseDate,
  purchaseCost,
  showPrice,
  location,
  stockInfo,
}: InventoryDetailSectionsProps) {
  const grid = "grid gap-4 [overflow-wrap:anywhere] sm:grid-cols-2";
  return (
    <>
      <SectionCard title="Item classification">
        <dl className={grid}>
          <DetailField label="Category" value={category} />
          <DetailField label="Items Type" value={itemType || "—"} />
          <DetailField label="Subcategory" value={subcategory || "—"} />
        </dl>
      </SectionCard>
      <SectionCard title="Item identification">
        <dl className={grid}>
          <DetailField
            label={
              category === "Fixed Asset"
                ? "SAP Asset Code"
                : "IT Inventory Code"
            }
            value={code}
          />
          <DetailField
            label={inventoryIdentifierLabel(subcategory)}
            value={identifier || "—"}
          />
        </dl>
      </SectionCard>
      <SectionCard title="Product information">
        <dl className={grid}>
          <DetailField label="Make / Brand" value={make || "—"} />
          <DetailField label="Model" value={model || "—"} />
          <div className="sm:col-span-2">
            <DetailField
              label="Description"
              value={
                <span className="whitespace-pre-wrap">
                  {description || "—"}
                </span>
              }
            />
          </div>
        </dl>
      </SectionCard>
      <SectionCard title="Purchase information">
        <dl className={grid}>
          <DetailField label="PO Number" value={purchaseOrder} />
          <DetailField
            label="Date of Purchase"
            value={purchaseDate?.slice(0, 10) || "—"}
          />
          {showPrice ? (
            <DetailField
              label="Item Value / Price"
              value={purchaseCost || "—"}
            />
          ) : null}
        </dl>
      </SectionCard>
      <SectionCard
        title={stockInfo ? "Location and stock information" : "Location"}
      >
        <dl className={grid}>
          <DetailField label="Location" value={location || "—"} />
          {stockInfo}
        </dl>
      </SectionCard>
    </>
  );
}
