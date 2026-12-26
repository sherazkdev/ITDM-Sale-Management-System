"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Pencil } from "lucide-react";

import { useRecordEditDialog } from "@/lib/hooks/use-record-edit-dialog";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import {
  DetailField,
  DetailRecordLayout,
  RecordOverviewCard,
} from "@/components/crud/DetailRecordLayout";
import { DataTable, type Column } from "@/components/common/DataTable";
import { StatusPill } from "@/components/common/StatusPill";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterSelect } from "@/components/common/FilterSelect";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import {
  fetchContract,
  fetchContractPurchaseOrders,
  updateContract,
  fetchContractFinancialSummary,
  type PurchaseOrderSummary,
} from "@/lib/api/contracts";
import { fetchVendors } from "@/lib/api/vendors";
import { updateContractSchema, type UpdateContractInput } from "@/lib/validators/contract";
import { ApiClientError } from "@/lib/api/client";
import { formatCurrency, formatDateOnly } from "@/lib/utils";
import { formatContractValue } from "@/lib/domain/contract-ui";
import { ContractAssignmentFields, ContractDepartment, ContractEndUser } from "@/components/forms/ContractAssignments";
import { poStatusToPill } from "@/lib/domain/purchase-order-ui";

export default function ContractDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.contractsManage);
  const canSeeFinancials = hasPermission(PermissionKeys.invoicesRead);


  const { data: contract, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["contract", id],
    queryFn: () => fetchContract(id),
    enabled: !!id,
  });

  const [editOpen, setEditOpen] = useRecordEditDialog(canManage && !!contract);
  const { data: relatedPos, isLoading: posLoading } = useQuery({
    queryKey: ["contract", id, "purchase-orders"],
    queryFn: () => fetchContractPurchaseOrders(id),
    enabled: !!id,
  });

  const { data: vendorPage } = useQuery({
    queryKey: ["vendors", "select", "contract-edit"],
    queryFn: () => fetchVendors({ page: 1, pageSize: 100, isActive: true }),
    enabled: editOpen,
  });

  const vendorOptions = (vendorPage?.data ?? []).map((v) => ({
    value: v.vendorId,
    label: v.vendorName,
  }));

  const { data: financials } = useQuery({
    queryKey: ["contract", id, "financial-summary"],
    queryFn: () => fetchContractFinancialSummary(id),
    enabled: !!id && canSeeFinancials,
  });

  const editForm = useForm<UpdateContractInput>({
    resolver: zodResolver(updateContractSchema),
    values: contract
      ? {
          vendorId: contract.vendorId,
          startDate: contract.startDate.slice(0, 10),
          expiryDate: contract.expiryDate.slice(0, 10),
          contractValue: contract.contractValue ?? "",
          plant: contract.plant ?? "", budgetHead: contract.budgetHead ?? "",
          accountAssignmentCategory: contract.accountAssignmentCategory ?? "",
          departmentId: contract.departmentId ?? "", endUserId: contract.endUserId ?? "",
          renewalStatus: contract.renewalStatus ?? "",
          currency: contract.currency ?? "",
        }
      : undefined,
  });

  const { dirtyFields: contractDirtyFields } = editForm.formState;
  const updateMutation = useMutation({
    mutationFn: (input: UpdateContractInput) => updateContract(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(["contract", id], updated);
      toast.success("Contract updated");
      void queryClient.invalidateQueries({ queryKey: ["contract", id] });
      void queryClient.invalidateQueries({ queryKey: ["contracts"] });
      setEditOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed");
    },
  });

  const poColumns: Column<PurchaseOrderSummary>[] = [
    {
      key: "poNumber",
      header: "PO number",
      cell: (po) => <span className="font-medium">{po.poNumber}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (po) => <StatusPill status={poStatusToPill(po.status)} dot />,
    },
    {
      key: "totalAmount",
      header: "Total",
      cell: (po) => formatCurrency(Number(po.totalAmount), po.currency),
    },
    {
      key: "poDate",
      header: "Date",
      hideOnMobile: true,
      cell: (po) => formatDateOnly(po.poDate),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Contract" description="Loading…" />
        <Card className="h-48 animate-pulse bg-muted/30" />
      </div>
    );
  }

  if (isError || !contract) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Contract" />
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Contract not found."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={contract.contractNumber}
        description={contract.vendor?.vendorName ?? "Contract detail"}
        breadcrumbs={[
          { label: "Contracts", href: "/contracts" },
          { label: contract.contractNumber },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/contracts">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
            </Button>
            {canManage ? (
              <Button variant="outline" size="md" onClick={() => { editForm.reset(); setEditOpen(true); }}>
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
            ) : null}
          </div>
        }
      />

      <RecordOverviewCard>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold truncate">{contract.contractNumber}</h2>
            <p className="text-sm text-muted-foreground truncate">
              {contract.vendor?.vendorName ?? contract.vendorId}
            </p>
          </div>
          <p className="text-sm font-medium tabular">
            {formatContractValue(contract.contractValue, contract.currency)}
          </p>
        </div>
      </RecordOverviewCard>

      <DetailRecordLayout
        aside={
          <SectionCard title="Term">
            <dl className="flex flex-col gap-3">
              <DetailField label="Contract Date" value={formatDateOnly(contract.startDate)} />
              <DetailField label="Contract Duration" value={`${contract.durationDays} days`} />
              <DetailField label="Remaining Time" value={contract.expired ? "Expired (0 days)" : `${contract.remainingDays} days`} />
              <DetailField label="Contract Expiry Date" value={formatDateOnly(contract.expiryDate)} />
              <DetailField label="Renewal status" value={contract.renewalStatus ?? "—"} />
            </dl>
          </SectionCard>
        }
      >
        <SectionCard title="Contract details">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailField label="Vendor" value={contract.vendor?.vendorName ?? contract.vendorId} />
            <DetailField label="Plant" value={contract.plant ?? "—"} />
            <DetailField label="Budget Head" value={contract.budgetHead ?? "—"} />
            <DetailField label="Contract Account Assignment Category" value={contract.accountAssignmentCategory ?? "—"} />
            <DetailField label="Department Name" value={contract.department?.departmentName ?? "—"} />
            <DetailField label="End User Name" value={contract.endUser?.fullName ?? "—"} />
            <DetailField
              label="Document path"
              value={contract.documentPath?.trim() ? contract.documentPath : "—"}
            />
          </dl>
        </SectionCard>

        {canSeeFinancials && financials ? (
          <SectionCard
            title="Contract financials"
            description="Posted invoices consume the contract. Payments change Paid / Outstanding only."
          >
            <dl className="grid gap-4 sm:grid-cols-3" data-testid="contract-financials">
              <DetailField
                label="Contract value"
                value={
                  financials.contractTotal !== null && financials.contractCurrency
                    ? formatContractValue(financials.contractTotal, financials.contractCurrency)
                    : "—"
                }
              />
              <DetailField
                label="Posted invoices"
                value={
                  financials.postedInvoiced !== null && financials.contractCurrency
                    ? formatContractValue(financials.postedInvoiced, financials.contractCurrency)
                    : "—"
                }
              />
              <DetailField
                label="Remaining Value"
                value={
                  financials.mixedCurrency ? "Unavailable — mixed currencies" : financials.remainingValue !== null && financials.contractCurrency ? (
                    <span className={financials.overInvoiced ? "font-semibold text-destructive" : undefined}>
                      {formatContractValue(financials.remainingValue, financials.contractCurrency)}
                      {financials.overInvoiced ? " — over-invoiced" : ""}
                    </span>
                  ) : (
                    "—"
                  )
                }
              />
              <DetailField
                label="Total Paid Value"
                value={
                  financials.mixedCurrency || !financials.contractCurrency
                    ? financials.byCurrency.filter((bucket) => bucket.postedInvoiceCount > 0)
                      .map((bucket) => formatContractValue(bucket.paid, bucket.currency)).join(" / ") || "—"
                    : formatContractValue(financials.paid, financials.contractCurrency)
                }
              />
              <DetailField
                label="Outstanding (posted − paid)"
                value={
                  financials.outstanding !== null && financials.contractCurrency
                    ? formatContractValue(financials.outstanding, financials.contractCurrency)
                    : "—"
                }
              />
              <DetailField
                label="Draft invoices (not counted)"
                value={
                  financials.draftInvoiced !== null && financials.contractCurrency
                    ? formatContractValue(financials.draftInvoiced, financials.contractCurrency)
                    : "—"
                }
              />
            </dl>
            {financials.byCurrency.length > 0 && financials.otherCurrencies.length > 0 ? (
              <ul className="mt-3 text-xs text-muted-foreground">
                {financials.byCurrency
                  .filter((b) => financials.otherCurrencies.includes(b.currency))
                  .map((b) => (
                    <li key={b.currency}>
                      {b.currency}: posted {formatContractValue(b.postedInvoiced, b.currency)}, paid{" "}
                      {formatContractValue(b.paid, b.currency)}
                    </li>
                  ))}
              </ul>
            ) : null}
            {financials.notes.map((n) => (
              <p key={n} className="mt-2 text-xs text-muted-foreground">
                {n}
              </p>
            ))}
          </SectionCard>
        ) : null}

        <SectionCard title="Related purchase orders">
          <DataTable
            data={relatedPos ?? []}
            columns={poColumns}
            getRowId={(po) => po.purchaseOrderId}
            loading={posLoading}
            onRowClick={(po) => router.push(`/purchase-orders/${po.purchaseOrderId}`)}
            empty={
              <p className="py-6 text-center text-sm text-muted-foreground">
                No purchase orders linked to this contract.
              </p>
            }
          />
        </SectionCard>
      </DetailRecordLayout>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit contract</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((values) => {
              if (updateMutation.isPending) return;
              const changingCurrency = !!values.currency && values.currency.toUpperCase() !== (contract.currency ?? "");
              if (changingCurrency && !values.contractValue) {
                editForm.setError("contractValue", { message: "Enter the contract value in the new currency" });
                return;
              }
              const changes = Object.fromEntries(
                Object.keys(contractDirtyFields).map((key) => [key, values[key as keyof UpdateContractInput]]),
              ) as UpdateContractInput;
              if (changingCurrency) changes.contractValue = values.contractValue;
              if (Object.keys(changes).length) updateMutation.mutate(changes);
              else setEditOpen(false);
            })}
            className="flex flex-col gap-4"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-vendor">Vendor</Label>
              <Controller
                control={editForm.control}
                name="vendorId"
                render={({ field }) => (
                  <FilterSelect
                    aria-label="Vendor"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    placeholder="Select vendor"
                    options={vendorOptions}
                  />
                )}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-start">Contract Date</Label>
                <Input id="edit-start" type="date" {...editForm.register("startDate")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-expiry">Contract Expiry Date</Label>
                <Input id="edit-expiry" type="date" {...editForm.register("expiryDate")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-value">Contract value</Label>
                <Input id="edit-value" inputMode="decimal" {...editForm.register("contractValue")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-currency">Currency</Label>
                <Input id="edit-currency" maxLength={3} className="uppercase" {...editForm.register("currency", {
                  onChange: (event) => {
                    const currency = String(event.target.value).trim().toUpperCase();
                    editForm.setValue("contractValue", currency === (contract.currency ?? "") ? contract.contractValue ?? "" : "",
                      { shouldDirty: true });
                  },
                })} />
                <p className="text-xs text-muted-foreground">Changing currency requires entering the contract value in the new currency.</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-renewal">Renewal status</Label>
                <Input id="edit-renewal" {...editForm.register("renewalStatus")} />
              </div>
              <ContractAssignmentFields prefix="edit-" register={editForm.register} errors={editForm.formState.errors} />
              <Controller control={editForm.control} name="departmentId"
                render={({ field }) => <ContractDepartment {...field} saved={contract.department} />} />
              <Controller control={editForm.control} name="endUserId"
                render={({ field }) => <ContractEndUser {...field} saved={contract.endUser} />} />
            </div>
            {Object.entries(editForm.formState.errors).map(([field, error]) => (
              <p key={field} role="alert" className="text-sm text-destructive">{field}: {error?.message}</p>
            ))}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
