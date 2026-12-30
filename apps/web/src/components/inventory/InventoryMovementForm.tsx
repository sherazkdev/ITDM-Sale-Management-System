"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pagination } from "@/components/common/Pagination";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { EmployeeSearchSelect } from "@/components/forms/EmployeeSearchSelect";
import { FormField } from "@/components/forms/FormField";
import { WorkflowSection } from "@/components/premium/WorkflowSection";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/AuthProvider";
import { fetchAssets, type Asset } from "@/lib/api/assets";
import { fetchEmployee } from "@/lib/api/employees";
import { ApiClientError } from "@/lib/api/client";
import { issueAssets, returnAssets } from "@/lib/api/asset-movements";
import { fetchNonAssetStockItems, issueNonAssetStock, returnNonAssetStock, type NonAssetStockItem } from "@/lib/api/non-asset-stock";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { issueAssetsSchema, returnAssetsSchema } from "@/lib/validators/asset-movement";

export type InventoryOperation = "issue" | "return";
export type InventoryKind = "asset" | "stock";
export type MovementLink =
  | { kind: "asset"; id: string; operation: InventoryOperation }
  | { kind: "stock"; id: string; stockItemId: string };

type AssetSelection = { asset: Asset; conditionNotes: string };
type PendingMovement = () => Promise<MovementLink>;
const PAGE_SIZE = 20;

