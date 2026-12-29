"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { InvoiceRecordForm } from "@/components/invoices/InvoiceRecordForm";
import { fetchInvoice, fetchInvoiceBalance } from "@/lib/api/invoices";

export default function EditInvoicePage() {
  const { id } = useParams<{ id: string }>();
  const invoice = useQuery({ queryKey: ["invoices", id], queryFn: () => fetchInvoice(id) });
  const balance = useQuery({ queryKey: ["invoices", id, "balance"], queryFn: () => fetchInvoiceBalance(id) });
  if (invoice.isError || balance.isError) return <p role="alert">{invoice.error?.message ?? balance.error?.message}</p>;
  if (invoice.isPending || balance.isPending) return <p role="status">Loading invoice…</p>;
  if (invoice.data.draftRestriction) {
    return <p role="alert">{invoice.data.draftRestriction}. <Link href={`/invoices/${id}`}>View invoice</Link></p>;
  }
  return <InvoiceRecordForm key={id} record={invoice.data} balance={balance.data} />;
}
