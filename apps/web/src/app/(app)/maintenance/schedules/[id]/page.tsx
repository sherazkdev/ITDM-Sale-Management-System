"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Pause, Play, Square } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { StatusPill } from "@/components/common/StatusPill";
import { DataTable, type Column } from "@/components/common/DataTable";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { DetailField, DetailRecordLayout, RecordOverviewCard } from "@/components/crud/DetailRecordLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import {
  DUE_STATE_LABELS,
  completeMaintenancePeriod,
  dueStatePill,
  fetchMaintenanceSchedule,
  updateMaintenanceSchedule,
  type MaintenanceSchedule,
} from "@/lib/api/maintenance-schedules";
import { ApiClientError } from "@/lib/api/client";
import { formatCurrency, formatDateOnly } from "@/lib/utils";

type RecordRow = NonNullable<MaintenanceSchedule["records"]>[number];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function MaintenanceScheduleDetailPage() {
  const params = useParams();
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.maintenanceManage);

  const [completeOpen, setCompleteOpen] = useState(false);
  const [completionDate, setCompletionDate] = useState("");
  const [cost, setCost] = useState("");
  const [remarks, setRemarks] = useState("");
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);

  const { data: s, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["maintenance-schedule", id],
    queryFn: () => fetchMaintenanceSchedule(id),
    enabled: !!id,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["maintenance-schedule", id] });
    void queryClient.invalidateQueries({ queryKey: ["maintenance-schedules"] });
  };

  const completeMutation = useMutation({
    mutationFn: () =>
      completeMaintenancePeriod(id, {
        dueDate: s!.nextDueDate.slice(0, 10),
        completionDate,
        cost: cost.trim() === "" ? undefined : Number(cost),
        remarks,
      }),
    onSuccess: (r) => {
      toast.success(r.replayed ? "This period was already completed" : "Period completed — next due date set");
      invalidate();
      setCompleteOpen(false);
    },
    onError: (err) => setCompleteError(err instanceof ApiClientError ? err.message : "Failed to complete period"),
  });

  const statusMutation = useMutation({
    mutationFn: (status: "ACTIVE" | "PAUSED" | "ENDED") => updateMaintenanceSchedule(id, { status }),
    onSuccess: (updated) => {
      toast.success(`Schedule ${updated.status.toLowerCase()}`);
      invalidate();
      setEndOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Update failed"),
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Maintenance schedule" description="Loading…" />
        <Card className="h-48 animate-pulse bg-muted/30" />
      </div>
    );
  }
  if (isError || !s) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Maintenance schedule" />
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Schedule not found."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  const recordColumns: Column<RecordRow>[] = [
    { key: "period", header: "Period due", cell: (r) => formatDateOnly(r.scheduleDueDate) },
    { key: "done", header: "Completed", cell: (r) => formatDateOnly(r.completionDate, "—") },
    { key: "cost", header: "Cost", cell: (r) => (r.cost != null ? formatCurrency(Number(r.cost), "USD") : "—") },
    { key: "remarks", header: "Remarks", cell: (r) => r.remarks ?? "—" },
    {
      key: "open",
      header: "",
      cell: (r) => (
        <Link href={`/maintenance/${r.maintenanceId}`} className="text-xs text-primary hover:underline">
          Record
        </Link>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={s.title}
        description={[s.purchaseOrder?.poNumber, s.contract?.contractNumber, s.vendor?.vendorName].filter(Boolean).join(" · ")}
        breadcrumbs={[
          { label: "Maintenance", href: "/maintenance" },
          { label: "Schedules", href: "/maintenance/schedules" },
          { label: s.title },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/maintenance/schedules">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
            </Button>
            {canManage && s.status === "ACTIVE" ? (
              <Button
                size="md"
                data-testid="schedule-complete"
                onClick={() => {
                  setCompletionDate(todayIso());
                  setCost("");
                  setRemarks("");
                  setCompleteError(null);
                  setCompleteOpen(true);
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                Complete current period
              </Button>
            ) : null}
            {canManage && s.status === "ACTIVE" ? (
              <Button variant="outline" size="md" onClick={() => statusMutation.mutate("PAUSED")}>
                <Pause className="h-4 w-4" />
                Pause
              </Button>
            ) : null}
            {canManage && s.status === "PAUSED" ? (
              <Button variant="outline" size="md" onClick={() => statusMutation.mutate("ACTIVE")}>
                <Play className="h-4 w-4" />
                Resume
              </Button>
            ) : null}
            {canManage && s.status !== "ENDED" ? (
              <Button variant="destructive" size="md" onClick={() => setEndOpen(true)}>
                <Square className="h-4 w-4" />
                End schedule
              </Button>
            ) : null}
          </div>
        }
      />

      <RecordOverviewCard>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Next due</p>
            <p className="text-lg font-semibold tabular" data-testid="schedule-next-due">
              {s.status === "ENDED" ? "—" : formatDateOnly(s.nextDueDate)}
            </p>
          </div>
          <StatusPill status={dueStatePill(s.dueState)} label={DUE_STATE_LABELS[s.dueState]} dot />
        </div>
      </RecordOverviewCard>

      <DetailRecordLayout
        aside={
          <SectionCard title="Schedule">
            <dl className="flex flex-col gap-3">
              <DetailField label="Status" value={s.status} />
              <DetailField label="Repeats every" value={`${s.intervalMonths} calendar month(s)`} />
              <DetailField label="First due date" value={formatDateOnly(s.anchorDate)} />
              <DetailField label="End date" value={formatDateOnly(s.endDate, "Open-ended")} />
              <DetailField label="Reminder lead" value={`${s.reminderLeadDays} days`} />
              <DetailField label="Periods completed" value={s.completedPeriods} />
              <DetailField
                label="Purchase order"
                value={
                  s.purchaseOrder ? (
                    <Link href={`/purchase-orders/${s.purchaseOrder.purchaseOrderId}`} className="text-primary hover:underline">
                      {s.purchaseOrder.poNumber}
                    </Link>
                  ) : (
                    "—"
                  )
                }
              />
              <DetailField
                label="Contract"
                value={
                  s.contract ? (
                    <Link href={`/contracts/${s.contract.contractId}`} className="text-primary hover:underline">
                      {s.contract.contractNumber}
                    </Link>
                  ) : (
                    "—"
                  )
                }
              />
              {s.notes ? <DetailField label="Notes" value={s.notes} /> : null}
            </dl>
          </SectionCard>
        }
      >
        {s.status !== "ENDED" ? (
          <SectionCard title="Upcoming due dates">
            <ol className="grid gap-1 text-sm tabular sm:grid-cols-2">
              {s.upcomingDueDates.map((d, i) => (
                <li key={d} className={i === 0 ? "font-semibold" : undefined}>
                  {i === 0 ? "Current period: " : `Then: `}
                  {formatDateOnly(d)}
                </li>
              ))}
            </ol>
          </SectionCard>
        ) : null}
        <SectionCard title="Completed periods" flush>
          <DataTable
            data={s.records ?? []}
            columns={recordColumns}
            getRowId={(r) => r.maintenanceId}
            empty={<p className="p-6 text-sm text-muted-foreground">No periods completed yet.</p>}
          />
        </SectionCard>
      </DetailRecordLayout>

      <Dialog open={completeOpen} onOpenChange={setCompleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete period due {formatDateOnly(s.nextDueDate)}</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!completionDate) return setCompleteError("Completion date is required.");
              if (cost.trim() !== "" && !(Number(cost) >= 0)) return setCompleteError("Cost must be 0 or more.");
              setCompleteError(null);
              completeMutation.mutate();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="complete-date">Completion date</Label>
              <Input id="complete-date" type="date" value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="complete-cost">Cost (optional)</Label>
              <Input id="complete-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="complete-remarks">Remarks (optional)</Label>
              <Input id="complete-remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            {completeError ? (
              <p className="text-xs text-destructive" role="alert">
                {completeError}
              </p>
            ) : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setCompleteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={completeMutation.isPending}>
                Complete period
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={endOpen}
        onOpenChange={setEndOpen}
        title="End this schedule?"
        description="No further periods or reminders will be created. Completed records are kept. An ended schedule cannot be reactivated."
        confirmLabel="End schedule"
        destructive
        loading={statusMutation.isPending}
        onConfirm={() => statusMutation.mutate("ENDED")}
      />
    </div>
  );
}
