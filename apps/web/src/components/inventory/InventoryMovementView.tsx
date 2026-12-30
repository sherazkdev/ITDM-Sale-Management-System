"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { SectionCard } from "@/components/common/SectionCard";
import { DetailField } from "@/components/crud/DetailRecordLayout";
import { ApiClientError } from "@/lib/api/client";
import { deleteAssetForm, fetchIssuanceDocument, fetchReturnDocument, updateAssetForm, type MovementDocument } from "@/lib/api/asset-movements";
import { deleteStockForm, fetchNonAssetStockMovement, updateStockForm } from "@/lib/api/non-asset-stock";
import { OfficialMovementDownloadButton } from "./OfficialMovementDownloadButton";
import type { MovementLink } from "./InventoryMovementForm";

type Handover = {
  returning: boolean;
  employee?: MovementDocument["employee"];
  department?: string | null;
  operator?: string | null;
  occurredAt: string;
  reference?: string | null;
  restriction: string | null;
  savedQuantity?: string;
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
    canEditCondition: boolean;
    location?: string | null;
  }[];
};

async function loadMovement(link: MovementLink): Promise<Handover> {
  if (link.kind === "stock") {
    const { item, movement, correctionRestriction } = await fetchNonAssetStockMovement(link.stockItemId, link.id);
    return {
      returning: movement.movementType === "RETURN",
      restriction: correctionRestriction,
      savedQuantity: movement.editableQuantity ?? String(movement.quantity),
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
        po: item.purchaseOrder?.poNumber,
        stock: true,
        quantity: `${movement.quantity} ${item.unitOfMeasure}`,
        condition: movement.conditionNotes,
        canEditCondition: true,
        location: item.currentLocation,
      }],
    };
  }
  const document = await (link.operation === "return" ? fetchReturnDocument : fetchIssuanceDocument)(link.id);
  return {
    returning: document.documentType === "RETURN",
    restriction: document.deleteRestriction,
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
      canEditCondition: !!transaction,
      location: asset.currentLocation,
    }] : []),
  };
}

