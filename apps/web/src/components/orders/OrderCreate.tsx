"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, Controller, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, ShoppingCart, Trash2, FileText, Landmark } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { FORM_HINTS } from "@/lib/form-field-hints";
import { FormField } from "@/components/forms/FormField";
import { fieldErrorMessage, fieldHasError } from "@/lib/forms/field-error";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes-warning";
import { CreateFormActions, CreateFormLayout } from "@/components/crud/CreateFormLayout";
import {
  CreateFormPreviewCard,
  CreateFormTips,
  CreateFormValidationCard,
} from "@/components/crud/CreateFormAside";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { createPurchaseOrderDraft, type PurchaseOrder } from "@/lib/api/purchase-orders";
import { fetchVendors } from "@/lib/api/vendors";
import { fetchContracts } from "@/lib/api/contracts";
import {
  createPurchaseOrderSchema,
  type CreatePurchaseOrderInput,
} from "@/lib/validators/purchase-order";
import { ApiClientError } from "@/lib/api/client";
import { PO_AUTO_APPROVAL_MESSAGE, ORDER_TYPE_RULE_NOTE } from "@/lib/domain/purchase-order-ui";
import {
  exactLineTotalCents,
  formatOrderCents,
  orderTypeDisplay,
  previewExactOrderTotals,
} from "@/lib/domain/po-classification";
import { OrderFormDetails } from "./OrderFormDetails";

const LINE_TYPES = [
  { value: "goods", label: "Goods" },
  { value: "service", label: "Service" },
  { value: "license", label: "Licence / subscription" },
  { value: "charge", label: "Charge (freight, installation…)" },
] as const;

const EMPTY_LINE = { description: "", lineType: "goods", unitOfMeasure: "", quantity: 1, unitPrice: 0 };

