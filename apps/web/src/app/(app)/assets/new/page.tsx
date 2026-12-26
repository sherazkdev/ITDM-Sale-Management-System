"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { NativeSelect } from "@/components/ui/native-select";
import { CreateFormActions } from "@/components/crud/CreateFormLayout";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { registerAsset, type Asset } from "@/lib/api/assets";
import { registerNonAssetStockItem } from "@/lib/api/non-asset-stock";
import { fetchPurchaseOrders } from "@/lib/api/purchase-orders";
import {
  registerAssetSchema,
  type RegisterAssetInput,
} from "@/lib/validators/asset";
import {
  registerNonAssetStockSchema,
  UNITS_OF_MEASURE,
  type RegisterNonAssetStockInput,
} from "@/lib/validators/non-asset-stock";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes-warning";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { InventoryMetadataFields } from "@/components/inventory/InventoryMetadataFields";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import type { SearchableSelectOption } from "@/components/forms/SearchableSelect";

type EntryKind = "asset" | "non_asset";

export default function NewAssetPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const [entryKind, setEntryKind] = useState<EntryKind>(
    searchParams.get("kind") === "non_asset" ? "non_asset" : "asset",
  );
  const canManage = hasPermission(PermissionKeys.assetsManage);
  const canReadOrders = hasPermission(PermissionKeys.purchaseOrdersRead);
  /** Mirrors the API rule: recording/reading purchase cost requires assets.financials.read. */
  const canSeePurchaseCost = hasPermission(PermissionKeys.assetsFinancialsRead);

  const [poSearch, setPoSearch] = useState("");
  const [retainedOrders, setRetainedOrders] = useState<
    SearchableSelectOption[]
  >([]);
  const poTerm = useDebouncedValue(poSearch.trim());
  const poPage = useQuery({
    queryKey: ["purchase-orders", "stock-entry", poTerm],
    queryFn: () =>
      fetchPurchaseOrders({
        page: 1,
        pageSize: 50,
        search: poTerm || undefined,
      }),
    enabled: canManage && canReadOrders,
  });
  const matchingOrders = (poPage.data?.data ?? []).map((po) => ({
    value: po.purchaseOrderId,
    label: po.poNumber,
    hint: po.vendor?.vendorName,
  }));
  const poOptions = [
    { value: "", label: "None" },
    ...retainedOrders.filter(
      (order) => !matchingOrders.some(({ value }) => value === order.value),
    ),
    ...matchingOrders,
  ];
  function rememberOrder(value: string) {
    const order = matchingOrders.find((entry) => entry.value === value);
    if (order)
      setRetainedOrders((current) => [
        ...current.filter((entry) => entry.value !== value),
        order,
      ]);
  }

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    control,
    formState: { errors, isDirty },
  } = useForm<RegisterAssetInput>({
    resolver: zodResolver(registerAssetSchema),
    mode: "onTouched",
    defaultValues: {
      assetCode: "",
      assetName: "",
      categoryId: "",
      itemType: "",
      serialNumber: "",
      purchaseOrderId: "",
      purchaseOrderLineId: "",
      purchaseDate: "",
      currentLocation: "",
    },
  });

  const preview = watch();

  const mutation = useMutation({
    mutationFn: registerAsset,
    onSuccess: (asset: Asset) => {
      void queryClient.invalidateQueries({ queryKey: ["asset-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["assets"] });
      toast.success("Asset registered");
      router.push(`/assets/${asset.assetId}`);
    },
  });

  const nonAssetForm = useForm<RegisterNonAssetStockInput>({
    resolver: zodResolver(registerNonAssetStockSchema),
    mode: "onTouched",
    defaultValues: {
      stockCode: "",
      itemName: "",
      inventoryType: "",
      categoryId: "",
      quantityOnHand: 1,
      unitOfMeasure: "EACH",
      purchaseOrderId: "",
      stockReceivedDate: new Date().toISOString().slice(0, 10),
      currentLocation: "",
      notes: "",
    },
  });
  const nonAssetPreview = nonAssetForm.watch();
  const nonAssetErrors = nonAssetForm.formState.errors;

  const nonAssetMutation = useMutation({
    mutationFn: registerNonAssetStockItem,
    onSuccess: (item) => {
      void queryClient.invalidateQueries({ queryKey: ["asset-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["non-asset-stock"] });
      toast.success("Non-asset stock recorded");
      router.push(`/assets/non-asset/${item.stockItemId}`);
    },
  });

  useUnsavedChangesWarning(
    entryKind === "asset"
      ? isDirty && !mutation.isSuccess
      : nonAssetForm.formState.isDirty && !nonAssetMutation.isSuccess,
  );

  function renderPurchaseOrder(
    value: string | undefined,
    onChange: (value: string) => void,
  ) {
    return (
      <FormField label="PO Number" className="min-w-0">
        <SearchableSelect
          value={value ?? ""}
          options={poOptions}
          searchable
          onChange={(next) => {
            onChange(next);
            rememberOrder(next);
          }}
          onSearchChange={setPoSearch}
          aria-label="Purchase order"
          placeholder={
            poPage.isFetching ? "Loading orders…" : "Select purchase order"
          }
          disabled={!canReadOrders}
        />
        {poPage.isError ? (
          <p role="status" className="text-xs text-muted-foreground">
            Purchase orders could not be loaded.
          </p>
        ) : null}
      </FormField>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="standard"
        title="Add Inventory Details"
        breadcrumbs={[
          { label: "Inventory Details", href: "/assets" },
          { label: "New" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/assets">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
        }
      />
      {!canManage ? (
        <Card className="p-6 text-sm text-muted-foreground">
          You need inventory management access to add an item.
        </Card>
      ) : (
        <>
          <div
            role="group"
            aria-label="Inventory category"
            className="flex flex-wrap gap-2"
          >
            {(
              [
                ["asset", "Fixed Asset"],
                ["non_asset", "Consumable Items"],
              ] as const
            ).map(([kind, label]) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant={entryKind === kind ? "default" : "outline"}
                aria-pressed={entryKind === kind}
                onClick={() => setEntryKind(kind)}
              >
                {label}
              </Button>
            ))}
          </div>
          {entryKind === "asset" ? (
            <form
              className="flex w-full max-w-4xl flex-col gap-4"
              noValidate
              onSubmit={handleSubmit((values) => {
                if (mutation.isPending || mutation.isSuccess) return;
                mutation.mutate(
                  canSeePurchaseCost
                    ? values
                    : { ...values, purchaseCost: undefined },
                );
              })}
            >
              <InventoryMetadataFields
                category="Fixed Asset"
                subcategory={preview.subcategory}
                onSubcategorySelect={(name) =>
                  setValue("subcategory", name, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                errors={errors}
                fields={{
                  type: register("itemType"),
                  subcategory: register("subcategory"),
                  make: register("make"),
                  model: register("model"),
                  identifier: register("serialNumber"),
                  description: register("description"),
                  purchaseDate: register("purchaseDate"),
                  purchaseCost: canSeePurchaseCost
                    ? register("purchaseCost")
                    : undefined,
                }}
                identification={
                  <>
                    <FormField
                      label="SAP Asset Code"
                      htmlFor="assetCode"
                      required
                      error={errors.assetCode?.message}
                    >
                      <Input
                        id="assetCode"
                        error={!!errors.assetCode}
                        {...register("assetCode")}
                      />
                    </FormField>
                    <FormField
                      label="Asset name"
                      htmlFor="assetName"
                      required
                      error={errors.assetName?.message}
                    >
                      <Input
                        id="assetName"
                        error={!!errors.assetName}
                        {...register("assetName")}
                      />
                    </FormField>
                  </>
                }
                purchaseOrder={
                  <Controller
                    control={control}
                    name="purchaseOrderId"
                    render={({ field }) =>
                      renderPurchaseOrder(field.value, field.onChange)
                    }
                  />
                }
                locationAndStock={
                  <FormField
                    label="Location"
                    htmlFor="currentLocation"
                    error={errors.currentLocation?.message}
                  >
                    <Input
                      id="currentLocation"
                      {...register("currentLocation")}
                    />
                  </FormField>
                }
              />
              {mutation.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  {mutation.error.message}
                </p>
              ) : null}
              <CreateFormActions>
                <Button variant="outline" asChild>
                  <Link href="/assets">Cancel</Link>
                </Button>
                <Button
                  type="submit"
                  loading={mutation.isPending}
                  disabled={mutation.isSuccess}
                >
                  Register asset
                </Button>
              </CreateFormActions>
            </form>
          ) : (
            <form
              className="flex w-full max-w-4xl flex-col gap-4"
              noValidate
              onSubmit={nonAssetForm.handleSubmit((values) => {
                if (nonAssetMutation.isPending || nonAssetMutation.isSuccess)
                  return;
                nonAssetMutation.mutate(
                  canSeePurchaseCost
                    ? values
                    : { ...values, purchaseCost: undefined },
                );
              })}
            >
              <InventoryMetadataFields
                category="Consumable Items"
                subcategory={nonAssetPreview.subcategory}
                onSubcategorySelect={(name) =>
                  nonAssetForm.setValue("subcategory", name, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                errors={nonAssetErrors}
                fields={{
                  type: nonAssetForm.register("inventoryType"),
                  subcategory: nonAssetForm.register("subcategory"),
                  make: nonAssetForm.register("make"),
                  model: nonAssetForm.register("model"),
                  identifier: nonAssetForm.register("itemIdentifier"),
                  description: nonAssetForm.register("notes"),
                  purchaseDate: nonAssetForm.register("purchaseDate"),
                  purchaseCost: canSeePurchaseCost
                    ? nonAssetForm.register("purchaseCost")
                    : undefined,
                }}
                identification={
                  <>
                    <FormField
                      label="IT Inventory Code (stock code)"
                      htmlFor="stockCode"
                      required
                      error={nonAssetErrors.stockCode?.message}
                    >
                      <Input
                        id="stockCode"
                        error={!!nonAssetErrors.stockCode}
                        {...nonAssetForm.register("stockCode")}
                      />
                    </FormField>
                    <FormField
                      label="Item name"
                      htmlFor="itemName"
                      required
                      error={nonAssetErrors.itemName?.message}
                    >
                      <Input
                        id="itemName"
                        error={!!nonAssetErrors.itemName}
                        {...nonAssetForm.register("itemName")}
                      />
                    </FormField>
                  </>
                }
                purchaseOrder={
                  <Controller
                    control={nonAssetForm.control}
                    name="purchaseOrderId"
                    render={({ field }) =>
                      renderPurchaseOrder(field.value, field.onChange)
                    }
                  />
                }
                locationAndStock={
                  <>
                    <FormField
                      label="Location"
                      htmlFor="na-location"
                      error={nonAssetErrors.currentLocation?.message}
                    >
                      <Input
                        id="na-location"
                        {...nonAssetForm.register("currentLocation")}
                      />
                    </FormField>
                    <FormField
                      label="Stock received date"
                      htmlFor="stockReceivedDate"
                      error={nonAssetErrors.stockReceivedDate?.message}
                    >
                      <Input
                        id="stockReceivedDate"
                        type="date"
                        {...nonAssetForm.register("stockReceivedDate")}
                      />
                    </FormField>
                    <FormField
                      label="Quantity"
                      htmlFor="quantityOnHand"
                      required
                      error={nonAssetErrors.quantityOnHand?.message}
                    >
                      <Input
                        id="quantityOnHand"
                        type="number"
                        step="any"
                        min={0}
                        error={!!nonAssetErrors.quantityOnHand}
                        {...nonAssetForm.register("quantityOnHand")}
                      />
                    </FormField>
                    <FormField
                      label="Unit of measure"
                      htmlFor="unitOfMeasure"
                      required
                      error={nonAssetErrors.unitOfMeasure?.message}
                    >
                      <NativeSelect
                        id="unitOfMeasure"
                        {...nonAssetForm.register("unitOfMeasure")}
                      >
                        {UNITS_OF_MEASURE.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                  </>
                }
              />
              {nonAssetMutation.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  {nonAssetMutation.error.message}
                </p>
              ) : null}
              <CreateFormActions>
                <Button variant="outline" asChild>
                  <Link href="/assets?view=non-asset">Cancel</Link>
                </Button>
                <Button
                  type="submit"
                  loading={nonAssetMutation.isPending}
                  disabled={nonAssetMutation.isSuccess}
                >
                  Save stock entry
                </Button>
              </CreateFormActions>
            </form>
          )}
        </>
      )}
    </div>
  );
}