export function InventoryMovementForm({
  operation,
  kind,
  initialEmployeeSearch,
  onSaved,
}: {
  operation: InventoryOperation;
  kind: InventoryKind;
  initialEmployeeSearch: string;
  onSaved: (movement: MovementLink) => void;
}) {
  const returning = operation === "return";
  const serialized = kind === "asset";
  const { session } = useAuth();
  const actor = session.user?.displayName ?? "";
  const queryClient = useQueryClient();
  const [employeeId, setEmployeeId] = useState("");
  const [departmentOverride, setDepartmentOverride] = useState<string>();
  const [location, setLocation] = useState("");
  const [reference, setReference] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedAssets, setSelectedAssets] = useState<Record<string, AssetSelection>>({});
  const [stock, setStock] = useState<NonAssetStockItem>();
  const [quantity, setQuantity] = useState("");
  const [stockCondition, setStockCondition] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingMovement | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());
  const employeeQuery = useQuery({
    queryKey: ["employee", employeeId],
    queryFn: () => fetchEmployee(employeeId),
    enabled: !!employeeId,
  });
  const employee = employeeQuery.data;
  const department = (departmentOverride ?? employee?.department ?? "").trim();
  const filters = {
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
  };
  const eligibleEmployee = returning ? employeeId : undefined;
  const assetQuery = useQuery({
    queryKey: ["assets", "inventory-forms", operation, eligibleEmployee, filters],
    queryFn: () => fetchAssets({
      ...filters,
      status: returning ? "ISSUED" : "IN_STOCK",
      assigneeEmployeeId: eligibleEmployee,
    }),
    enabled: serialized && (!returning || !!eligibleEmployee),
  });
  const stockQuery = useQuery({
    queryKey: ["non-asset-stock", "inventory-forms", operation, eligibleEmployee, filters],
    queryFn: () => fetchNonAssetStockItems({ ...filters, outstandingForEmployeeId: eligibleEmployee }),
    enabled: !serialized && (!returning || !!eligibleEmployee),
  });
  const selectedLines = Object.values(selectedAssets);
  const matchingAssets = assetQuery.data?.data ?? [];
  const matchingStock = stockQuery.data?.data ?? [];
  const visibleAssets = [
    ...selectedLines.map(({ asset }) => asset).filter((asset) => !matchingAssets.some(({ assetId }) => assetId === asset.assetId)),
    ...matchingAssets,
  ];
  const visibleStock = stock && !matchingStock.some(({ stockItemId }) => stockItemId === stock.stockItemId)
    ? [stock, ...matchingStock]
    : matchingStock;
  const itemQuery = serialized ? assetQuery : stockQuery;
  const defaultLocation = serialized
    ? [...new Set(selectedLines.flatMap(({ asset }) => asset.currentLocation ? [asset.currentLocation] : []))].join("; ")
    : stock?.currentLocation ?? "";
  const mutation = useMutation({
    mutationFn: (submit: PendingMovement) => submit(),
    onSuccess: (movement) => {
      void queryClient.invalidateQueries({ queryKey: ["assets"] });
      void queryClient.invalidateQueries({ queryKey: ["non-asset-stock"] });
      setPending(null);
      setSelectedAssets({});
      setStock(undefined);
      setQuantity("");
      setStockCondition("");
      toast.success(returning ? "Return recorded" : "Issuance recorded");
      onSaved(movement);
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Movement could not be saved."),
  });

  function changeEmployee(value: string) {
    setEmployeeId(value);
    setDepartmentOverride(undefined);
    setError("");
    if (returning) {
      setSelectedAssets({});
      setStock(undefined);
      setQuantity("");
      setStockCondition("");
      setSearch("");
      setPage(1);
    }
  }

  function changeAsset(asset: Asset, checked: boolean) {
    setSelectedAssets((current) => {
      const next = { ...current };
      if (checked) next[asset.assetId] = { asset, conditionNotes: "" };
      else delete next[asset.assetId];
      return next;
    });
  }

  function review() {
    setError("");
    if (!employee) {
      setError("Select an employee.");
      return;
    }
    if (serialized) {
      const values = {
        employeeId,
        receivingDepartment: department,
        referenceNumber: reference.trim(),
        location: location.trim(),
        idempotencyKey: crypto.randomUUID(),
        assets: selectedLines.map(({ asset, conditionNotes }) => ({
          assetId: asset.assetId,
          conditionNotes: conditionNotes.trim(),
        })),
      };
      const submit = returning
        ? () => returnAssets(returnAssetsSchema.parse(values))
        : () => issueAssets(issueAssetsSchema.parse(values));
      const parsed = (returning ? returnAssetsSchema : issueAssetsSchema).safeParse(values);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Check the form values.");
        return;
      }
      setPending(() => async () => ({ kind, id: (await submit()).documentId, operation }));
      return;
    }
    if (!stock) {
      setError("Select a stock item.");
      return;
    }
    if (!/^\d+(?:\.\d{1,4})?$/.test(quantity) || Number(quantity) <= 0) {
      setError("Enter a positive quantity with up to four decimal places.");
      return;
    }
    const limit = Number(returning ? stock.outstandingForEmployee : stock.quantityAvailable);
    if (Number(quantity) > limit) {
      setError(returning ? "Return quantity exceeds outstanding stock for this employee." : "Quantity exceeds stock available.");
      return;
    }
    const body = {
      employeeId,
      department: department || undefined,
      quantity: Number(quantity),
      location: location.trim() || undefined,
      conditionNotes: stockCondition.trim() || undefined,
      referenceReason: reference.trim() || undefined,
      idempotencyKey: crypto.randomUUID(),
    };
    const submit = returning ? returnNonAssetStock : issueNonAssetStock;
    setPending(() => async () => {
      const { movement } = await submit(stock.stockItemId, body);
      return { kind, id: movement.movementId, stockItemId: stock.stockItemId };
    });
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={(event) => { event.preventDefault(); review(); }}>
      <WorkflowSection step="Step 1" title={returning ? "Return details" : "Issuance details"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Employee ID" required>
            <EmployeeSearchSelect
              ariaLabel={returning ? "Employee" : "Receiving employee"}
              value={employeeId}
              onChange={changeEmployee}
              initialSearch={initialEmployeeSearch}
            />
          </FormField>
          <FormField label="Department" htmlFor={!returning && serialized ? "movement-department" : undefined}>
            {!returning && serialized ? (
              <Input id="movement-department" value={departmentOverride ?? employee?.department ?? ""} onChange={(event) => setDepartmentOverride(event.target.value)} maxLength={128} />
            ) : <p className="text-sm">{employee?.department ?? "—"}</p>}
          </FormField>
          {employee ? (
            <>
              <FormField label="User Name"><p className="text-sm">{employee.fullName}</p></FormField>
              <FormField label="Designation"><p className="text-sm">{employee.designation ?? "—"}</p></FormField>
            </>
          ) : null}
          {employeeQuery.isError ? <p role="alert" className="text-sm text-destructive">Employee details could not be loaded.</p> : null}
          <FormField label="Location" htmlFor="movement-location">
            <Input id="movement-location" value={location} onChange={(event) => setLocation(event.target.value)} maxLength={255} placeholder={defaultLocation || "Enter a location if needed"} />
          </FormField>
          <FormField label={serialized ? "Reference number" : "Reference / reason"} htmlFor="movement-reference">
            <Input id="movement-reference" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={serialized ? 64 : 255} />
          </FormField>
          <FormField label="Issued By"><p className="text-sm">{(returning ? employee?.fullName : actor) || "—"}</p></FormField>
          <FormField label="Received By"><p className="text-sm">{(returning ? actor : employee?.fullName) || "—"}</p></FormField>
          {!returning ? <FormField label="Issuance Date"><p className="text-sm">Recorded when saved</p></FormField> : null}
        </div>
      </WorkflowSection>

      <WorkflowSection step="Step 2" title={serialized ? "Select assets" : "Select a stock item"}>
        {returning && !employeeId ? <p className="text-sm text-muted-foreground">Select an employee to see outstanding items.</p> : (
          <div className="flex flex-col gap-3">
            <Input aria-label={serialized ? returning ? "Filter issued assets" : "Filter in-stock assets" : "Filter stock items"}
              placeholder="Search by item name or code" value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            {serialized && selectedLines.length ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>{selectedLines.length} selected</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedAssets({})}>
                  Clear selection
                </Button>
              </div>
            ) : null}
            {itemQuery.isError ? (
              <p role="alert" className="text-sm text-destructive">Items could not be loaded. <Button type="button" size="sm" variant="outline" onClick={() => void itemQuery.refetch()}>Retry</Button></p>
            ) : itemQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading items…</p>
            ) : (serialized ? visibleAssets.length : visibleStock.length) === 0 ? (
              <p className="text-sm text-muted-foreground">No eligible items found.</p>
            ) : null}
            {serialized ? visibleAssets.map((asset) => {
              const selected = selectedAssets[asset.assetId];
              return (
                <div key={asset.assetId} className="rounded-lg border p-3">
                  <Checkbox checked={!!selected} onChange={(event) => changeAsset(asset, event.target.checked)}
                    label={`${asset.assetCode} · ${asset.assetName}`} />
                  {selected ? (
                    <div className="mt-3 grid gap-3 pl-6">
                      {asset.itemDescription ? (
                        <FormField label="Description"><p className="break-words text-sm">{asset.itemDescription}</p></FormField>
                      ) : null}
                      <FormField label="Purchase Order">
                        <p className={asset.purchaseOrderConflict ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                          {asset.purchaseOrderConflict ? "The asset and its PO line reference different orders." : asset.linkedPoNumber ?? "—"}
                        </p>
                      </FormField>
                      <FormField label="Items Condition" htmlFor={`condition-${asset.assetId}`}>
                        <Input id={`condition-${asset.assetId}`} value={selected.conditionNotes} maxLength={4000}
                          onChange={(event) => setSelectedAssets({ ...selectedAssets, [asset.assetId]: { ...selected, conditionNotes: event.target.value } })} />
                      </FormField>
                    </div>
                  ) : null}
                </div>
              );
            }) : visibleStock.map((item) => (
              <label key={item.stockItemId} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <input name="stockItem" type="radio" checked={item.stockItemId === stock?.stockItemId}
                  onChange={() => { setStock(item); setQuantity(""); setStockCondition(""); }} />
                <span>{item.stockCode} · {item.itemName}</span>
                <span className="ml-auto text-muted-foreground">{returning ? item.outstandingForEmployee : item.quantityAvailable} {item.unitOfMeasure}</span>
              </label>
            ))}
            {stock && !serialized ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {stock.notes ? <FormField label="Description" className="sm:col-span-2"><p className="whitespace-pre-wrap break-words text-sm">{stock.notes}</p></FormField> : null}
                <FormField label="Purchase Order" className="sm:col-span-2">
                  <p className="break-words text-sm text-muted-foreground">{stock.purchaseOrder?.poNumber ?? "—"}</p>
                </FormField>
                <FormField label={`Quantity (${stock.unitOfMeasure})`} htmlFor="movement-quantity" required>
                  <Input id="movement-quantity" value={quantity} inputMode="decimal" onChange={(event) => setQuantity(event.target.value)} />
                </FormField>
                <FormField label="Items Condition" htmlFor="stock-condition">
                  <Input id="stock-condition" value={stockCondition} onChange={(event) => setStockCondition(event.target.value)} maxLength={4000} />
                </FormField>
              </div>
            ) : null}
            {itemQuery.data && itemQuery.data.meta.total > PAGE_SIZE ? (
              <Pagination page={page} totalPages={Math.ceil(itemQuery.data.meta.total / PAGE_SIZE)}
                total={itemQuery.data.meta.total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="items" />
            ) : null}
          </div>
        )}
      </WorkflowSection>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="submit">{returning ? "Review return" : "Review issue"}</Button>
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => { if (!open && !mutation.isPending) setPending(null); }}
        title={returning ? "Confirm return" : "Confirm issuance"}
        description={error || (serialized
          ? `${selectedLines.length} asset(s) · ${employee?.fullName ?? ""}`
          : `${quantity} ${stock?.unitOfMeasure ?? ""} · ${stock?.itemName ?? ""} · ${employee?.fullName ?? ""}`)}
        confirmLabel={serialized ? returning ? "Return assets" : "Issue assets" : returning ? "Return stock" : "Issue stock"}
        loading={mutation.isPending}
        onConfirm={() => { if (pending) { setError(""); mutation.mutate(pending); } }}
      />
    </form>
  );
}
