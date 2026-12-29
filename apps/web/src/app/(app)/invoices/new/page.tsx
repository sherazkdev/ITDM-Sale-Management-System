"use client";

import { useSearchParams } from "next/navigation";
import { InvoiceRecordForm } from "@/components/invoices/InvoiceRecordForm";

export default function NewInvoicePage() {
  const search = useSearchParams();
  return <InvoiceRecordForm initialSearch={search.get("po")?.trim()} />;
}
