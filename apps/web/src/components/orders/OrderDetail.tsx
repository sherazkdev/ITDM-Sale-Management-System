"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Landmark, Pencil, Plus, Trash2 } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import {
  DetailField,
  DetailRecordLayout,
  RecordOverviewCard,
} from "@/components/crud/DetailRecordLayout";
import { DataTable, type Column } from "@/components/common/DataTable";
import { StatusPill } from "@/components/common/StatusPill";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { QuickTip } from "@/components/common/QuickTip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import {
  addPurchaseOrderLine,
  deletePurchaseOrder,
  fetchPurchaseOrder,
  removePurchaseOrderLine,
  updatePurchaseOrderDraft,
  updatePurchaseOrderLine,
  type PurchaseOrderLine,
} from "@/lib/api/purchase-orders";
import {
  purchaseOrderLineSchema,
  type PurchaseOrderLineInput,
} from "@/lib/validators/purchase-order";
import { ApiClientError } from "@/lib/api/client";
import { formatDateOnly } from "@/lib/utils";
import { formatOrderCents, orderAmountCents, orderTypeDisplay } from "@/lib/domain/po-classification";
import {
  D03_POLICY_MESSAGE,
  PO_STATUS_LABELS,
  PO_AUTO_APPROVAL_MESSAGE,
  PO_SHOW_LEGACY_WORKFLOW_ACTIONS,
  PO_WORKFLOW_BLOCKED,
  isPoComposableStatus,
  poStatusToPill,
} from "@/lib/domain/purchase-order-ui";
import { orderReferenceFields } from "./OrderFormDetails";

