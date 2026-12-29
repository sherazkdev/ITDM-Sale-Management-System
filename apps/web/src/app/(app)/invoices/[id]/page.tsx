"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import {
  DetailField,
  DetailRecordLayout,
  RecordOverviewCard,
} from "@/components/crud/DetailRecordLayout";
import { DataTable, type Column } from "@/components/common/DataTable";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { FormField } from "@/components/forms/FormField";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes-warning";
import { StatusPill } from "@/components/common/StatusPill";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { fetchBudgetAllocations } from "@/lib/api/budgets";
import {
  correctDraftInvoice,
  deleteInvoice,
  fetchInvoice,
  fetchInvoiceBalance,
  fetchInvoicePayments,
  postInvoice,
  recordInvoicePayment,
  type InvoicePayment,
} from "@/lib/api/invoices";
import { FINANCIAL_REPORTING_CURRENCY } from "@/lib/domain/budget-ui";
import {
  correctDraftInvoiceSchema,
  postInvoiceSchema,
  recordPaymentSchema,
  type CorrectDraftInvoiceInput,
  type PostInvoiceInput,
  type RecordPaymentInput,
} from "@/lib/validators/invoice";
import { ApiClientError } from "@/lib/api/client";
import { formatCurrency } from "@/lib/utils";
import { INVOICE_PAYMENT_LABELS, invoicePaymentToPill, invoiceMoney } from "@/lib/domain/invoice-ui";

