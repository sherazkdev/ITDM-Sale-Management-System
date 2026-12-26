"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, Pencil } from "lucide-react";

import { useRecordEditDialog } from "@/lib/hooks/use-record-edit-dialog";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { DetailField, DetailRecordLayout } from "@/components/crud/DetailRecordLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchNonAssetStockItem, updateNonAssetStockItem } from "@/lib/api/non-asset-stock";
import { ApiClientError } from "@/lib/api/client";
import { NonAssetStockOperations } from "@/components/inventory/NonAssetStockOperations";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { InventoryMetadataFields } from "@/components/inventory/InventoryMetadataFields";
import { InventoryDetailSections, InventoryOrderLink } from "@/components/inventory/InventoryDetailSections";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { changedInventoryFields } from "@/lib/api/inventory-details";
import { updateNonAssetStockMetadataSchema, type UpdateNonAssetStockMetadataInput } from "@/lib/validators/non-asset-stock";

export default function NonAssetStockDetailPage() {
  const params = useParams();
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();

  const itemQuery = useQuery({
    queryKey: ["non-asset-stock", id],
    queryFn: () => fetchNonAssetStockItem(id),
  });

  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.assetsManage);
  const canSeeCost = hasPermission(PermissionKeys.assetsFinancialsRead);
  const item = itemQuery.data;
  const type = item?.itemType;
  const inventoryType = type === "Software" || type === "Hardware" ? type : "";
  const [editing, setEditing] = useRecordEditDialog(canManage && !!item);
  const form = useForm<UpdateNonAssetStockMetadataInput>({
    resolver: zodResolver(updateNonAssetStockMetadataSchema),
    values: item ? {
      itemName: item.itemName, inventoryType, subcategory: item.category?.categoryName ?? "",
      make: item.make ?? "", model: item.model ?? "", itemIdentifier: item.itemIdentifier ?? "",
      notes: item.notes ?? "", currentLocation: item.currentLocation ?? "",
      purchaseDate: item.purchaseDate?.slice(0, 10) ?? "",
      ...(canSeeCost ? { purchaseCost: item.purchaseCost ?? "" } : {}),
    } : undefined,
  });
  const { dirtyFields, isDirty, errors } = form.formState;
  const update = useMutation({
    mutationFn: (values: UpdateNonAssetStockMetadataInput) => updateNonAssetStockItem(id, values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["non-asset-stock"] });
      void queryClient.invalidateQueries({ queryKey: ["asset-categories"] });
      setEditing(false);
      toast.success("Consumable details updated");
    },
  });

  const purchaseOrder = <InventoryOrderLink id={item?.purchaseOrder?.purchaseOrderId}
    number={item?.purchaseOrder?.poNumber} orderType={item?.purchaseOrder?.orderType} />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={item?.itemName ?? "Non-asset stock"}
        description={item?.stockCode}
        breadcrumbs={[
          { label: "Inventory Details", href: "/assets?view=non-asset" },
          { label: item?.stockCode ?? id },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/assets?view=non-asset"><ArrowLeft className="h-4 w-4" />Back</Link>
            </Button>
            {canManage && item ? (
              <Button variant="outline" size="md" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" />Edit</Button>
            ) : null}
          </div>
        }
      />

      {itemQuery.isLoading ? <Card role="status" className="p-4 text-sm">Loading consumable details…</Card> : null}
      {itemQuery.isError ? (
        <Card role="alert" className="p-4 text-sm text-destructive">
          {itemQuery.error instanceof ApiClientError
            ? itemQuery.error.message
            : "Failed to load stock item."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => itemQuery.refetch()}>Retry</Button>
        </Card>
      ) : null}

      {item ? (
        <DetailRecordLayout
          className="[&>div:last-child]:order-first lg:[&>div:last-child]:order-none"
          aside={
            <SectionCard title="Quantities">
              <dl className="flex flex-col gap-3">
                <DetailField label="Received / registered" value={`${item.quantityOnHand} ${item.unitOfMeasure}`} />
                <DetailField label="Available" value={`${item.quantityAvailable} ${item.unitOfMeasure}`} />
                <DetailField label="Issued (outstanding)" value={`${item.quantityIssuedOutstanding ?? 0} ${item.unitOfMeasure}`} />
                <DetailField label="Written off" value={`${item.quantityWrittenOff ?? 0} ${item.unitOfMeasure}`} />
              </dl>
            </SectionCard>
          }
        >
          <InventoryDetailSections category="Consumable Items" code={item.stockCode} itemType={item.itemType}
            subcategory={item.category?.categoryName} identifier={item.itemIdentifier} make={item.make} model={item.model}
            description={item.notes} purchaseDate={item.purchaseDate} purchaseCost={item.purchaseCost}
            showPrice={canSeeCost} location={item.currentLocation} purchaseOrder={purchaseOrder}
            stockInfo={<>
              <DetailField label="Unit of measure" value={item.unitOfMeasure} />
              <DetailField label="Stock received date" value={item.stockReceivedDate?.slice(0, 10) ?? "—"} />
            </>} />
          <NonAssetStockOperations item={item} canManage={canManage} />
        </DetailRecordLayout>
      ) : null}
      {canManage && item ? (
        <Dialog open={editing} onOpenChange={(open) => { if (!open) form.reset(); setEditing(open); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle>Edit consumable details</DialogTitle>
              <DialogDescription>{item.itemName}</DialogDescription>
            </DialogHeader>
            <form className="flex flex-col gap-4" noValidate
              onSubmit={form.handleSubmit((values) => {
                if (!update.isPending) update.mutate(changedInventoryFields(values, dirtyFields));
              })}>
              <InventoryMetadataFields category="Consumable Items" subcategory={form.watch("subcategory")}
                onSubcategorySelect={(name) => form.setValue("subcategory", name, { shouldDirty: true, shouldValidate: true })}
                legacyType={!inventoryType ? type || undefined : undefined} errors={errors} fields={{
                  type: form.register("inventoryType"), subcategory: form.register("subcategory"),
                  make: form.register("make"), model: form.register("model"),
                  identifier: form.register("itemIdentifier"), description: form.register("notes"),
                  purchaseDate: form.register("purchaseDate"),
                  purchaseCost: canSeeCost ? form.register("purchaseCost") : undefined,
                }}
                identification={<>
                  <FormField label="IT Inventory Code (stock code)" htmlFor="edit-stock-code">
                    <Input id="edit-stock-code" value={item.stockCode} readOnly />
                  </FormField>
                  <FormField label="Item name" htmlFor="edit-stock-name" required error={errors.itemName?.message}>
                    <Input id="edit-stock-name" error={!!errors.itemName} {...form.register("itemName")} />
                  </FormField>
                </>}
                purchaseOrder={<FormField label="PO Number">{purchaseOrder}</FormField>}
                locationAndStock={<>
                  <FormField label="Location" htmlFor="edit-stock-location" error={errors.currentLocation?.message}>
                    <Input id="edit-stock-location" {...form.register("currentLocation")} />
                  </FormField>
                  <FormField label="Unit of measure" htmlFor="edit-stock-unit">
                    <Input id="edit-stock-unit" value={item.unitOfMeasure} readOnly />
                  </FormField>
                </>}
              />
              {update.isError ? <p role="alert" className="text-sm text-destructive">{update.error.message}</p> : null}
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => { form.reset(); setEditing(false); }}>Cancel</Button>
                <Button type="submit" loading={update.isPending} disabled={!isDirty}>Save</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
