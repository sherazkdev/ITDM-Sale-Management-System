"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { FormField } from "@/components/forms/FormField";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DetailField } from "@/components/crud/DetailRecordLayout";
import { Button } from "@/components/ui/button";
import { createInvoice, updateInvoice, type Invoice, type InvoiceBalance } from "@/lib/api/invoices";
import { fetchPurchaseOrder, fetchPurchaseOrders } from "@/lib/api/purchase-orders";
import { createInvoiceSchema, type CreateInvoiceInput } from "@/lib/validators/invoice";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { invoiceMoney } from "@/lib/domain/invoice-ui";

const textFields = [
  { name: "accountAssignmentCategory", label: "Account Assignment Category" },
  { name: "glAccountOrCostCenter", label: "GL/Cost Center" },
  { name: "orderNetwork", label: "Order/Network" },
] as const;

export function InvoiceRecordForm({ record, balance, initialSearch = "" }: {
  record?: Invoice;
  balance?: InvoiceBalance;
  initialSearch?: string;
}) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const cache = useQueryClient();
  const [kind, setKind] = useState(record?.serviceOrderNumber ? "SO" : "PO");
  const [orderId, setOrderId] = useState(record?.purchaseOrderId ?? "");
  const [search, setSearch] = useState(initialSearch);
  const [amount, setAmount] = useState(record?.invoiceAmount ?? "");
  const [soCurrency, setSoCurrency] = useState(record?.currency ?? "");
  const [error, setError] = useState("");
  const term = useDebouncedValue(search.trim());
  const orders = useQuery({
    queryKey: ["purchase-orders", "invoice-select", term],
    queryFn: () => fetchPurchaseOrders({ page: 1, pageSize: 50, search: term || undefined }),
    enabled: kind === "PO",
  });
  const order = useQuery({
    queryKey: ["purchase-order", orderId],
    queryFn: () => fetchPurchaseOrder(orderId),
    enabled: kind === "PO" && !!orderId,
  });
  const selected = kind === "PO" ? order.data : undefined;
  const options = (orders.data?.data ?? []).map((row) => ({
    value: row.purchaseOrderId, label: `${row.poNumber} · ${row.vendor?.vendorName ?? row.currency}`,
  }));
  if (selected && !options.some((option) => option.value === selected.purchaseOrderId)) {
    options.unshift({ value: selected.purchaseOrderId, label: selected.poNumber });
  }
  const unchangedOrder = kind === "PO" && orderId === record?.purchaseOrderId;
  const accounting = {
    plant: selected?.plant ?? (unchangedOrder ? record?.purchaseOrder?.plant : null),
    accountAssignmentCategory: unchangedOrder ? record?.purchaseOrder?.contract?.accountAssignmentCategory : selected?.contract?.accountAssignmentCategory,
    glAccountOrCostCenter: selected?.glAccountOrCostCenter ?? (unchangedOrder ? record?.purchaseOrder?.glAccountOrCostCenter : null),
    orderNetwork: selected?.orderNetwork ?? (unchangedOrder ? record?.purchaseOrder?.orderNetwork : null),
  };
  const currency = kind === "SO" ? soCurrency : selected?.currency ?? (unchangedOrder ? record?.currency : "");
  const mutation = useMutation({
    mutationFn: (input: CreateInvoiceInput) => {
      if (!record) return createInvoice(input);
      const { invoiceNumber: _number, invoiceDate: _date, invoiceAmount: _amount, ...details } = input;
      const { purchaseOrderId, serviceOrderNumber, currency, ...metadata } = details;
      const sameReference = (purchaseOrderId || null) === record.purchaseOrderId &&
        (serviceOrderNumber || null) === record.serviceOrderNumber &&
        (!currency || currency === record.currency);
      return updateInvoice(record.invoiceId, sameReference ? metadata : { ...details });
    },
    onSuccess: async (invoice) => {
      await cache.invalidateQueries({ queryKey: ["invoices"] });
      router.push(`/invoices/${invoice.invoiceId}`);
    },
    onError: (problem) => setError(problem.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const values = new FormData(event.currentTarget);
    const value = (field: string) => String(values.get(field) ?? "").trim();
    const parsed = createInvoiceSchema.safeParse({
      invoiceNumber: record?.invoiceNumber ?? value("invoiceNumber"),
      invoiceDate: record?.invoiceDate.slice(0, 10) ?? value("invoiceDate"),
      invoiceAmount: amount,
      purchaseOrderId: kind === "PO" ? orderId : "",
      serviceOrderNumber: kind === "SO" ? value("serviceOrderNumber") : null,
      ...(kind === "SO" ? { currency: soCurrency } : {}),
      plant: value("plant") || null,
      accountAssignmentCategory: value("accountAssignmentCategory") || null,
      glAccountOrCostCenter: value("glAccountOrCostCenter") || null,
      orderNetwork: value("orderNetwork") || null,
      remarks: value("remarks") || null,
      onHold: value("status") === "Hold",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the invoice details.");
      return;
    }
    mutation.mutate(parsed.data);
  }

  return (
    <div className="page-stack">
      <PageHeader title={record ? "Edit invoice" : "New invoice"} breadcrumbs={[
        { label: "Invoices", href: "/invoices" },
        { label: record?.invoiceNumber ?? "New" },
      ]} />
      <SectionCard title="Invoice record">
        <form className="space-y-5" onSubmit={submit}>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <FormField label="Invoice Number" htmlFor="invoiceNumber" required={!record}>
              <Input id="invoiceNumber" name="invoiceNumber" maxLength={64} readOnly={!!record} required={!record} defaultValue={record?.invoiceNumber} />
            </FormField>
            <FormField label="Invoice Date" htmlFor="invoiceDate" required={!record}>
              <Input id="invoiceDate" name="invoiceDate" type="date" readOnly={!!record} required={!record} defaultValue={record?.invoiceDate.slice(0, 10)} />
            </FormField>
            <FormField label="Order reference type" htmlFor="referenceType">
              <NativeSelect id="referenceType" value={kind} onChange={(event) => setKind(event.target.value)}>
                <option value="PO">Linked PO / LVO</option>
                <option value="SO">External SO</option>
              </NativeSelect>
            </FormField>
            <FormField label="PO/LVO/SO Number" htmlFor={kind === "SO" ? "serviceOrderNumber" : undefined} required>
              {kind === "PO" ? (
                <SearchableSelect aria-label="PO/LVO/SO Number" value={orderId} onChange={setOrderId}
                  onSearchChange={setSearch} searchable options={options} searchPlaceholder="Search order number"
                  placeholder={unchangedOrder ? record?.purchaseOrder?.poNumber : "Select a PO or LVO"} />
              ) : <Input id="serviceOrderNumber" name="serviceOrderNumber" required maxLength={64} defaultValue={record?.serviceOrderNumber ?? ""} />}
            </FormField>
            <FormField label="Invoice Amount" htmlFor="invoiceAmount" required={!record}>
              <Input id="invoiceAmount" name="invoiceAmount" inputMode="decimal" readOnly={!!record} required={!record}
                value={amount} onChange={(event) => setAmount(event.target.value)} />
            </FormField>
            {kind === "SO" ? (
              <FormField label="Invoice currency" htmlFor="soCurrency" required>
                <Input id="soCurrency" value={soCurrency} maxLength={3} pattern="[A-Za-z]{3}" required
                  readOnly={!!record} onChange={(event) => setSoCurrency(event.target.value.toUpperCase())} />
              </FormField>
            ) : <FormField label="Contract (from PO)"><p className="text-sm">{selected?.contract?.contractNumber ?? (unchangedOrder ? record?.purchaseOrder?.contract?.contractNumber : null) ?? "—"}</p></FormField>}
            <FormField label="Plant" htmlFor="plant">
              <NativeSelect id="plant" name="plant" defaultValue={record?.plant ?? ""}>
                <option value="">{accounting.plant ? `From order (${accounting.plant})` : "Select plant"}</option>
                <option value="P001">P001</option>
                <option value="P002">P002</option>
              </NativeSelect>
            </FormField>
            {textFields.map(({ name, label }) => (
              <FormField key={name} label={label} htmlFor={name}>
                <Input id={name} name={name} maxLength={128} defaultValue={record?.[name] ?? ""}
                  placeholder={accounting[name] ?? undefined} />
              </FormField>
            ))}
            <FormField label="Invoice Status" htmlFor="status" hint="Paid is set from recorded payments.">
              <NativeSelect id="status" name="status" defaultValue={record?.onHold ? "Hold" : "Under Process"}>
                <option>Under Process</option>
                <option>Hold</option>
              </NativeSelect>
            </FormField>
            <FormField label="Remarks" htmlFor="remarks">
              <textarea id="remarks" name="remarks" maxLength={4000} rows={3} defaultValue={record?.remarks ?? ""}
                className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </FormField>
          </div>
          {record && hasPermission(PermissionKeys.financialCorrections) && (
            <Link className="text-sm text-primary underline" href={`/invoices/${record.invoiceId}#draft-correction`}>
              Correct invoice number, date, or amount
            </Link>
          )}
          <dl className="grid gap-4 border-t pt-4 text-sm sm:grid-cols-3">
            <DetailField label="Total Value" value={invoiceMoney(amount, currency)} />
            <DetailField label="Total Paid Value" value={invoiceMoney(balance ? balance.paidTotal : "0", currency)} />
            <DetailField label="Remaining Value" value={invoiceMoney(balance ? balance.outstanding : amount, currency)} />
          </dl>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild variant="outline"><Link href={record ? `/invoices/${record.invoiceId}` : "/invoices"}>Cancel</Link></Button>
            <Button type="submit" disabled={mutation.isPending}>{record ? "Save invoice" : "Create invoice"}</Button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
