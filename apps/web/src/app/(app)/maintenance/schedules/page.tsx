"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Plus } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState } from "@/components/common/EmptyState";
import { FilterSelect } from "@/components/common/FilterSelect";
import { StatusPill } from "@/components/common/StatusPill";
import { QuickTip } from "@/components/common/QuickTip";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DUE_STATE_LABELS,
  dueStatePill,
  fetchMaintenanceSchedules,
  type MaintenanceSchedule,
} from "@/lib/api/maintenance-schedules";
import { useServerListTable } from "@/lib/hooks/use-server-list-table";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ApiClientError } from "@/lib/api/client";
import { formatDateOnly } from "@/lib/utils";

const DUE_FILTER = [
  { value: "", label: "Any due state" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "DUE_SOON", label: "Due soon" },
];

const STATUS_FILTER = [
  { value: "", label: "All statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "PAUSED", label: "Paused" },
  { value: "ENDED", label: "Ended" },
];

export default function MaintenanceSchedulesPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const list = useServerListTable({ defaults: { page: 1, pageSize: 20, dueState: "", status: "" } });
  const dueState = list.extras.dueState ?? "";
  const status = list.extras.status ?? "";

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["maintenance-schedules", list.page, list.pageSize, list.debouncedSearch, dueState, status],
    queryFn: () =>
      fetchMaintenanceSchedules({
        page: list.page,
        pageSize: list.pageSize,
        search: list.debouncedSearch || undefined,
        dueState: dueState || undefined,
        status: status || undefined,
      }),
  });

  const rows = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / list.pageSize));

  const activeFilterChips = useMemo((): ActiveFilterChip[] => {
    const chips: ActiveFilterChip[] = [];
    if (dueState) {
      chips.push({
        id: "dueState",
        label: `Due: ${DUE_FILTER.find((o) => o.value === dueState)?.label ?? dueState}`,
        onRemove: () => list.patch({ extras: { dueState: "", status }, page: 1 }),
      });
    }
    if (status) {
      chips.push({
        id: "status",
        label: `Status: ${STATUS_FILTER.find((o) => o.value === status)?.label ?? status}`,
        onRemove: () => list.patch({ extras: { dueState, status: "" }, page: 1 }),
      });
    }
    return chips;
  }, [list, dueState, status]);

  const columns: Column<MaintenanceSchedule>[] = [
    {
      key: "title",
      header: "Schedule",
      cell: (r) => (
        <div className="min-w-0">
          <Link href={`/maintenance/schedules/${r.scheduleId}`} className="font-medium text-primary hover:underline">
            {r.title}
          </Link>
          <p className="text-xs text-muted-foreground truncate">
            {[r.purchaseOrder?.poNumber, r.contract?.contractNumber, r.vendor?.vendorName].filter(Boolean).join(" · ")}
          </p>
        </div>
      ),
    },
    { key: "every", header: "Every", hideOnMobile: true, cell: (r) => `${r.intervalMonths} mo` },
    { key: "next", header: "Next due", cell: (r) => (r.status === "ENDED" ? "—" : formatDateOnly(r.nextDueDate)) },
    {
      key: "state",
      header: "State",
      cell: (r) => <StatusPill status={dueStatePill(r.dueState)} label={DUE_STATE_LABELS[r.dueState]} dot />,
    },
    { key: "last", header: "Last completed", hideOnMobile: true, cell: (r) => formatDateOnly(r.lastCompletedDate, "—") },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Maintenance schedules"
        description="Recurring maintenance on POs and contracts — quarterly by default, due by calendar month."
        breadcrumbs={[{ label: "Maintenance", href: "/maintenance" }, { label: "Schedules" }]}
        actions={
          hasPermission(PermissionKeys.maintenanceManage) ? (
            <Button asChild size="md">
              <Link href="/maintenance/schedules/new">
                <Plus className="h-4 w-4" />
                New schedule
              </Link>
            </Button>
          ) : null
        }
      />

      <QuickTip title="How due dates work">
        Every period is counted from the first due date in calendar months (1 Jan → 1 Apr → 1 Jul → 1 Oct), never
        &ldquo;+90 days&rdquo;. Month-end dates clamp (31 Jan → 30 Apr → 31 Jul). Super Admins get a reminder inside
        each schedule&apos;s lead window and an overdue notice once per period.
      </QuickTip>

      <ListToolbar
        search={list.search}
        onSearchChange={(v) => list.patch({ search: v, page: 1 })}
        searchPlaceholder="Search title, PO or contract…"
        filters={
          <>
            <FilterSelect
              aria-label="Due state filter"
              value={dueState}
              onChange={(v) => list.patch({ extras: { dueState: v, status }, page: 1 })}
              options={DUE_FILTER}
              placeholder="Due state"
              className="w-[160px]"
            />
            <FilterSelect
              aria-label="Schedule status filter"
              value={status}
              onChange={(v) => list.patch({ extras: { dueState, status: v }, page: 1 })}
              options={STATUS_FILTER}
              placeholder="Status"
              className="w-[150px]"
            />
          </>
        }
        activeFilterChips={activeFilterChips}
        onResetFilters={() => list.patch({ search: "", extras: { dueState: "", status: "" }, page: 1 })}
      />

      {isError ? (
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to load schedules."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <DataTable
          tableId="maintenance-schedules"
          data={rows}
          columns={columns}
          getRowId={(r) => r.scheduleId}
          loading={isLoading}
          caption="Maintenance schedules"
          onRowClick={(r) => router.push(`/maintenance/schedules/${r.scheduleId}`)}
          empty={
            <EmptyState
              icon={CalendarClock}
              title="No maintenance schedules"
              description="Create a quarterly schedule for a PO or contract."
            />
          }
        />
        <div className="border-t border-border p-4">
          <Pagination
            page={list.page}
            totalPages={totalPages}
            total={total}
            pageSize={list.pageSize}
            onPageChange={(p) => list.patch({ page: p })}
            onPageSizeChange={(s) => list.patch({ pageSize: s, page: 1 })}
            itemLabel="schedules"
          />
        </div>
      </Card>
    </div>
  );
}