function WorkflowActionButton({
  label,
  disabled,
  tooltip,
  onClick,
}: {
  label: string;
  disabled: boolean;
  tooltip: string;
  onClick?: () => void;
}) {
  const button = (
    <Button variant="outline" size="md" disabled={disabled} onClick={disabled ? undefined : onClick}>
      {label}
    </Button>
  );

  if (!disabled) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{button}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export default function OrderDetail({ orderType = "PO" }: { orderType?: "PO" | "LVO" }) {
  const basePath = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  const orderLabel = orderType === "LVO" ? "Low Value Orders" : "Purchase orders";
  const params = useParams();
  const id = String(params.id ?? "");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.purchaseOrdersManage);

  const [lineOpen, setLineOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<PurchaseOrderLine>();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [removeLineId, setRemoveLineId] = useState<string | null>(null);
  const [fxOpen, setFxOpen] = useState(false);
  const [fxRate, setFxRate] = useState("");
  const [fxDate, setFxDate] = useState("");
  const [fxSource, setFxSource] = useState("");
  const [fxError, setFxError] = useState<string | null>(null);

  const { data: po, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["purchase-order", id],
    queryFn: () => fetchPurchaseOrder(id),
    enabled: !!id,
  });

  const isComposable = isPoComposableStatus(po?.status);
  const nextLineNumber = Math.max(0, ...(po?.lines ?? []).map((line) => line.lineNumber)) + 1;
  const workflowTooltip = D03_POLICY_MESSAGE;

  const lineForm = useForm<PurchaseOrderLineInput>({
    resolver: zodResolver(purchaseOrderLineSchema),
    defaultValues: {
      lineNumber: nextLineNumber,
      description: "",
      lineType: "goods",
      quantity: 1,
      unitPrice: 0,
    },
  });

  const invalidatePo = () => {
    void queryClient.invalidateQueries({ queryKey: ["purchase-order", id] });
    void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
  };

  const saveLineMutation = useMutation({
    mutationFn: ({ lineNumber, ...fields }: PurchaseOrderLineInput) => editingLine
      ? updatePurchaseOrderLine(id, editingLine.purchaseOrderLineId, fields)
      : addPurchaseOrderLine(id, { lineNumber, ...fields }),
    onSuccess: (updated) => {
      toast.success(editingLine ? "Line updated" : "Line added");
      queryClient.setQueryData(["purchase-order", id], updated);
      invalidatePo();
      setLineOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to save line");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deletePurchaseOrder(id),
    onSuccess: () => {
      toast.success("Order deleted");
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      router.replace(basePath);
    },
    onError: (err) => {
      setDeleteOpen(false);
      toast.error(err instanceof ApiClientError ? err.message : "Failed to delete order");
    },
  });

  const fxMutation = useMutation({
    mutationFn: () =>
      updatePurchaseOrderDraft(id, {
        fxRateToUsd: Number(fxRate),
        fxRateDate: fxDate,
        fxRateSource: fxSource.trim(),
      }),
    onSuccess: (updated) => {
      toast.success(
        updated.orderType ? `Rate recorded — ${updated.orderType}` : "Exchange rate recorded",
      );
      invalidatePo();
      setFxOpen(false);
    },
    onError: (err) => {
      setFxError(err instanceof ApiClientError ? err.message : "Failed to record the rate");
    },
  });

  const removeLineMutation = useMutation({
    mutationFn: (lineId: string) => removePurchaseOrderLine(id, lineId),
    onSuccess: () => {
      toast.success("Line removed");
      invalidatePo();
      setRemoveLineId(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to remove line");
    },
  });

  const lineColumns: Column<PurchaseOrderLine>[] = [
    {
      key: "lineNumber",
      header: "#",
      cell: (line) => line.lineNumber,
    },
    {
      key: "description",
      header: "Description",
      cell: (line) => line.description,
    },
    {
      key: "lineType",
      header: "Material/Service",
      hideOnMobile: true,
      cell: (line) => line.lineType,
    },
    {
      key: "quantity",
      header: "Qty",
      cell: (line) => `${line.quantity}${line.unitOfMeasure ? ` ${line.unitOfMeasure}` : ""}`,
    },
    {
      key: "unitPrice",
      header: "Unit price",
      hideOnMobile: true,
      cell: (line) =>
        po ? formatOrderCents(orderAmountCents(line.unitPrice), po.currency) : line.unitPrice,
    },
    {
      key: "lineSubtotal",
      header: "Subtotal",
      cell: (line) =>
        po ? formatOrderCents(orderAmountCents(line.lineSubtotal), po.currency) : line.lineSubtotal,
    },
    ...(canManage && isComposable
      ? [
          {
            key: "actions",
            header: "",
            cell: (line: PurchaseOrderLine) => (
              <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" aria-label={`Edit line ${line.lineNumber}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setEditingLine(line);
                  lineForm.reset({
                    lineNumber: line.lineNumber, description: line.description, lineType: line.lineType,
                    unitOfMeasure: line.unitOfMeasure ?? "", quantity: line.quantity, unitPrice: line.unitPrice,
                  });
                  saveLineMutation.reset();
                  setLineOpen(true);
                }}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remove line"
                onClick={(e) => {
                  e.stopPropagation();
                  setRemoveLineId(line.purchaseOrderLineId);
                }}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
              </div>
            ),
          } satisfies Column<PurchaseOrderLine>,
        ]
      : []),
  ];

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={orderLabel} description="Loading…" />
        <Card className="h-48 animate-pulse bg-muted/30" />
      </div>
    );
  }

  if (isError || !po) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={orderLabel} />
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Purchase order not found."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  if ((orderType === "LVO" && po.orderType !== "LVO") || (orderType === "PO" && po.orderType === "LVO")) {
    return <p role="alert">Order type does not match this workflow. <Link href={`${po.orderType === "LVO" ? "/low-value-orders" : "/purchase-orders"}/${id}`}>Open the correct order</Link></p>;
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex flex-col gap-6">
        <PageHeader
          title={po.poNumber}
          description={po.vendor?.vendorName ?? "Purchase order detail"}
          breadcrumbs={[
            { label: orderLabel, href: basePath },
            { label: po.poNumber },
          ]}
          actions={
            <div className="flex flex-wrap gap-2">
              {canManage && isComposable ? <Button asChild variant="outline"><Link href={`${basePath}/${id}/edit`}>Edit</Link></Button> : null}
              {canManage && isComposable && po.orderType ? (
                <Button variant="outline" onClick={() => setDeleteOpen(true)}>Delete order</Button>
              ) : null}
              <Button variant="outline" size="md" asChild>
                <Link href={basePath}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Link>
              </Button>
              {canManage && PO_SHOW_LEGACY_WORKFLOW_ACTIONS ? (
                <>
                  <WorkflowActionButton
                    label="Submit"
                    disabled={PO_WORKFLOW_BLOCKED || !isComposable}
                    tooltip={workflowTooltip}
                  />
                  <WorkflowActionButton
                    label="Approve"
                    disabled={PO_WORKFLOW_BLOCKED}
                    tooltip={workflowTooltip}
                  />
                  <WorkflowActionButton
                    label="Cancel PO"
                    disabled={PO_WORKFLOW_BLOCKED}
                    tooltip={workflowTooltip}
                  />
                </>
              ) : null}
            </div>
          }
        />

        {PO_WORKFLOW_BLOCKED ? (
          <QuickTip title="Purchase order approval">{PO_AUTO_APPROVAL_MESSAGE}</QuickTip>
        ) : null}

        <RecordOverviewCard>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">{po.poNumber}</h2>
              <p className="text-sm text-muted-foreground truncate">
                {po.vendor?.vendorName ?? po.vendorId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill
                status={poStatusToPill(po.status)}
                label={PO_STATUS_LABELS[po.status] ?? po.status}
                dot
              />
              <span
                className={
                  po.orderType
                    ? "rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                    : "rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                }
                data-testid="po-order-type"
              >
                {po.orderType
                  ? orderTypeDisplay(po.orderType)
                  : orderTypeDisplay(null, po.currency !== "USD" && orderAmountCents(po.totalAmount) > 0n ? "FX_REQUIRED" : "NO_LINES")}
              </span>
              <span className="text-sm font-semibold tabular">
                {formatOrderCents(orderAmountCents(po.totalAmount), po.currency)}
              </span>
              {po.currency !== "USD" && po.usdEquivalentAmount ? (
                <span className="text-xs text-muted-foreground tabular">
                  ≈ {formatOrderCents(orderAmountCents(po.usdEquivalentAmount), "USD")}
                </span>
              ) : null}
            </div>
          </div>
        </RecordOverviewCard>

        <DetailRecordLayout
          aside={
            <SectionCard title="Header">
              <dl className="flex flex-col gap-3">
                <DetailField label="Order Date" value={formatDateOnly(po.poDate)} />
                <DetailField label="OPEX/CAPEX" value={po.expenseType ?? "—"} />
                <DetailField label="Plant" value={po.plant ?? "—"} />
                <DetailField label="Currency" value={po.currency} />
                <DetailField label="Requisitioner" value={po.requisitioner
                  ? `${po.requisitioner.fullName} (${po.requisitioner.employeeNumber})` : "—"} />
                {orderReferenceFields.map(({ name, label }) => (
                  <DetailField key={name} label={label} value={po[name] || "—"} />
                ))}
                <DetailField label="Valid until" value={formatDateOnly(po.validUntil)} />
                <DetailField
                  label="Contract"
                  value={
                    po.contract ? (
                      <Link
                        href={`/contracts/${po.contract.contractId}`}
                        className="text-primary hover:underline"
                      >
                        {po.contract.contractNumber}
                      </Link>
                    ) : (
                      "—"
                    )
                  }
                />
                <DetailField
                  label="Document path"
                  value={po.documentPath?.trim() ? po.documentPath : "—"}
                />
                {po.subject ? <DetailField label="Subject" value={po.subject} /> : null}
                {po.quotationReference || po.quotationDate ? (
                  <DetailField
                    label="Quotation"
                    value={`${po.quotationReference ?? "—"}${po.quotationDate ? ` · ${formatDateOnly(po.quotationDate)}` : ""}`}
                  />
                ) : null}
                {po.deliveryContact ? <DetailField label="Delivery contact" value={po.deliveryContact} /> : null}
                {po.deliveryPeriod ? <DetailField label="Delivery / work completion period" value={po.deliveryPeriod} /> : null}
                {po.incoterms ? <DetailField label="Incoterms" value={po.incoterms} /> : null}
                {po.deliveryLocation ? <DetailField label="Delivery location" value={po.deliveryLocation} /> : null}
                {po.termsNotes ? <DetailField label="Terms / notes" value={po.termsNotes} /> : null}
                {po.currency !== "USD" ? (
                  <DetailField
                    label={`Manual FX (${po.currency} → USD)`}
                    value={
                      po.fxRateToUsd ? (
                        <span>
                          1 {po.currency} = {Number(po.fxRateToUsd)} USD
                          <span className="block text-xs text-muted-foreground">
                            {formatDateOnly(po.fxRateDate ?? null)} · {po.fxRateSource ?? "—"}
                          </span>
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400">
                          Not recorded — USD equivalent unavailable
                        </span>
                      )
                    }
                  />
                ) : null}
              </dl>
              {canManage && po.currency !== "USD" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setFxRate(po.fxRateToUsd ? String(Number(po.fxRateToUsd)) : "");
                    setFxDate(po.fxRateDate?.slice(0, 10) ?? "");
                    setFxSource(po.fxRateSource ?? "");
                    setFxError(null);
                    setFxOpen(true);
                  }}
                >
                  <Landmark className="h-4 w-4" />
                  {po.fxRateToUsd ? "Update FX rate" : "Record FX rate"}
                </Button>
              ) : null}
            </SectionCard>
          }
        >
          <SectionCard
            title="Lines"
            flush
            action={
              canManage && isComposable ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingLine(undefined);
                    saveLineMutation.reset();
                    lineForm.reset({
                      lineNumber: nextLineNumber,
                      description: "",
                      lineType: "goods",
                      quantity: 1,
                      unitPrice: 0,
                    });
                    setLineOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add line
                </Button>
              ) : null
            }
          >
            <DataTable
              data={po.lines ?? []}
              columns={lineColumns}
              getRowId={(line) => line.purchaseOrderLineId}
              empty={
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No lines yet.{isComposable && canManage ? " Add a line to complete this PO." : ""}
                </p>
              }
            />
          </SectionCard>
        </DetailRecordLayout>

        <Dialog open={lineOpen} onOpenChange={setLineOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingLine ? "Edit line" : "Add line"}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={lineForm.handleSubmit((values) => saveLineMutation.mutate(values))}
              className="flex flex-col gap-4"
              noValidate
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lineNumber">Line number</Label>
                  <Input
                    id="lineNumber"
                    type="number"
                    min={1}
                    readOnly={!!editingLine}
                    error={!!lineForm.formState.errors.lineNumber}
                    {...lineForm.register("lineNumber")}
                  />
                  {lineForm.formState.errors.lineNumber ? (
                    <p className="text-xs text-destructive">
                      {lineForm.formState.errors.lineNumber.message}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lineType">Material/Service</Label>
                  <Input id="lineType" {...lineForm.register("lineType")} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="unitOfMeasure">Unit of measure</Label>
                  <Input id="unitOfMeasure" placeholder="EA" {...lineForm.register("unitOfMeasure")} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="description">Description</Label>
                <Input
                  id="description"
                  error={!!lineForm.formState.errors.description}
                  {...lineForm.register("description")}
                />
                {lineForm.formState.errors.description ? (
                  <p className="text-xs text-destructive">
                    {lineForm.formState.errors.description.message}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="quantity">Quantity</Label>
                  <Input
                    id="quantity"
                    type="number"
                    min={0}
                    step="any"
                    error={!!lineForm.formState.errors.quantity}
                    {...lineForm.register("quantity")}
                  />
                  {lineForm.formState.errors.quantity ? (
                    <p className="text-xs text-destructive">
                      {lineForm.formState.errors.quantity.message}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="unitPrice">Unit price</Label>
                  <Input
                    id="unitPrice"
                    type="number"
                    min={0}
                    step="0.01"
                    error={!!lineForm.formState.errors.unitPrice}
                    {...lineForm.register("unitPrice")}
                  />
                  {lineForm.formState.errors.unitPrice ? (
                    <p className="text-xs text-destructive">
                      {lineForm.formState.errors.unitPrice.message}
                    </p>
                  ) : null}
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setLineOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={saveLineMutation.isPending}>
                  {editingLine ? "Save line" : "Add line"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete order?"
          description={`Delete ${po.poNumber} and its lines. Orders with linked records cannot be deleted.`}
          confirmLabel="Delete order" loading={deleteMutation.isPending} destructive
          onConfirm={() => deleteMutation.mutate()} />

        <Dialog open={fxOpen} onOpenChange={setFxOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Manual exchange rate</DialogTitle>
            </DialogHeader>
            <form
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(fxRate);
                if (!Number.isFinite(n) || n <= 0) return setFxError("Enter a positive rate.");
                if (!fxDate) return setFxError("Rate date is required.");
                if (!fxSource.trim()) return setFxError("Rate source is required.");
                setFxError(null);
                fxMutation.mutate();
              }}
            >
              <p className="text-sm text-muted-foreground">
                ITDMS never fetches a live rate. Record the rate Finance used, with its date and source; the
                order type is preserved when the total changes.
              </p>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="fx-rate">1 {po.currency} = ? USD</Label>
                <Input id="fx-rate" inputMode="decimal" value={fxRate} onChange={(e) => setFxRate(e.target.value)} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fx-date">Rate date</Label>
                  <Input id="fx-date" type="date" value={fxDate} onChange={(e) => setFxDate(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fx-source">Rate source</Label>
                  <Input id="fx-source" value={fxSource} onChange={(e) => setFxSource(e.target.value)} />
                </div>
              </div>
              {fxError ? (
                <p className="text-xs text-destructive" role="alert">
                  {fxError}
                </p>
              ) : null}
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setFxOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={fxMutation.isPending}>
                  Save rate
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={!!removeLineId}
          onOpenChange={(open) => !open && setRemoveLineId(null)}
          title="Remove line?"
          description="This line will be removed from the purchase order."
          confirmLabel="Remove"
          destructive
          loading={removeLineMutation.isPending}
          onConfirm={() => {
            if (removeLineId) removeLineMutation.mutate(removeLineId);
          }}
        />
      </div>
    </TooltipProvider>
  );
}