export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.invoicesManage);
  const canAdminCorrect = hasPermission(PermissionKeys.financialCorrections);
  const idempotencyRef = useRef<string | null>(null);
  const [postBudgetId, setPostBudgetId] = useState("");
  const [commitmentRate, setCommitmentRate] = useState("");
  const [paymentConfirmOpen, setPaymentConfirmOpen] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<RecordPaymentInput | null>(null);
  const [correctionConfirmOpen, setCorrectionConfirmOpen] = useState(false);
  const [pendingCorrection, setPendingCorrection] = useState<CorrectDraftInvoiceInput | null>(null);

  const invoiceQuery = useQuery({
    queryKey: ["invoices", id],
    queryFn: () => fetchInvoice(id),
  });

  const balanceQuery = useQuery({
    queryKey: ["invoices", id, "balance"],
    queryFn: () => fetchInvoiceBalance(id),
  });

  const paymentsQuery = useQuery({
    queryKey: ["invoices", id, "payments"],
    queryFn: () => fetchInvoicePayments(id),
  });

  const allocationsQuery = useQuery({
    queryKey: ["budget-allocations"],
    queryFn: () => fetchBudgetAllocations(),
    enabled: canManage && !invoiceQuery.data?.postedAt,
  });

  const invoice = invoiceQuery.data;
  const balance = balanceQuery.data;
  const payments = paymentsQuery.data ?? [];
  const currency = invoice?.currency ?? invoice?.purchaseOrder?.currency ?? "USD";
  const isPosted = Boolean(invoice?.postedAt);
  const invoiceId = invoice?.invoiceId;
  const canEditDraft = invoice && !invoice.draftRestriction;
  const correctionForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (invoiceId && canAdminCorrect && !isPosted && window.location.hash === "#draft-correction") {
      correctionForm.current?.scrollIntoView({ block: "center" });
      correctionForm.current?.querySelector("input")?.focus({ preventScroll: true });
    }
  }, [invoiceId, canAdminCorrect, isPosted]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<RecordPaymentInput>({
    resolver: zodResolver(recordPaymentSchema),
    defaultValues: { amount: undefined, paidAt: "", referenceNumber: "", notes: "", exchangeRateToUsd: undefined },
  });

  const postMutation = useMutation({
    mutationFn: (values: PostInvoiceInput) =>
      postInvoice(id, {
        budgetId: values.budgetId,
        ...(values.commitmentExchangeRateToUsd !== undefined
          ? { commitmentExchangeRateToUsd: values.commitmentExchangeRateToUsd }
          : {}),
      }),
    onSuccess: (posted) => {
      toast.success("Invoice posted to budget");
      for (const w of posted?.warnings ?? []) toast.warning(w, { duration: 10_000 });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Post failed");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteInvoice(id),
    onSuccess: async () => {
      setDeleteOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
      router.push("/invoices");
    },
    onError: (problem) => toast.error(problem.message),
  });

  const correctionMutation = useMutation({
    mutationFn: (values: CorrectDraftInvoiceInput) => correctDraftInvoice(id, values),
    onSuccess: () => {
      setCorrectionConfirmOpen(false);
      setPendingCorrection(null);
      toast.success("Draft invoice corrected");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Correction failed");
    },
  });

  const paymentMutation = useMutation({
    mutationFn: (values: RecordPaymentInput) => {
      if (!idempotencyRef.current) {
        idempotencyRef.current = crypto.randomUUID();
      }
      return recordInvoicePayment(id, values, idempotencyRef.current);
    },
    onSuccess: () => {
      toast.success("Payment recorded");
      idempotencyRef.current = null;
      reset();
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code !== "CONFLICT") {
        idempotencyRef.current = null;
      }
      toast.error(err instanceof ApiClientError ? err.message : "Payment failed");
    },
  });

  const paymentColumns: Column<InvoicePayment>[] = [
    {
      key: "paidAt",
      header: "Paid at",
      cell: (p) => new Date(p.paidAt).toLocaleString(),
    },
    {
      key: "amount",
      header: "Amount",
      cell: (p) => formatCurrency(Number(p.amount), p.currency ?? currency),
    },
    {
      key: "usd",
      header: FINANCIAL_REPORTING_CURRENCY,
      hideOnMobile: true,
      cell: (p) =>
        p.amountUsd ? formatCurrency(Number(p.amountUsd), FINANCIAL_REPORTING_CURRENCY) : "—",
    },
    {
      key: "reference",
      header: "Reference",
      hideOnMobile: true,
      cell: (p) => p.referenceNumber ?? "—",
    },
  ];

  const outstanding = balance?.outstanding == null ? null : Number(balance.outstanding);
  const canPay =
    canManage &&
    isPosted &&
    outstanding !== null &&
    outstanding > 0 &&
    !paymentMutation.isPending;

  useUnsavedChangesWarning(Boolean(isDirty && canManage && isPosted && outstanding !== null && outstanding > 0));

  const needsCommitmentFx = currency !== FINANCIAL_REPORTING_CURRENCY;

  const budgetOptions = (allocationsQuery.data ?? []).map((b) => ({
    value: b.budgetId,
    label: `${b.budgetCategory} · ${formatCurrency(Number(b.allocatedAmount), b.currency)}`,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={invoice?.invoiceNumber ?? "Invoice"}
        description="Invoice details, posting, and payment history."
        breadcrumbs={[{ label: "Invoices", href: "/invoices" }, { label: invoice?.invoiceNumber ?? id }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/invoices"><ArrowLeft className="h-4 w-4" /> Back</Link>
            </Button>
            {canManage && canEditDraft && (
              <>
                <Button asChild><Link href={`/invoices/${id}/edit`}>Edit invoice</Link></Button>
                <Button variant="outline" onClick={() => setDeleteOpen(true)}>Delete invoice</Button>
              </>
            )}
          </div>
        }
      />

      <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete invoice?"
        description="Permanently remove this draft invoice." confirmLabel="Delete invoice" destructive
        loading={deleteMutation.isPending} onConfirm={() => deleteMutation.mutate()} />

      {invoiceQuery.isError ? (
        <Card className="p-4 text-sm text-destructive">
          {invoiceQuery.error instanceof ApiClientError
            ? invoiceQuery.error.message
            : "Failed to load invoice."}
        </Card>
      ) : null}

      {invoice ? (
        <>
          <RecordOverviewCard>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold truncate">{invoice.invoiceNumber}</h2>
                <p className="text-sm text-muted-foreground">
                  {invoice.purchaseOrder?.vendor?.vendorName ?? "Invoice"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <StatusPill
                  status={invoicePaymentToPill(invoice.paymentStatus)}
                  label={INVOICE_PAYMENT_LABELS[invoice.paymentStatus] ?? invoice.paymentStatus}
                  dot
                />
                {!isPosted ? (
                  <StatusPill status="pending" label="Not posted" dot />
                ) : null}
                <span className="text-sm font-semibold tabular">
                  {invoiceMoney(invoice.invoiceAmount, currency)}
                </span>
              </div>
            </div>
          </RecordOverviewCard>

          <DetailRecordLayout
            aside={
              <SectionCard title="Balance">
                {balanceQuery.isLoading ? (
                  <p className="text-sm text-muted-foreground">Loading balance…</p>
                ) : balance ? (
                  <dl className="flex flex-col gap-3">
                    <DetailField label="Total Value" value={invoiceMoney(balance.totalValue, currency)} />
                    <DetailField
                      label="Total Paid Value"
                      value={invoiceMoney(balance.paidTotal, currency)}
                    />
                    <DetailField
                      label="Remaining Value"
                      value={invoiceMoney(balance.outstanding, currency)}
                    />
                    <DetailField
                      label={`Paid (${balance.reportingCurrency})`}
                      value={invoiceMoney(balance.paidTotalUsd, balance.reportingCurrency)}
                    />
                    <DetailField
                      label="Posted at"
                      value={balance.postedAt ? balance.postedAt.slice(0, 10) : "Not posted"}
                    />
                    {balance.commitmentAmountUsd ? (
                      <DetailField
                        label={`Committed (${balance.reportingCurrency})`}
                        value={invoiceMoney(balance.commitmentAmountUsd, balance.reportingCurrency)}
                      />
                    ) : null}
                    <DetailField label="Invoice date" value={invoice.invoiceDate?.slice(0, 10)} />
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">Balance unavailable.</p>
                )}
                {invoice.purchaseOrderId ? (
                  <p className="mt-4 text-sm">
                    <Link
                      href={`/${invoice.purchaseOrder?.orderType === "LVO" ? "low-value-orders" : "purchase-orders"}/${invoice.purchaseOrderId}`}
                      className="text-primary hover:underline"
                    >
                      View purchase order
                    </Link>
                  </p>
                ) : null}
              </SectionCard>
            }
          >
            {canManage && canEditDraft ? (
              <SectionCard title="Post invoice (commit budget)">
                <p className="mb-4 text-sm text-muted-foreground">
                  Committed expenditure is recorded when the invoice is posted. Payments are recorded separately and
                  only the amount paid counts as actual expenditure ({FINANCIAL_REPORTING_CURRENCY} reporting uses
                  manual rates on payment dates).
                </p>
                <form
                  className="grid w-full gap-4 md:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = postInvoiceSchema.safeParse({
                      budgetId: postBudgetId,
                      commitmentExchangeRateToUsd:
                        commitmentRate.trim() === "" ? undefined : Number(commitmentRate),
                    });
                    if (!parsed.success) {
                      toast.error(parsed.error.errors[0]?.message ?? "Invalid post form");
                      return;
                    }
                    postMutation.mutate(parsed.data);
                  }}
                >
                  <FormField label="Budget allocation" required className="md:col-span-2">
                    <SearchableSelect
                      aria-label="Budget allocation"
                      value={postBudgetId}
                      onChange={setPostBudgetId}
                      placeholder="Search budget allocations…"
                      options={budgetOptions}
                      className="w-full max-w-md"
                    />
                  </FormField>
                  {needsCommitmentFx ? (
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="commitmentRate">
                        Manual {currency} → {FINANCIAL_REPORTING_CURRENCY} rate at post (optional)
                      </Label>
                      <Input
                        id="commitmentRate"
                        type="number"
                        step="0.000001"
                        min="0"
                        value={commitmentRate}
                        onChange={(ev) => setCommitmentRate(ev.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        If omitted, committed {FINANCIAL_REPORTING_CURRENCY} stays provisional until client confirms
                        valuation at post.
                      </p>
                    </div>
                  ) : null}
                  <Button type="submit" size="md" disabled={!postBudgetId || postMutation.isPending}>
                    {postMutation.isPending ? "Posting…" : "Post invoice"}
                  </Button>
                </form>
              </SectionCard>
            ) : null}

            {canAdminCorrect && canEditDraft ? (
              <SectionCard
                title="Admin financial correction"
                description="Correct draft invoice metadata before posting. Posted invoices and payments require client-approved reversal policy."
              >
                <form
                  id="draft-correction"
                  ref={correctionForm}
                  className="grid w-full gap-4 md:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const parsed = correctDraftInvoiceSchema.safeParse({
                      correctionReason: (form.elements.namedItem("correctionReason") as HTMLInputElement).value,
                      invoiceNumber: (form.elements.namedItem("corrInvoiceNumber") as HTMLInputElement).value,
                      invoiceDate: (form.elements.namedItem("corrInvoiceDate") as HTMLInputElement).value,
                      invoiceAmount:
                        (form.elements.namedItem("corrInvoiceAmount") as HTMLInputElement).value === ""
                          ? undefined
                          : (form.elements.namedItem("corrInvoiceAmount") as HTMLInputElement).value,
                    });
                    if (!parsed.success) {
                      toast.error(parsed.error.errors[0]?.message ?? "Invalid correction");
                      return;
                    }
                    setPendingCorrection(parsed.data);
                    setCorrectionConfirmOpen(true);
                  }}
                >
                  <FormField label="Correction reason" required className="md:col-span-2">
                    <Input id="correctionReason" name="correctionReason" placeholder="Why is this correction required?" />
                  </FormField>
                  <FormField label="Invoice number">
                    <Input
                      id="corrInvoiceNumber"
                      name="corrInvoiceNumber"
                      defaultValue={invoice.invoiceNumber}
                    />
                  </FormField>
                  <FormField label="Invoice date">
                    <Input
                      id="corrInvoiceDate"
                      name="corrInvoiceDate"
                      type="date"
                      defaultValue={invoice.invoiceDate?.slice(0, 10)}
                    />
                  </FormField>
                  <FormField label="Invoice amount">
                    <Input
                      id="corrInvoiceAmount"
                      name="corrInvoiceAmount"
                      type="number"
                      step="0.01"
                      defaultValue={invoice.invoiceAmount}
                    />
                  </FormField>
                  <div className="md:col-span-2 flex flex-wrap items-center gap-3">
                    <Button type="submit" variant="secondary" disabled={correctionMutation.isPending}>
                      Review correction
                    </Button>
                    <Button variant="link" className="h-auto p-0" asChild>
                      <Link href="/admin/audit">View audit log</Link>
                    </Button>
                  </div>
                </form>
                <ConfirmDialog
                  open={correctionConfirmOpen}
                  onOpenChange={setCorrectionConfirmOpen}
                  title="Confirm financial correction"
                  description={
                    pendingCorrection
                      ? `Apply draft invoice correction: ${pendingCorrection.correctionReason}`
                      : "Confirm correction"
                  }
                  confirmLabel="Apply correction"
                  loading={correctionMutation.isPending}
                  onConfirm={() => {
                    if (pendingCorrection) correctionMutation.mutate(pendingCorrection);
                  }}
                />
              </SectionCard>
            ) : null}

            <SectionCard title="Invoice details">
              <dl className="grid gap-4 sm:grid-cols-2">
                <DetailField label="PO/LVO/SO Number" value={invoice.accounting?.orderReference ?? "—"} />
                <DetailField label="Invoice Amount" value={invoiceMoney(invoice.invoiceAmount, currency)} />
                <DetailField label="Invoice Status" value={invoice.invoiceStatus} />
                <DetailField label="Plant" value={invoice.accounting?.plant} />
                <DetailField label="Account Assignment Category" value={invoice.accounting?.accountAssignmentCategory} />
                <DetailField label="GL/Cost Center" value={invoice.accounting?.glAccountOrCostCenter} />
                <DetailField label="Order/Network" value={invoice.accounting?.orderNetwork} />
                <DetailField label="Remarks" value={<span className="whitespace-pre-wrap break-words">{invoice.remarks || "—"}</span>} />
                <DetailField
                  label="Vendor"
                  value={invoice.purchaseOrder?.vendor?.vendorName ?? "—"}
                />
                <DetailField
                  label="Contract (from PO)"
                  value={
                    invoice.purchaseOrder?.contract ? (
                      <Link
                        href={`/contracts/${invoice.purchaseOrder.contract.contractId}`}
                        className="text-primary hover:underline"
                      >
                        {invoice.purchaseOrder.contract.contractNumber}
                      </Link>
                    ) : (
                      "—"
                    )
                  }
                />
                <DetailField label="Currency" value={currency} />
              </dl>
            </SectionCard>

            <SectionCard title="Payment history" flush>
              <DataTable
                data={payments}
                columns={paymentColumns}
                getRowId={(p) => p.invoicePaymentId}
                loading={paymentsQuery.isLoading}
                empty={<p className="p-4 text-sm text-muted-foreground">No payments recorded yet.</p>}
              />
            </SectionCard>

            {canManage ? (
              <SectionCard title="Record payment">
                {!isPosted ? (
                  <p className="text-sm text-muted-foreground">Post this invoice to a budget before recording payments.</p>
                ) : outstanding === null ? (
                  <p className="text-sm text-muted-foreground">A verified remaining balance is required to record payment.</p>
                ) : outstanding <= 0 ? (
                  <p className="text-sm text-muted-foreground">This invoice is fully paid.</p>
                ) : (
                  <>
                  <form
                    className="grid w-full gap-4 md:grid-cols-2"
                    onSubmit={handleSubmit((values) => {
                      if (!canPay) return;
                      setPendingPayment(values);
                      setPaymentConfirmOpen(true);
                    })}
                  >
                    <FormField
                      label={`Amount (${currency})`}
                      htmlFor="amount"
                      required
                      error={errors.amount?.message}
                    >
                      <Input id="amount" type="number" step="0.01" min="0" error={!!errors.amount} {...register("amount")} />
                    </FormField>
                    {currency !== FINANCIAL_REPORTING_CURRENCY ? (
                      <FormField
                        label={`Manual ${currency} → ${FINANCIAL_REPORTING_CURRENCY} rate (payment date)`}
                        htmlFor="exchangeRateToUsd"
                        error={errors.exchangeRateToUsd?.message}
                      >
                        <Input
                          id="exchangeRateToUsd"
                          type="number"
                          step="0.000001"
                          min="0"
                          error={!!errors.exchangeRateToUsd}
                          {...register("exchangeRateToUsd", { valueAsNumber: true })}
                        />
                      </FormField>
                    ) : null}
                    <FormField label="Paid at (optional)" htmlFor="paidAt">
                      <Input id="paidAt" type="datetime-local" {...register("paidAt")} />
                    </FormField>
                    <FormField label="Reference" htmlFor="referenceNumber">
                      <Input id="referenceNumber" {...register("referenceNumber")} />
                    </FormField>
                    <FormField label="Notes" htmlFor="notes" className="md:col-span-2">
                      <Input id="notes" {...register("notes")} />
                    </FormField>
                    <Button type="submit" size="md" disabled={!canPay} className="md:col-span-2 w-fit">
                      Review payment
                    </Button>
                    <p className="text-xs text-muted-foreground md:col-span-2">
                      Only amounts paid on the invoice are recognized as actual expenditure. Overpayments are rejected.
                    </p>
                  </form>
                  <ConfirmDialog
                    open={paymentConfirmOpen}
                    onOpenChange={setPaymentConfirmOpen}
                    title="Record payment"
                    description={
                      pendingPayment
                        ? `Record ${invoiceMoney(String(pendingPayment.amount), currency)} against this invoice?`
                        : "Confirm payment details."
                    }
                    confirmLabel="Record payment"
                    loading={paymentMutation.isPending}
                    onConfirm={() => {
                      if (!pendingPayment) return;
                      paymentMutation.mutate(pendingPayment, {
                        onSuccess: () => {
                          setPaymentConfirmOpen(false);
                          setPendingPayment(null);
                        },
                      });
                    }}
                  />
                  </>
                )}
              </SectionCard>
            ) : null}
          </DetailRecordLayout>
        </>
      ) : null}
    </div>
  );
}
