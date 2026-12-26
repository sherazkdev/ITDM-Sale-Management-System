"use client";

import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/common/SectionCard";
import { DetailField } from "@/components/crud/DetailRecordLayout";
import { ApiClientError } from "@/lib/api/client";
import { fetchIssuanceDocument, fetchReturnDocument, type MovementDocument } from "@/lib/api/asset-movements";
import { fetchNonAssetStockMovement } from "@/lib/api/non-asset-stock";
import { OfficialMovementDownloadButton } from "./OfficialMovementDownloadButton";
import type { MovementLink } from "./InventoryMovementForm";

type Handover = {
  returning: boolean;
  employee?: MovementDocument["employee"];
  department?: string | null;
  operator?: string | null;
  occurredAt: string;
  reference?: string | null;
  location?: string | null;
  lines: {
    id: string;
    name: string;
    description?: string | null;
    code?: string;
    quantity?: string;
    stock?: boolean;
    po?: string | null;
    poConflict?: boolean;
    condition?: string | null;
    location?: string | null;
  }[];
};

async function loadMovement(link: MovementLink): Promise<Handover> {
  if (link.kind === "stock") {
    const { item, movement } = await fetchNonAssetStockMovement(link.stockItemId, link.id);
    return {
      returning: movement.movementType === "RETURN",
      employee: movement.employee,
      department: movement.department,
      operator: movement.performedByUser?.displayName,
      occurredAt: movement.createdAt,
      reference: movement.referenceReason,
      location: movement.location,
      lines: [{
        id: item.stockItemId,
        name: item.itemName,
        description: item.notes,
        code: item.stockCode,
        stock: true,
        quantity: `${movement.quantity} ${item.unitOfMeasure}`,
        condition: movement.conditionNotes,
        location: item.currentLocation,
      }],
    };
  }
  const document = await (link.operation === "return" ? fetchReturnDocument : fetchIssuanceDocument)(link.id);
  return {
    returning: document.documentType === "RETURN",
    employee: document.employee,
    department: document.receivingDepartment,
    operator: document.processedByUser?.displayName,
    occurredAt: document.occurredAt,
    reference: document.referenceNumber,
    location: document.location,
    lines: document.lines.flatMap(({ asset, transaction }) => asset ? [{
      id: asset.assetId,
      name: asset.assetName,
      code: asset.assetCode,
      description: asset.itemDescription,
      po: asset.linkedPoNumber,
      poConflict: asset.purchaseOrderConflict,
      condition: transaction?.conditionNotes,
      location: asset.currentLocation,
    }] : []),
  };
}

export function InventoryMovementView({ link }: { link: MovementLink }) {
  const query = useQuery({
    queryKey: ["inventory-movement", link],
    queryFn: () => loadMovement(link),
  });
  const data = query.data;
  if (!data) {
    return <p role={query.isError ? "alert" : "status"} className="text-sm">
      {query.error instanceof ApiClientError ? query.error.message : query.isError ? "Movement could not be loaded." : "Loading movement…"}
    </p>;
  }
  const holder = data.employee?.fullName ?? data.department;
  const currentLocations = [...new Set(data.lines.flatMap(({ location }) => location ? [location] : []))];
  const location = data.location ?? (currentLocations.join("; ") || "—");

  return (
    <div className="flex flex-col gap-4">
      <SectionCard title={data.returning ? "Saved return" : "Saved issuance"}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField label="Type" value={data.returning ? "Return" : "Issuance"} />
          <DetailField label={data.returning ? "Recorded on" : "Issuance Date"} value={new Date(data.occurredAt).toLocaleString()} />
          <DetailField label="Location" value={location} />
          <DetailField label="Employee ID" value={data.employee?.employeeNumber ?? "—"} />
          <DetailField label="User Name" value={data.employee?.fullName ?? "—"} />
          <DetailField label="Department" value={data.department ?? data.employee?.department ?? "—"} />
          <DetailField label="Designation" value={data.employee?.designation ?? "—"} />
          <DetailField label="Issued By" value={(data.returning ? holder : data.operator) ?? "—"} />
          <DetailField label="Received By" value={(data.returning ? data.operator : holder) ?? "—"} />
          {data.reference ? <DetailField label="Reference" value={data.reference} /> : null}
        </dl>
        {link.kind === "asset" ? (
          <div className="mt-4">
            <OfficialMovementDownloadButton documentId={link.id} kind={data.returning ? "return" : "issuance"} />
          </div>
        ) : null}
      </SectionCard>
      <SectionCard title="Items">
        <div className="flex flex-col gap-3">
          {data.lines.map((line) => (
            <dl key={line.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
              <DetailField label="Item Name" value={line.name} />
              <DetailField label={line.stock ? "Stock Code" : "Asset Code"} value={line.code ?? "—"} />
              {line.quantity ? <DetailField label="Quantity" value={line.quantity} /> : null}
              {line.description ? <DetailField label="Description" value={line.description} /> : null}
              {!line.stock ? <DetailField label="Purchase Order" value={line.poConflict ? "Conflicting PO links" : line.po ?? "—"} /> : null}
              <DetailField label="Items Condition" value={line.condition ?? "—"} />
            </dl>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