export default function OrderCreate({ orderType = "PO" }: { orderType?: "PO" | "LVO" }) {
  const basePath = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  const orderLabel = orderType === "LVO" ? "Low Value Orders" : "Purchase orders";
  const router = useRouter();
  const searchParams = useSearchParams();
  const vendorSearch = searchParams.get("vendor")?.trim() ?? "";
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.purchaseOrdersManage);

  const { data: vendorPage, isLoading: vendorsLoading } = useQuery({
    queryKey: ["vendors", "select", "po-new", vendorSearch],
    queryFn: () =>
      fetchVendors({
        page: 1,
        pageSize: 100,
        isActive: true,
        search: vendorSearch || undefined,
      }),
  });

  const vendorOptions = (vendorPage?.data ?? []).map((v) => ({
    value: v.vendorId,
    label: v.vendorName,
  }));

  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    setValue,
    formState: { errors, isDirty, touchedFields, isSubmitted },
  } = useForm<CreatePurchaseOrderInput>({
    resolver: zodResolver(createPurchaseOrderSchema),
    mode: "onTouched",
    defaultValues: {
      orderType,
      poNumber: "",
      vendorId: "",
      contractId: "",
      poDate: "",
      currency: orderType === "LVO" ? "PKR" : "USD",
      validUntil: "",
      subject: "",
      quotationReference: "",
      quotationDate: "",
      deliveryContact: "",
      deliveryLocation: "",
      deliveryPeriod: "",
      incoterms: "",
      termsNotes: "",
      fxRateToUsd: "",
      fxRateDate: "",
      fxRateSource: "",
      lines: [],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "lines" });

  useUnsavedChangesWarning(isDirty);

  const preview = watch();
  const vendorId = preview.vendorId;
  const vendorName = vendorOptions.find((v) => v.value === preview.vendorId)?.label ?? "Vendor";
  const currency = (preview.currency || "USD").toUpperCase();
  const isUsd = currency === "USD";
  const lines = preview.lines ?? [];
  const classification = previewExactOrderTotals({
    lines,
    currency,
    fxRateToUsd: preview.fxRateToUsd,
  });

  const { data: contractPage } = useQuery({
    queryKey: ["contracts", "vendor", vendorId],
    queryFn: () => fetchContracts({ page: 1, pageSize: 100, vendorId }),
    enabled: !!vendorId,
  });

  const contractOptions = (contractPage?.data ?? []).map((c) => ({
    value: c.contractId,
    label: c.contractNumber,
  }));

  const mutation = useMutation({
    mutationFn: createPurchaseOrderDraft,
    onSuccess: (po: PurchaseOrder) => {
      toast.success(
        po.orderType ? `${po.orderType} ${po.poNumber} recorded` : `Order ${po.poNumber} recorded`,
      );
      router.push(`${basePath}/${po.purchaseOrderId}`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to create purchase order");
    },
  });

  // Header fields are flat; `lines` has nested touched state that the flat helper does not model.
  const touched = touchedFields as Partial<Record<keyof CreatePurchaseOrderInput, boolean>>;

  const lineError = (index: number, key: "description" | "quantity" | "unitPrice") =>
    errors.lines?.[index]?.[key]?.message;

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          variant="standard"
          title={orderType === "LVO" ? "Add Low Value Order" : "New purchase order"}
          description="Record a PO or LVO that was approved outside ITDMS."
        />
        <Card className="p-6 text-sm text-muted-foreground">
          You need the purchaseOrders.manage permission to record purchase orders.{" "}
          <Link href={basePath} className="text-primary hover:underline">
            Back to list
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="standard"
        title={orderType === "LVO" ? "Add Low Value Order" : "New purchase order"}
        description="Record this order after external SAP / manual approval. Its type is fixed by this workflow."
        breadcrumbs={[{ label: orderLabel, href: basePath }, { label: "New" }]}
        actions={
          <Button variant="outline" size="md" asChild>
            <Link href={basePath}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
        }
      />

      <CreateFormLayout
        aside={
          <>
            <CreateFormValidationCard requiredFields={["PO number", "Vendor", "PO date", "Currency"]} />
            <CreateFormPreviewCard title="Order preview">
              <p className="font-medium truncate">{preview.poNumber || "PO number"}</p>
              <p className="text-xs text-muted-foreground truncate">{vendorName}</p>
              <p className="text-xs text-muted-foreground">
                {preview.poDate || "PO date"} · {currency}
              </p>
              <p className="mt-2 text-sm font-semibold tabular" data-testid="po-new-total">
                Total {formatOrderCents(classification.totalCents, currency)}
              </p>
              {classification.usdCents !== null && !isUsd ? (
                <p className="text-xs text-muted-foreground tabular">
                  ≈ {formatOrderCents(classification.usdCents, "USD")} at the manual rate
                </p>
              ) : null}
              <p className="mt-1 text-sm" data-testid="po-new-order-type">
                {orderTypeDisplay(orderType)}
              </p>
            </CreateFormPreviewCard>
            <CreateFormTips
              tips={[
                ORDER_TYPE_RULE_NOTE,
                PO_AUTO_APPROVAL_MESSAGE,
                "Lines can also be added later on the order page. Charges and discounts are entered as lines.",
              ]}
            />
          </>
        }
      >
        <form
          onSubmit={handleSubmit((values) => {
            if (!values.expenseType) setError("expenseType", { message: "Select OPEX or CAPEX" });
            if (!values.plant) setError("plant", { message: "Select a plant" });
            if (values.expenseType && values.plant) mutation.mutate({ ...values, orderType });
          })}
          className="flex flex-col gap-6"
          noValidate
        >
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShoppingCart className="h-4 w-4 text-primary" />
                Purchase order header
              </CardTitle>
              <span className="text-xs font-medium text-destructive">* Required</span>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField
                className="md:col-span-2"
                label={orderType === "LVO" ? "LVO number" : "PO number"}
                htmlFor="poNumber"
                required
                description={FORM_HINTS.poNumber}
                error={fieldErrorMessage("poNumber", touched, isSubmitted, errors)}
              >
                <Input
                  id="poNumber"
                  error={fieldHasError("poNumber", touched, isSubmitted, errors)}
                  {...register("poNumber")}
                />
              </FormField>

              <FormField
                className="md:col-span-2"
                label="Contractor/Supplier"
                htmlFor="vendorId"
                required
                description="Supplier the order is issued to."
                error={fieldErrorMessage("vendorId", touched, isSubmitted, errors)}
              >
                <Controller
                  control={control}
                  name="vendorId"
                  render={({ field }) => (
                    <SearchableSelect
                      aria-label="Vendor"
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={vendorsLoading ? "Loading…" : "Search or select vendor"}
                      searchPlaceholder="Search vendors…"
                      options={vendorOptions}
                    />
                  )}
                />
              </FormField>

              <FormField
                className="md:col-span-2"
                label="Contract"
                htmlFor="contractId"
                description="Link the vendor contract when the order is covered by one. Invoices inherit this contract."
              >
                <Controller
                  control={control}
                  name="contractId"
                  render={({ field }) => (
                    <SearchableSelect
                      aria-label="Contract"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      disabled={!vendorId}
                      placeholder={vendorId ? "Search or select contract (optional)" : "Select vendor first"}
                      searchPlaceholder="Search contracts…"
                      options={[{ value: "", label: "No contract" }, ...contractOptions]}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Order Date"
                htmlFor="poDate"
                required
                description="Document date printed on the order."
                error={fieldErrorMessage("poDate", touched, isSubmitted, errors)}
              >
                <Input
                  id="poDate"
                  type="date"
                  error={fieldHasError("poDate", touched, isSubmitted, errors)}
                  {...register("poDate")}
                />
              </FormField>
              <OrderFormDetails
                register={register}
                requisitionerId={preview.requisitionerId ?? ""}
                onRequisitionerChange={(id) => setValue("requisitionerId", id || null, { shouldDirty: true })}
                canSearchEmployees={hasPermission(PermissionKeys.employeesRead)}
                errors={errors}
              />
              <FormField
                label="Currency"
                htmlFor="currency"
                required
                description="Three-letter ISO code (USD, PKR, EUR…)."
                error={fieldErrorMessage("currency", touched, isSubmitted, errors)}
              >
                <Input
                  id="currency"
                  maxLength={3}
                  className="uppercase"
                  error={fieldHasError("currency", touched, isSubmitted, errors)}
                  {...register("currency")}
                />
              </FormField>
              <FormField
                className="md:col-span-2"
                label="Valid until"
                htmlFor="validUntil"
                description="Last date the vendor may fulfil this order (optional). Drives expiry reminders."
              >
                <Input id="validUntil" type="date" {...register("validUntil")} />
              </FormField>
            </CardContent>
          </Card>

          {!isUsd ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Landmark className="h-4 w-4 text-primary" />
                  Manual exchange rate ({currency} → USD)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <p className="md:col-span-3 text-xs text-muted-foreground">
                  ITDMS never fetches or assumes an exchange rate. Without a documented rate the order is saved
                  without a USD equivalent. The selected order type is preserved.
                </p>
                <FormField
                  label={`1 ${currency} = ? USD`}
                  htmlFor="fxRateToUsd"
                  error={errors.fxRateToUsd?.message}
                >
                  <Input id="fxRateToUsd" inputMode="decimal" placeholder="e.g. 0.0036" {...register("fxRateToUsd")} />
                </FormField>
                <FormField label="Rate date" htmlFor="fxRateDate" error={errors.fxRateDate?.message}>
                  <Input id="fxRateDate" type="date" {...register("fxRateDate")} />
                </FormField>
                <FormField label="Rate source" htmlFor="fxRateSource" error={errors.fxRateSource?.message}>
                  <Input id="fxRateSource" placeholder="e.g. Finance memo / bank rate" {...register("fxRateSource")} />
                </FormField>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShoppingCart className="h-4 w-4 text-primary" />
                Order lines
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append({ ...EMPTY_LINE })}
                data-testid="po-new-add-line"
              >
                <Plus className="h-4 w-4" />
                Add line
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {fields.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No lines yet. Add the order items here or later on the detail page.
                </p>
              ) : null}
              {fields.map((field, index) => {
                const l = lines[index];
                const subtotal = l ? exactLineTotalCents(l.quantity, l.unitPrice) : 0n;
                return (
                  <div
                    key={field.id}
                    className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 md:grid-cols-12"
                    data-testid={`po-new-line-${index + 1}`}
                  >
                    <div className="col-span-2 md:col-span-4">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`line-${index}-description`}>
                        Line {index + 1} description
                      </label>
                      <Input id={`line-${index}-description`} {...register(`lines.${index}.description`)} />
                      {lineError(index, "description") ? (
                        <p className="mt-1 text-xs text-destructive">{lineError(index, "description")}</p>
                      ) : null}
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`line-${index}-type`}>
                        Material/Service
                      </label>
                      <NativeSelect id={`line-${index}-type`} {...register(`lines.${index}.lineType`)}>
                        {LINE_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="md:col-span-1">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`line-${index}-uom`}>
                        UoM
                      </label>
                      <Input id={`line-${index}-uom`} placeholder="EA" {...register(`lines.${index}.unitOfMeasure`)} />
                    </div>
                    <div className="md:col-span-1">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`line-${index}-qty`}>
                        Quantity
                      </label>
                      <Input id={`line-${index}-qty`} inputMode="decimal" {...register(`lines.${index}.quantity`)} />
                      {lineError(index, "quantity") ? (
                        <p className="mt-1 text-xs text-destructive">{lineError(index, "quantity")}</p>
                      ) : null}
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`line-${index}-price`}>
                        Unit price ({currency})
                      </label>
                      <Input id={`line-${index}-price`} inputMode="decimal" {...register(`lines.${index}.unitPrice`)} />
                      {lineError(index, "unitPrice") ? (
                        <p className="mt-1 text-xs text-destructive">{lineError(index, "unitPrice")}</p>
                      ) : null}
                    </div>
                    <div className="flex items-end justify-between gap-2 md:col-span-2">
                      <div className="text-sm tabular">
                        <span className="block text-xs text-muted-foreground">Line total</span>
                        {formatOrderCents(subtotal, currency)}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove line ${index + 1}`}
                        onClick={() => remove(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
              {fields.length > 0 ? (
                <div className="flex flex-wrap items-center justify-end gap-4 border-t border-border pt-3 text-sm">
                  <span className="text-muted-foreground">
                    {orderTypeDisplay(orderType)}
                  </span>
                  <span className="font-semibold tabular">
                    Order total {formatOrderCents(classification.totalCents, currency)}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4 text-primary" />
                Document details (optional)
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField className="md:col-span-2" label="Subject" htmlFor="subject">
                <Input id="subject" {...register("subject")} />
              </FormField>
              <FormField label="Quotation reference" htmlFor="quotationReference">
                <Input id="quotationReference" {...register("quotationReference")} />
              </FormField>
              <FormField label="Quotation date" htmlFor="quotationDate">
                <Input id="quotationDate" type="date" {...register("quotationDate")} />
              </FormField>
              <FormField label="Delivery contact" htmlFor="deliveryContact">
                <Input id="deliveryContact" {...register("deliveryContact")} />
              </FormField>
              <FormField label="Delivery location" htmlFor="deliveryLocation">
                <Input id="deliveryLocation" {...register("deliveryLocation")} />
              </FormField>
              <FormField className="md:col-span-2" label="Terms / notes" htmlFor="termsNotes">
                <textarea
                  id="termsNotes"
                  rows={3}
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
                  {...register("termsNotes")}
                />
              </FormField>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm">Delivery / work completion period<Input aria-label="Delivery / work completion period" maxLength={255} {...register("deliveryPeriod")} /></label>
            <label className="text-sm">Incoterms<Input aria-label="Incoterms" maxLength={128} {...register("incoterms")} /></label>
          </div>
          <CreateFormActions>
            <Button type="button" variant="outline" size="md" asChild>
              <Link href={basePath}>Cancel</Link>
            </Button>
            <Button type="submit" size="md" loading={mutation.isPending}>
              {orderType === "LVO" ? "Create Low Value Order" : "Create purchase order"}
            </Button>
          </CreateFormActions>
        </form>
      </CreateFormLayout>
    </div>
  );
}
