"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CalendarClock } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { FormField } from "@/components/forms/FormField";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { CreateFormActions, CreateFormLayout } from "@/components/crud/CreateFormLayout";
import { CreateFormPreviewCard, CreateFormTips } from "@/components/crud/CreateFormAside";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { createMaintenanceSchedule } from "@/lib/api/maintenance-schedules";
import { fetchPurchaseOrders } from "@/lib/api/purchase-orders";
import { fetchContracts } from "@/lib/api/contracts";
import { ApiClientError } from "@/lib/api/client";
import { formatDateOnly } from "@/lib/utils";

/** Same calendar-month rule as the API (anchor + n × interval months, clamped to month end). */
function previewDueDates(anchor: string, intervalMonths: number, count: number): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchor);
  if (!m) return [];
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const out: string[] = [];
  for (let n = 0; n < count; n++) {
    const total = mo + n * intervalMonths;
    const year = y + Math.floor(total / 12);
    const month = ((total % 12) + 12) % 12;
    const dim = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = Math.min(d, dim);
    out.push(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  return out;
}

export default function NewMaintenanceSchedulePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.maintenanceManage);

  const [title, setTitle] = useState("");
  const [purchaseOrderId, setPurchaseOrderId] = useState(searchParams.get("purchaseOrderId") ?? "");
  const [contractId, setContractId] = useState(searchParams.get("contractId") ?? "");
  const [anchorDate, setAnchorDate] = useState("");
  const [intervalMonths, setIntervalMonths] = useState(3);
  const [endDate, setEndDate] = useState("");
  const [leadDays, setLeadDays] = useState(14);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const { data: poPage } = useQuery({
    queryKey: ["purchase-orders", "select", "schedule-new"],
    queryFn: () => fetchPurchaseOrders({ page: 1, pageSize: 100 }),
  });
  const { data: contractPage } = useQuery({
    queryKey: ["contracts", "select", "schedule-new"],
    queryFn: () => fetchContracts({ page: 1, pageSize: 100 }),
  });

  const poOptions = (poPage?.data ?? []).map((po) => ({
    value: po.purchaseOrderId,
    label: `${po.poNumber} · ${po.vendor?.vendorName ?? ""}`,
  }));
  const contractOptions = (contractPage?.data ?? []).map((c) => ({
    value: c.contractId,
    label: `${c.contractNumber} · ${c.vendor?.vendorName ?? ""}`,
  }));

  const dueDates = previewDueDates(anchorDate, intervalMonths, 5);

  const mutation = useMutation({
    mutationFn: () =>
      createMaintenanceSchedule({
        title,
        purchaseOrderId: purchaseOrderId || undefined,
        contractId: contractId || undefined,
        anchorDate,
        intervalMonths,
        endDate: endDate || undefined,
        reminderLeadDays: leadDays,
        notes,
      }),
    onSuccess: (s) => {
      toast.success("Maintenance schedule created");
      router.push(`/maintenance/schedules/${s.scheduleId}`);
    },
    onError: (err) => setFormError(err instanceof ApiClientError ? err.message : "Failed to create schedule"),
  });

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="New maintenance schedule" />
        <Card className="p-6 text-sm text-muted-foreground">
          You need the maintenance.manage permission.{" "}
          <Link href="/maintenance/schedules" className="text-primary hover:underline">
            Back to schedules
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New maintenance schedule"
        description="Recurring maintenance for a PO and/or contract."
        breadcrumbs={[
          { label: "Maintenance", href: "/maintenance" },
          { label: "Schedules", href: "/maintenance/schedules" },
          { label: "New" },
        ]}
        actions={
          <Button variant="outline" size="md" asChild>
            <Link href="/maintenance/schedules">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
        }
      />
      <CreateFormLayout
        aside={
          <>
            <CreateFormPreviewCard title="Due dates">
              {dueDates.length === 0 ? (
                <p className="text-xs text-muted-foreground">Pick the first due date to preview the schedule.</p>
              ) : (
                <ol className="text-sm tabular" data-testid="schedule-preview">
                  {dueDates.map((d, i) => (
                    <li key={d}>
                      {i === 0 ? "First: " : `+${i * intervalMonths} mo: `}
                      {formatDateOnly(d)}
                    </li>
                  ))}
                </ol>
              )}
            </CreateFormPreviewCard>
            <CreateFormTips
              tips={[
                "Link a PO, a contract, or both. When both are given, the contract must be the PO's contract.",
                "The vendor is taken from the PO or contract.",
                "Completing a period moves the schedule to the next calendar due date.",
              ]}
            />
          </>
        }
      >
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return setFormError("Title is required.");
            if (!purchaseOrderId && !contractId) return setFormError("Link a purchase order or a contract.");
            if (!anchorDate) return setFormError("First due date is required.");
            setFormError(null);
            mutation.mutate();
          }}
        >
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarClock className="h-4 w-4 text-primary" />
                Schedule
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField className="md:col-span-2" label="Title" htmlFor="title" required>
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. UPS quarterly service" />
              </FormField>
              <FormField className="md:col-span-2" label="Purchase order" htmlFor="schedulePo">
                <SearchableSelect
                  aria-label="Purchase order"
                  value={purchaseOrderId}
                  onChange={setPurchaseOrderId}
                  placeholder="Search or select PO (optional)"
                  options={[{ value: "", label: "No PO" }, ...poOptions]}
                />
              </FormField>
              <FormField className="md:col-span-2" label="Contract" htmlFor="scheduleContract">
                <SearchableSelect
                  aria-label="Contract"
                  value={contractId}
                  onChange={setContractId}
                  placeholder="Search or select contract (optional)"
                  options={[{ value: "", label: "No contract" }, ...contractOptions]}
                />
              </FormField>
              <FormField label="First due date" htmlFor="anchorDate" required>
                <Input id="anchorDate" type="date" value={anchorDate} onChange={(e) => setAnchorDate(e.target.value)} />
              </FormField>
              <FormField label="Repeat every" htmlFor="intervalMonths">
                <NativeSelect
                  id="intervalMonths"
                  value={String(intervalMonths)}
                  onChange={(e) => setIntervalMonths(Number(e.target.value))}
                >
                  <option value="3">3 months (quarterly)</option>
                  <option value="1">1 month</option>
                  <option value="6">6 months</option>
                  <option value="12">12 months</option>
                </NativeSelect>
              </FormField>
              <FormField label="End date (optional)" htmlFor="endDate" description="No periods are scheduled after this date.">
                <Input id="endDate" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </FormField>
              <FormField label="Reminder lead (days)" htmlFor="leadDays" description="0–90; default 14.">
                <Input
                  id="leadDays"
                  type="number"
                  min={0}
                  max={90}
                  value={leadDays}
                  onChange={(e) => setLeadDays(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
                />
              </FormField>
              <FormField className="md:col-span-2" label="Notes" htmlFor="notes">
                <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </FormField>
              {formError ? (
                <p className="md:col-span-2 text-xs text-destructive" role="alert">
                  {formError}
                </p>
              ) : null}
            </CardContent>
          </Card>
          <CreateFormActions>
            <Button type="button" variant="outline" size="md" asChild>
              <Link href="/maintenance/schedules">Cancel</Link>
            </Button>
            <Button type="submit" size="md" loading={mutation.isPending}>
              Create schedule
            </Button>
          </CreateFormActions>
        </form>
      </CreateFormLayout>
    </div>
  );
}
