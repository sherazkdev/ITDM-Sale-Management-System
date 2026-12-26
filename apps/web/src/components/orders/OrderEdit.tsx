"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchPurchaseOrder, updatePurchaseOrderDraft } from "@/lib/api/purchase-orders";
import { updatePurchaseOrderSchema, type UpdatePurchaseOrderInput } from "@/lib/validators/purchase-order";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ApiClientError } from "@/lib/api/client";
import { isPoComposableStatus } from "@/lib/domain/purchase-order-ui";
import { fetchContracts } from "@/lib/api/contracts";
import { fetchVendors } from "@/lib/api/vendors";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { OrderFormDetails, orderReferenceFields } from "./OrderFormDetails";

const fields = [
  ["poDate", "Order Date", "date"], ["currency", "Currency", "text"],
  ["validUntil", "Valid until", "date"], ["subject", "Subject", "text"],
  ["quotationReference", "Quotation reference", "text"], ["quotationDate", "Quotation date", "date"],
  ["deliveryContact", "Delivery contact", "text"], ["deliveryLocation", "Delivery location", "text"],
  ["deliveryPeriod", "Delivery / work completion period", "text"], ["incoterms", "Incoterms", "text"],
] as const;

export default function OrderEdit({ orderType }: { orderType: "PO" | "LVO" }) {
  const id = String(useParams().id ?? "");
  const base = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  const router = useRouter();
  const cache = useQueryClient();
  const { hasPermission } = useAuth();
  const [message, setMessage] = useState("");
  const [requisitioner, setRequisitioner] = useState<string>();
  const [vendor, setVendor] = useState<string>();
  const [contract, setContract] = useState<string>();
  const [vendorSearch, setVendorSearch] = useState("");
  const term = useDebouncedValue(vendorSearch.trim());
  const result = useQuery({ queryKey: ["purchase-order", id], queryFn: () => fetchPurchaseOrder(id) });
  const po = result.data;
  const vendorId = vendor ?? po?.vendorId ?? "";
  const contractId = contract ?? po?.contractId ?? "";

  const vendors = useQuery({
    queryKey: ["vendors", "edit-order", term],
    queryFn: () => fetchVendors({ page: 1, pageSize: 100, isActive: true, search: term || undefined }),
    enabled: hasPermission(PermissionKeys.vendorsRead),
  });
  const vendorOptions = (vendors.data?.data ?? []).map((v) => ({ value: v.vendorId, label: v.vendorName }));
  if (po?.vendor && !vendorOptions.some((option) => option.value === po.vendorId)) {
    vendorOptions.unshift({ value: po.vendor.vendorId, label: po.vendor.vendorName });
  }
  const contracts = useQuery({
    queryKey: ["contracts", "edit-order", vendorId],
    queryFn: () => fetchContracts({ vendorId, pageSize: 100 }),
    enabled: !!vendorId && hasPermission(PermissionKeys.contractsRead),
  });
  const save = useMutation({
    mutationFn: (input: UpdatePurchaseOrderInput) => updatePurchaseOrderDraft(id, input),
    onSuccess: (updated) => {
      cache.setQueryData(["purchase-order", id], updated);
      void cache.invalidateQueries({ queryKey: ["purchase-orders"] });
      router.push(`${base}/${id}`);
    },
    onError: (error) => setMessage(error instanceof ApiClientError ? error.message : "Unable to save this order. Try again."),
  });
  if (!hasPermission(PermissionKeys.purchaseOrdersManage)) return <p role="alert">You do not have permission to edit orders.</p>;
  if (result.isLoading) return <p>Loading order…</p>;
  if (result.isError || !po) return <p role="alert">Unable to load the order. <Button onClick={() => result.refetch()}>Retry</Button></p>;
  if ((orderType === "LVO" && po.orderType !== "LVO") || (orderType === "PO" && po.orderType === "LVO")) {
    return <p role="alert">Order type does not match this workflow. <Link href={`${po.orderType === "LVO" ? "/low-value-orders" : "/purchase-orders"}/${id}/edit`}>Open the correct order</Link></p>;
  }
  if (!isPoComposableStatus(po.status)) return <p role="alert">This order cannot be edited in its current status.</p>;

  return (
    <div className="page-stack">
      <PageHeader title={`Edit ${orderType === "LVO" ? "Low Value Order" : "Purchase Order"} ${po.poNumber}`}
        description="Orders are approved externally. Linked orders have protected financial and accounting fields." />
      <Card className="p-6">
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const input: Record<string, unknown> = {};
          for (const [key, , type] of fields) {
            const next = String(data.get(key) ?? "").trim() || null;
            const original = (type === "date" ? po[key]?.slice(0, 10) : po[key]) ?? null;
            if (next !== original) input[key] = next;
          }
          for (const key of ["expenseType", "plant", "termsNotes", ...orderReferenceFields.map(({ name }) => name)] as const) {
            const next = String(data.get(key) ?? "").trim() || null;
            if (next !== (po[key] ?? null)) input[key] = next;
          }
          if (vendorId !== po.vendorId) input.vendorId = vendorId;
          if (contractId !== (po.contractId ?? "")) input.contractId = contractId || null;
          if (requisitioner !== undefined && requisitioner !== (po.requisitionerId ?? "")) input.requisitionerId = requisitioner || null;
          const parsed = updatePurchaseOrderSchema.safeParse(input);
          if (!parsed.success) {
            setMessage(parsed.error.issues.map((issue) => issue.message).join(". "));
            return;
          }
          setMessage("");
          if (Object.keys(parsed.data).length) save.mutate(parsed.data);
          else router.push(`${base}/${id}`);
        }}>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(([key, label, type]) => (
              <label key={key} className="space-y-1 text-sm">
                {label}
                <Input name={key} aria-label={label} type={type} required={key === "poDate" || key === "currency"}
                  maxLength={key === "currency" ? 3 : undefined}
                  defaultValue={type === "date" ? po[key]?.slice(0, 10) ?? "" : po[key] ?? ""} />
              </label>
            ))}
            <OrderFormDetails order={po} requisitionerId={requisitioner ?? po.requisitionerId ?? ""}
              onRequisitionerChange={setRequisitioner} canSearchEmployees={hasPermission(PermissionKeys.employeesRead)} />
            <div className="space-y-1 text-sm">
              <p>Contractor/Supplier</p>
              <SearchableSelect aria-label="Contractor/Supplier" value={vendorId} options={vendorOptions}
                searchable onSearchChange={setVendorSearch} disabled={!hasPermission(PermissionKeys.vendorsRead)}
                onChange={(next) => { setVendor(next); if (vendorId !== next) setContract(""); }} />
            </div>
            <label className="block text-sm">Contract
              <select name="contractId" aria-label="Contract" value={contractId} onChange={(event) => setContract(event.target.value)}
                disabled={!hasPermission(PermissionKeys.contractsRead)} className="block w-full rounded border bg-background p-2">
                <option value="">No contract</option>
                {po.contract && !contracts.data?.data.some((item) => item.contractId === po.contractId) && contractId === po.contractId
                  ? <option value={po.contract.contractId}>{po.contract.contractNumber}</option> : null}
                {contracts.data?.data.map((item) => <option key={item.contractId} value={item.contractId}>{item.contractNumber}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">Terms / notes
            <textarea name="termsNotes" aria-label="Terms / notes" defaultValue={po.termsNotes ?? ""}
              className="block min-h-28 w-full rounded border bg-background p-2" maxLength={8000} />
          </label>
          {message ? <p role="alert" className="text-destructive">{message}</p> : null}
          <div className="flex gap-3">
            <Button type="submit" loading={save.isPending}>Save changes</Button>
            <Button asChild variant="outline"><Link href={`${base}/${id}`}>Cancel</Link></Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