export function InventoryMovementView({ link, editing, onEdit, onSaved, onDeleted }: {
  link: MovementLink;
  editing: boolean;
  onEdit: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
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
  return <LoadedMovementView link={link} data={data} editing={editing} onEdit={onEdit} onSaved={onSaved} onDeleted={onDeleted} />;
}

function LoadedMovementView({ link, data, editing, onEdit, onSaved, onDeleted }: {
  link: MovementLink; data: Handover; editing: boolean;
  onEdit: () => void; onSaved: () => void; onDeleted: () => void;
}) {
  const { hasPermission } = useAuth();
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isStock = link.kind === "stock";
  const canManage = hasPermission(PermissionKeys.assetsManage);
  const canEdit = isStock ? canManage : hasPermission(data.returning ? PermissionKeys.assetsReturn : PermissionKeys.assetsIssue);
  const canDelete = canEdit && canManage && !data.restriction;
  const showEditor = editing && canEdit;
  const editDepartment = isStock ? !!data.employee : !data.returning;
  const invalidate = () => Promise.all([
    cache.invalidateQueries({ queryKey: ["inventory-movement"] }),
    cache.invalidateQueries({ queryKey: ["edit-record-picker"] }),
    cache.invalidateQueries({ queryKey: ["assets"] }),
    cache.invalidateQueries({ queryKey: ["asset"] }),
    cache.invalidateQueries({ queryKey: ["non-asset-stock"] }),
  ]);
  const mutation = useMutation({
    mutationFn: (save: () => Promise<unknown>) => save(),
    onSuccess: async () => { await invalidate(); onSaved(); },
    onError: (problem) => setError(problem.message),
  });
  const deletion = useMutation({
    mutationFn: () => link.kind === "stock" ? deleteStockForm(link.stockItemId, link.id) : deleteAssetForm(link.operation, link.id),
    onSuccess: () => { onDeleted(); void invalidate(); },
    onError: (problem) => setError(problem.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    function changed(field: string, previous: string | null | undefined) {
      if (!fields.has(field)) return undefined;
      const next = String(fields.get(field) ?? "").trim();
      return next === (previous ?? "") ? undefined : next || null;
    }
    const location = changed("form-location", data.location);
    const reference = changed("form-reference", data.reference);
    const department = changed("form-department", data.department);
    const conditions = data.lines.flatMap((line) => {
      const conditionNotes = changed(`form-condition-${line.id}`, line.condition);
      return conditionNotes === undefined ? [] : [{ assetId: line.id, conditionNotes }];
    });
    const quantity = changed("form-quantity", data.savedQuantity);
    if (quantity !== undefined && (!quantity || !/^\d{1,14}(\.\d{1,4})?$/.test(quantity) || Number(quantity) <= 0)) {
      setError("Enter a positive quantity with up to four decimal places.");
      return;
    }
    if (!isStock && department === null) {
      setError("Enter a receiving department.");
      return;
    }
    if ([location, reference, department, quantity].every((value) => value === undefined) && !conditions.length) {
      setError("Change at least one field before saving.");
      return;
    }
    mutation.mutate(() => link.kind === "stock"
      ? updateStockForm(link.stockItemId, link.id, {
        location, referenceReason: reference, department, conditionNotes: conditions[0]?.conditionNotes, quantity: quantity ?? undefined,
      })
      : updateAssetForm(link.operation, link.id, {
        location, referenceNumber: reference, receivingDepartment: department ?? undefined,
        conditions: conditions.length ? conditions : undefined,
      }));
  }

  const holder = data.employee?.fullName ?? data.department;
  const currentLocations = [...new Set(data.lines.flatMap(({ location }) => location ? [location] : []))];
  const location = data.location ?? (currentLocations.join("; ") || "—");

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <SectionCard title={showEditor ? "Edit inventory form" : data.returning ? "Saved return" : "Saved issuance"}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField label="Type" value={data.returning ? "Return" : "Issuance"} />
          <DetailField label={data.returning ? "Recorded on" : "Issuance Date"} value={new Date(data.occurredAt).toLocaleString()} />
          {showEditor ? (
            <FormField label="Location" htmlFor="form-location">
              <Input id="form-location" name="form-location" maxLength={255} defaultValue={data.location ?? ""} placeholder={location} />
            </FormField>
          ) : <DetailField label="Location" value={location} />}
          <DetailField label="Employee ID" value={data.employee?.employeeNumber ?? "—"} />
          <DetailField label="User Name" value={data.employee?.fullName ?? "—"} />
          {showEditor && editDepartment ? (
            <FormField label="Department" htmlFor="form-department">
              <Input id="form-department" name="form-department" maxLength={128} defaultValue={data.department ?? ""}
                placeholder={data.employee?.department ?? undefined} />
            </FormField>
          ) : <DetailField label="Department" value={data.department ?? data.employee?.department ?? "—"} />}
          <DetailField label="Designation" value={data.employee?.designation ?? "—"} />
          <DetailField label="Issued By" value={(data.returning ? holder : data.operator) ?? "—"} />
          <DetailField label="Received By" value={(data.returning ? data.operator : holder) ?? "—"} />
          {showEditor ? (
            <FormField label="Reference" htmlFor="form-reference">
              <Input id="form-reference" name="form-reference" maxLength={isStock ? 255 : 64} defaultValue={data.reference ?? ""} />
            </FormField>
          ) : data.reference ? <DetailField label="Reference" value={data.reference} /> : null}
        </dl>
        {!showEditor && link.kind === "asset" ? (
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
              {showEditor && line.stock && !data.restriction ? (
                <FormField label="Quantity" htmlFor="form-quantity">
                  <Input id="form-quantity" name="form-quantity" inputMode="decimal" defaultValue={data.savedQuantity} />
                </FormField>
              ) : line.quantity ? <DetailField label="Quantity" value={line.quantity} /> : null}
              {line.description ? <DetailField label="Description" value={line.description} /> : null}
              <DetailField label="Purchase Order" value={line.poConflict ? "Conflicting PO links" : line.po ?? "—"} />
              {showEditor && line.canEditCondition ? (
                <FormField label="Items Condition" htmlFor={`form-condition-${line.id}`}>
                  <Input id={`form-condition-${line.id}`} name={`form-condition-${line.id}`} maxLength={4000} defaultValue={line.condition ?? ""} />
                </FormField>
              ) : <DetailField label="Items Condition" value={line.condition ?? "—"} />}
            </dl>
          ))}
        </div>
      </SectionCard>
      {editing && !canEdit && <p role="alert" className="text-sm text-destructive">You do not have permission to edit this movement.</p>}
      {canEdit && data.restriction && (showEditor && isStock || !showEditor && canManage) && (
        <p className="text-sm text-muted-foreground">
          {showEditor ? "Quantity correction unavailable." : "Delete unavailable."} {data.restriction}.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {showEditor ? (
          <>
            <Button type="button" variant="outline" onClick={onSaved}>Cancel</Button>
            <Button type="submit" disabled={mutation.isPending}>Save changes</Button>
          </>
        ) : (
          <>
            {canEdit && <Button type="button" onClick={onEdit}>Edit form</Button>}
            {canDelete && <Button type="button" variant="outline" onClick={() => { setError(""); setConfirmDelete(true); }}>Delete form</Button>}
          </>
        )}
      </div>
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title="Delete inventory form?"
        description={error || "This removes the form from the active register, reverses its stock or custody effect, and preserves its history."}
        confirmLabel="Delete form" destructive loading={deletion.isPending}
        onConfirm={() => { setError(""); deletion.mutate(); }} />
    </form>
  );
}
