"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";

import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { isPoComposableStatus } from "@/lib/domain/purchase-order-ui";
import { DataTable, type Column } from "@/components/common/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState } from "@/components/common/EmptyState";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { purchaseOrderListCell } from "@/lib/list-entity-cells";
import { FilterSelect } from "@/components/common/FilterSelect";
import { Card } from "@/components/ui/card";
import { fetchPurchaseOrders, type PurchaseOrder } from "@/lib/api/purchase-orders";
import { useServerListTable } from "@/lib/hooks/use-server-list-table";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ListLoadBoundary } from "@/components/common/ListLoadBoundary";
import { formatDateOnly } from "@/lib/utils";
import { formatOrderCents, orderAmountCents } from "@/lib/domain/po-classification";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";

const PO_STATUS_FILTER = [
  { value: "", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "APPROVED", label: "Recorded (approved externally)" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PO_LIST_DEFAULTS = { page: 1, pageSize: 20, sortDir: "desc" as const, status: "", orderType: "" };

export default function OrderList({ orderType = "PO" }: { orderType?: "PO" | "LVO" }) {
  const basePath = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  const orderLabel = orderType === "LVO" ? "Low Value Orders" : "Purchase Orders";
  const router = useRouter();
  const { hasPermission } = useAuth();
  const list = useServerListTable({ defaults: PO_LIST_DEFAULTS, defaultSortBy: "purchaseOrderId" });
  const statusFilter = list.extras.status ?? "";
  const typeFilter = orderType === "PO" && list.extras.orderType === "REVIEW" ? "REVIEW" : orderType;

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
  const canManage = hasPermission(PermissionKeys.purchaseOrdersManage);
  const selection = useManagementSelection(rows.map((row) => row.purchaseOrderId));
  const selected = rows.find((row) => selection.ids.has(row.purchaseOrderId));
  const canEdit = selected && isPoComposableStatus(selected.status) &&
    (orderType === "LVO" ? selected.orderType === "LVO" : selected.orderType !== "LVO");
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
    return chips;
  }, [list, statusFilter]);

  const columns: Column<PurchaseOrder>[] = [
    {
      key: "poNumber",
      header: orderType === "LVO" ? "LVO number" : "PO number",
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
          title={po.orderType ? undefined : "Historical order type requires a verified mapping"}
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
      cell: (po) => formatOrderCents(orderAmountCents(po.totalAmount), po.currency),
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
        title={orderLabel}
        description="Externally approved POs and LVOs — lines, invoices and linked stock."
        actionsAlignment="end"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(PermissionKeys.reportsRead) ? (
              <ReportListExportMenu
                listKey="purchase-orders"
                filterParams={{ search: list.search || undefined, status: statusFilter || undefined, orderType: typeFilter }}
              />
            ) : null}
            {canManage ? (
              <ManagementActions entity={orderType === "LVO" ? "low value order" : "purchase order"} create={`${basePath}/new`}
                selectedCount={selection.ids.size} edit={canEdit ? `${basePath}/${selected.purchaseOrderId}/edit` : undefined}
                editUnavailable={selected ? "This order cannot be edited in its current state." : undefined} />
            ) : null}
          </div>
        }
      />

      <ListToolbar
        search={list.search}
        onSearchChange={(v) => {
          list.patch({ search: v, page: 1 });
        }}
        searchPlaceholder={orderType === "LVO" ? "Search LVO number or vendor…" : "Search PO number or vendor…"}
        filters={
          <>
            {orderType === "PO" ? <FilterSelect aria-label="Historical order filter" value={typeFilter} onChange={value => list.patch({extras: {orderType: value}, page: 1})} options={[{value: "PO", label: "Purchase Orders"}, {value: "REVIEW", label: "Historical orders: type unconfirmed"}]} /> : null}
            <FilterSelect
              aria-label={orderType === "LVO" ? "LVO status filter" : "PO status filter"}
              value={statusFilter}
              onChange={(v) => list.patch({ extras: { status: v }, page: 1 })}
              options={PO_STATUS_FILTER}
              placeholder="Status"
              className="w-[160px]"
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

      <ListLoadBoundary isError={isError} error={error} label={orderType === "LVO" ? "low value orders" : "purchase orders"} onRetry={refetch}>
      <Card className="overflow-hidden">
        <DataTable
          tableId="purchase-orders"
          sortMode="server"
          serverSort={sortParams}
          onServerSortChange={list.onServerSortChange}
          data={rows}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(po) => po.purchaseOrderId}
          loading={isLoading}
          caption={orderLabel}
          onRowClick={(po) => router.push(`${basePath}/${po.purchaseOrderId}`)}
          empty={
            <EmptyState
              icon={FileText}
              title={`No ${orderLabel.toLowerCase()} found`}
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
            itemLabel={orderLabel}
          />
        </div>
      </Card>
      </ListLoadBoundary>
    </div>
  );
}
