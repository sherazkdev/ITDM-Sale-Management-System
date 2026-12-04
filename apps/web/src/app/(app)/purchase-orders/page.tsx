"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Plus } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState } from "@/components/common/EmptyState";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { purchaseOrderListCell } from "@/lib/list-entity-cells";
import { FilterSelect } from "@/components/common/FilterSelect";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchPurchaseOrders, type PurchaseOrder } from "@/lib/api/purchase-orders";
import { useServerListTable } from "@/lib/hooks/use-server-list-table";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ApiClientError } from "@/lib/api/client";
import { formatCurrency, formatDateOnly } from "@/lib/utils";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";

const PO_STATUS_FILTER = [
  { value: "", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "APPROVED", label: "Recorded (approved externally)" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PO_TYPE_FILTER = [
  { value: "", label: "All types" },
  { value: "LVO", label: "LVO (< USD 2,000)" },
  { value: "PO", label: "PO (≥ USD 2,000)" },
  { value: "REVIEW", label: "Needs lines / FX rate" },
];

const PO_LIST_DEFAULTS = { page: 1, pageSize: 20, sortDir: "desc" as const, status: "", orderType: "" };

export default function PurchaseOrdersPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const list = useServerListTable({ defaults: PO_LIST_DEFAULTS, defaultSortBy: "purchaseOrderId" });
  const statusFilter = list.extras.status ?? "";
  const typeFilter = list.extras.orderType ?? "";

  const sortParams = useMemo(
    () => ({
      sortBy: list.sortBy || "purchaseOrderId",
      sortDir: list.sortDir,
    }),
    [list.sortBy, list.sortDir],
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      "purchase-orders",
      list.page,
      list.pageSize,
      list.debouncedSearch,
      statusFilter,
      typeFilter,
      sortParams.sortBy,
      sortParams.sortDir,
    ],
    queryFn: () =>
      fetchPurchaseOrders({
        page: list.page,
        pageSize: list.pageSize,
        search: list.debouncedSearch || undefined,
        status: statusFilter || undefined,
        orderType: typeFilter || undefined,
        sortBy: sortParams.sortBy,
        sortDir: sortParams.sortDir,
      }),
  });

  const rows = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / list.pageSize));

  const activeFilterChips = useMemo((): ActiveFilterChip[] => {
    const chips: ActiveFilterChip[] = [];
    if (list.search.trim()) {
      chips.push({
        id: "search",
        label: `Search: ${list.search.trim()}`,
        onRemove: () => list.patch({ search: "", page: 1 }),
      });
    }
    if (statusFilter) {
      const statusLabel =
        PO_STATUS_FILTER.find((o) => o.value === statusFilter)?.label ?? statusFilter;
      chips.push({
        id: "status",
        label: `Status: ${statusLabel}`,
        onRemove: () => list.patch({ extras: { status: "" }, page: 1 }),
      });
    }
    if (typeFilter) {
      chips.push({
        id: "orderType",
        label: `Type: ${PO_TYPE_FILTER.find((o) => o.value === typeFilter)?.label ?? typeFilter}`,
        onRemove: () => list.patch({ extras: { orderType: "" }, page: 1 }),
      });
    }
    return chips;
  }, [list, statusFilter, typeFilter]);

  const columns: Column<PurchaseOrder>[] = [
    {
      key: "poNumber",
      header: "PO number",
      sortable: true,
      serverSortKey: "poNumber",
      cell: (po) => purchaseOrderListCell(po),
    },
    {
      key: "orderType",
      header: "Type",
      cell: (po) => (
        <span
          className={
            po.orderType === "LVO"
              ? "rounded bg-muted px-2 py-0.5 text-xs font-semibold"
              : po.orderType === "PO"
                ? "rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                : "text-xs text-muted-foreground"
          }
          title={po.orderType ? undefined : "Add lines (and a manual FX rate for non-USD) to classify"}
        >
          {po.orderType ?? "Review"}
        </span>
      ),
    },
    {
      key: "totalAmount",
      header: "Total",
      sortable: true,
      serverSortKey: "totalAmount",
      cell: (po) => formatCurrency(Number(po.totalAmount), po.currency),
    },
    {
      key: "poDate",
      header: "Date",
      hideOnMobile: true,
      sortable: true,
      serverSortKey: "poDate",
      cell: (po) => formatDateOnly(po.poDate),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Purchase orders"
        description="Externally approved POs and LVOs — lines, invoices and linked stock."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(PermissionKeys.reportsRead) ? (
              <ReportListExportMenu
                listKey="purchase-orders"
                filterParams={{ status: statusFilter || undefined }}
              />
            ) : null}
            {hasPermission(PermissionKeys.purchaseOrdersManage) ? (
              <Button asChild size="md">
                <Link href="/purchase-orders/new">
                  <Plus className="h-4 w-4" />
                  New purchase order
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <ListToolbar
        search={list.search}
        onSearchChange={(v) => {
          list.patch({ search: v, page: 1 });
        }}
        searchPlaceholder="Search PO number or vendor…"
        filters={
          <>
            <FilterSelect
              aria-label="PO status filter"
              value={statusFilter}
              onChange={(v) => list.patch({ extras: { status: v }, page: 1 })}
              options={PO_STATUS_FILTER}
              placeholder="Status"
              className="w-[160px]"
            />
            <FilterSelect
              aria-label="Order type filter"
              value={typeFilter}
              onChange={(v) => list.patch({ extras: { orderType: v }, page: 1 })}
              options={PO_TYPE_FILTER}
              placeholder="Type"
              className="w-[180px]"
            />
          </>
        }
        activeFilterChips={activeFilterChips}
        onResetFilters={() =>
          list.patch({
            search: "",
            extras: { status: "", orderType: "" },
            page: 1,
          })
        }
      />

      {isError ? (
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to load purchase orders."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <DataTable
          tableId="purchase-orders"
          sortMode="server"
          serverSort={sortParams}
          onServerSortChange={list.onServerSortChange}
          data={rows}
          columns={columns}
          getRowId={(po) => po.purchaseOrderId}
          loading={isLoading}
          caption="Purchase order register"
          onRowClick={(po) => router.push(`/purchase-orders/${po.purchaseOrderId}`)}
          empty={
            <EmptyState
              icon={FileText}
              title="No purchase orders found"
              description="Adjust search or record a new purchase order."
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
            onPageSizeChange={(s) => {
              list.patch({ pageSize: s, page: 1 });
            }}
            itemLabel="purchase orders"
          />
        </div>
      </Card>
    </div>
  );
}
