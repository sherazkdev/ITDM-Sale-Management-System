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

const fields = [["poDate", "Order date", "date"], ["currency", "Currency", "text"], ["validUntil", "Valid until", "date"], ["subject", "Subject", "text"], ["quotationReference", "Quotation reference", "text"], ["quotationDate", "Quotation date", "date"], ["deliveryContact", "Delivery contact", "text"], ["deliveryLocation", "Delivery location", "text"], ["deliveryPeriod", "Delivery / work completion period", "text"], ["incoterms", "Incoterms", "text"]] as const;
export default function OrderEdit({orderType}: {orderType: "PO" | "LVO"}) {
  const id = String(useParams().id ?? "");
  const base = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  const router = useRouter(); const cache = useQueryClient(); const {hasPermission} = useAuth();
  const [message, setMessage] = useState("");
  const result = useQuery({queryKey: ["purchase-order", id], queryFn: () => fetchPurchaseOrder(id)});
  const po = result.data;
  const contracts = useQuery({queryKey: ["contracts", "edit-order", po?.vendorId], queryFn: () => fetchContracts({vendorId: po!.vendorId, pageSize: 100}), enabled: !!po});
  const save = useMutation({mutationFn: (input: UpdatePurchaseOrderInput) => updatePurchaseOrderDraft(id, input), onSuccess: async () => {await cache.invalidateQueries({queryKey: ["purchase-order", id]}); await cache.invalidateQueries({queryKey: ["purchase-orders"]}); router.push(`${base}/${id}`);}, onError: (error) => setMessage(error instanceof ApiClientError ? error.message : "Unable to save this order. Try again.")});
  if (!hasPermission(PermissionKeys.purchaseOrdersManage)) return <p role="alert">You do not have permission to edit orders.</p>;
  if (result.isLoading) return <p>Loading order…</p>;
  if (result.isError || !po) return <p role="alert">Unable to load the order. <Button onClick={() => result.refetch()}>Retry</Button></p>;
  if ((orderType === "LVO" && po.orderType !== "LVO") || (orderType === "PO" && po.orderType === "LVO")) return <p role="alert">Order type does not match this workflow. <Link href={`${po.orderType === "LVO" ? "/low-value-orders" : "/purchase-orders"}/${id}/edit`}>Open the correct order</Link></p>;
  if (!isPoComposableStatus(po.status)) return <p role="alert">This order cannot be edited in its current status.</p>;
  return <div className="page-stack"><PageHeader title={`Edit ${orderType === "LVO" ? "Low Value Order" : "Purchase Order"} ${po.poNumber}`} description="Order type and number are preserved. Approvals take place externally." />
    <Card className="p-6"><form className="space-y-4" onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget); const input: Record<string, unknown> = {};
      for (const [key] of fields) input[key] = String(data.get(key) ?? "").trim() || null;
      input.contractId = String(data.get("contractId") ?? "") || null; input.termsNotes = String(data.get("termsNotes") ?? "").trim() || null;
      const parsed = updatePurchaseOrderSchema.safeParse(input);
      if (!parsed.success) { setMessage(parsed.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")); return; }
      setMessage(""); save.mutate(parsed.data);
    }}>
      <div className="grid gap-4 sm:grid-cols-2">{fields.map(([key,label,type]) => <label key={key} className="space-y-1 text-sm">{label}<Input name={key} aria-label={label} type={type} required={key === "poDate" || key === "currency"} maxLength={key === "currency" ? 3 : undefined} defaultValue={type === "date" ? po[key]?.slice(0,10) ?? "" : po[key] ?? ""} /></label>)}</div>
      <label className="block text-sm">Contract<select name="contractId" aria-label="Contract" defaultValue={po.contractId ?? ""} className="block w-full rounded border bg-background p-2"><option value="">No contract</option>{contracts.data?.data.map(c => <option key={c.contractId} value={c.contractId}>{c.contractNumber}</option>)}</select></label>
      <label className="block text-sm">Terms / notes<textarea name="termsNotes" aria-label="Terms / notes" defaultValue={po.termsNotes ?? ""} className="block min-h-28 w-full rounded border bg-background p-2" maxLength={8000}/></label>
      {message ? <p role="alert" className="text-destructive">{message}</p> : null}
      <div className="flex gap-3"><Button type="submit" loading={save.isPending}>Save changes</Button><Button asChild variant="outline"><Link href={`${base}/${id}`}>Cancel</Link></Button></div>
    </form></Card>
  </div>;
}
