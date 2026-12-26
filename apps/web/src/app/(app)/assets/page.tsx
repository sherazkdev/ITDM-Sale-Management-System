"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react";

import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { StatusPill } from "@/components/common/StatusPill";
import { EmptyState } from "@/components/common/EmptyState";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { assetListCell, nonAssetStockListCell } from "@/lib/list-entity-cells";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FilterSelect } from "@/components/common/FilterSelect";
import { fetchAssets, type Asset } from "@/lib/api/assets";
import { fetchNonAssetStockItems, type NonAssetStockItem } from "@/lib/api/non-asset-stock";
import { ASSET_STATUS_LABELS, assetStatusToPill } from "@/lib/domain/asset-status-ui";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";
import { useServerListTable } from "@/lib/hooks/use-server-list-table";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ApiClientError } from "@/lib/api/client";

import { cn } from "@/lib/utils";

type InventoryView = "assets" | "non_asset";

const STATUS_OPTIONS = Object.entries(ASSET_STATUS_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export default function AssetsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialInventory =
    searchParams.get("view") === "non-asset" ? "non_asset" : searchParams.get("inventory") === "non_asset" ? "non_asset" : "assets";
  const list = useServerListTable({
    defaults: {
      page: 1,
      pageSize: 20,
      inventory: initialInventory,
      status: searchParams.get("status") ?? "",
    },
    defaultSortBy: "assetCode",
  });
  const inventoryView = (list.extras.inventory === "non_asset" ? "non_asset" : "assets") as InventoryView;
  const statusFilter = list.extras.status ?? "";

  const { hasPermission } = useAuth();

  const sortParams = useMemo(() => {
    const defaultSort = inventoryView === "assets" ? "assetCode" : "stockCode";
    return {
      sortBy: inventoryView === "non_asset" && list.sortBy === "assetCode"
        ? "stockCode" : list.sortBy || defaultSort,
      sortDir: list.sortDir,
    };
  }, [inventoryView, list.sortBy, list.sortDir]);


  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      "assets",
      list.page,
      list.pageSize,
      list.debouncedSearch,
      statusFilter,
      sortParams.sortBy,
      sortParams.sortDir,
    ],
    queryFn: () =>
      fetchAssets({
        page: list.page,
        pageSize: list.pageSize,
        search: list.debouncedSearch || undefined,
        status: statusFilter || undefined,
        sortBy: sortParams.sortBy,
        sortDir: sortParams.sortDir,
      }),
    enabled: inventoryView === "assets",
  });

  const nonAssetQuery = useQuery({
    queryKey: [
      "non-asset-stock",
      list.page,
      list.pageSize,
      list.debouncedSearch,
      sortParams.sortBy,
      sortParams.sortDir,
    ],
    queryFn: () =>
      fetchNonAssetStockItems({
        page: list.page,
        pageSize: list.pageSize,
        search: list.debouncedSearch || undefined,
        sortBy: sortParams.sortBy,
        sortDir: sortParams.sortDir,
      }),
    enabled: inventoryView === "non_asset",
  });

  const rows = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / list.pageSize));

  const nonAssetRows = nonAssetQuery.data?.data ?? [];
  const canManage = hasPermission(PermissionKeys.assetsManage);
  const visibleFixedRows = inventoryView === "assets" ? rows : [];
  const visibleStockRows = inventoryView === "non_asset" ? nonAssetRows : [];
  const selection = useManagementSelection([
    ...visibleFixedRows.map((row) => `asset-${row.assetId}`),
    ...visibleStockRows.map((row) => `stock-${row.stockItemId}`),
  ]);
  const fixed = visibleFixedRows.find((row) => selection.ids.has(`asset-${row.assetId}`));
  const stock = visibleStockRows.find((row) => selection.ids.has(`stock-${row.stockItemId}`));
  const editHref = fixed ? `/assets/${fixed.assetId}?edit=1` : stock ? `/assets/non-asset/${stock.stockItemId}?edit=1` : undefined;
  const nonAssetTotal = nonAssetQuery.data?.meta.total ?? 0;
  const nonAssetTotalPages = Math.max(1, Math.ceil(nonAssetTotal / list.pageSize));

  const activeFilterChips = useMemo((): ActiveFilterChip[] => {
    const chips: ActiveFilterChip[] = [];
    if (list.search.trim()) {
      chips.push({
        id: "search",
        label: `Search: ${list.search.trim()}`,
        onRemove: () => list.patch({ search: "", page: 1 }),
      });
    }
    if (inventoryView === "assets" && statusFilter) {
      const statusLabel = STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label ?? statusFilter;
      chips.push({
        id: "status",
        label: `Status: ${statusLabel}`,
        onRemove: () => list.patch({ extras: { status: "" }, page: 1 }),
      });
    }
    return chips;
  }, [inventoryView, list, statusFilter]);

  const nonAssetColumns: Column<NonAssetStockItem>[] = [
    {
      key: "itemName",
      header: "Consumable / stock code",
      sortable: true,
      serverSortKey: "stockCode",
      cell: (r) => (
        <div className="min-w-0 [&_.truncate]:whitespace-normal [&_.truncate]:[overflow-wrap:anywhere]">
          {nonAssetStockListCell({
            stockCode: r.stockCode,
            itemName: r.itemName,
            href: `/assets/non-asset/${r.stockItemId}`,
          })}
          <p className="mt-1 pl-6 text-xs tabular-nums text-muted-foreground">
            Available: {r.quantityAvailable ?? r.quantityOnHand} {r.unitOfMeasure}
          </p>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      hideOnMobile: true,
      cell: (r) => r.currentLocation ?? "—",
    },
  ];

  const columns: Column<Asset>[] = [
    {
      key: "assetName",
      header: "Fixed asset / asset code",
      sortable: true,
      serverSortKey: "assetCode",
      cell: (a) => (
        <div className="min-w-0 [&_.truncate]:whitespace-normal [&_.truncate]:[overflow-wrap:anywhere]">
          {assetListCell(a)}
        </div>
      ),
    },
    {
      key: "assetStatus",
      header: "Status",
      cell: (a) => (
        <StatusPill
          status={assetStatusToPill(a.assetStatus)}
          label={ASSET_STATUS_LABELS[a.assetStatus] ?? a.assetStatus}
          dot
        />
      ),
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Inventory Details"
        actionsAlignment="end"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(PermissionKeys.reportsRead) ? (
              <>
                <ReportListExportMenu listKey="serialized-assets" buttonLabel="Export fixed assets" />
                <ReportListExportMenu listKey="inventory-combined" buttonLabel="Export inventory" />
              </>
            ) : null}
            {canManage ? (
              <ManagementActions entity="inventory item" create="/assets/new" selectedCount={selection.ids.size} edit={editHref} />
            ) : null}
          </div>
        }
      />

      <div role="group" aria-label="Inventory category" className="flex flex-wrap gap-2">
        {(
          [
            ["assets", "Fixed assets"],
            ["non_asset", "Consumables"],
          ] as const
        ).map(([view, label]) => (
          <Button
            key={view}
            type="button"
            aria-pressed={inventoryView === view}
            size="sm"
            variant={inventoryView === view ? "default" : "outline"}
            className={cn(inventoryView === view && "bg-brand-gradient text-primary-foreground")}
            onClick={() => {
              list.patch({
                extras: {
                  inventory: view,
                  status: view === "non_asset" ? "" : statusFilter,
                },
                page: 1,
                sortBy: "",
              });
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      <ListToolbar
        search={list.search}
        onSearchChange={(v) => {
          list.patch({ search: v, page: 1 });
        }}
        searchPlaceholder={
          inventoryView === "assets"
            ? "Search code, name, or serial…"
            : "Search stock code or name…"
        }
        filters={
          <>
            {inventoryView === "assets" ? (
              <FilterSelect
                aria-label="Status filter"
                value={statusFilter}
                onChange={(v) => {
                  list.patch({ extras: { status: v }, page: 1 });
                }}
                placeholder="All statuses"
                options={STATUS_OPTIONS}
              />
            ) : null}
          </>
        }
        activeFilterChips={activeFilterChips}
        onResetFilters={() =>
          list.patch({
            search: "",
            extras: {
              inventory: inventoryView,
              status: "",
            },
            page: 1,
          })
        }
      />

      {inventoryView === "assets" && isError ? (
        <Card role="alert" className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to load assets."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      {inventoryView === "non_asset" && nonAssetQuery.isError ? (
        <Card role="alert" className="p-4 text-sm text-destructive">
          {nonAssetQuery.error instanceof ApiClientError ? nonAssetQuery.error.message : "Failed to load consumables."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => nonAssetQuery.refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        {inventoryView === "assets" ? (
        <>
        <DataTable
          tableId="assets-serialized"
          sortMode="server"
          serverSort={sortParams}
          onServerSortChange={list.onServerSortChange}
          data={rows}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(a) => `asset-${a.assetId}`}
          loading={isLoading}
          onRowClick={(a) => router.push(`/assets/${a.assetId}`)}
          empty={
            <EmptyState
              icon={Package}
              title={isError ? "Fixed assets unavailable" : "No fixed assets found"}
              description={isError ? "Retry to load the register." : "Adjust the search or status filter."}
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
            itemLabel="assets"
          />
        </div>
        </>
        ) : (
        <>
        <DataTable
          tableId="non-asset-stock"
          sortMode="server"
          serverSort={sortParams}
          onServerSortChange={list.onServerSortChange}
          data={nonAssetRows}
          columns={nonAssetColumns}
          selection={canManage ? selection : undefined}
          getRowId={(r) => `stock-${r.stockItemId}`}
          loading={nonAssetQuery.isLoading}
          empty={
            <EmptyState
              icon={Package}
              title={nonAssetQuery.isError ? "Consumables unavailable" : "No consumables found"}
              description={nonAssetQuery.isError ? "Retry to load the register." : "Adjust the search or add a stock item."}
            />
          }
        />
        <div className="border-t border-border p-4">
          <Pagination
            page={list.page}
            totalPages={nonAssetTotalPages}
            total={nonAssetTotal}
            pageSize={list.pageSize}
            onPageChange={(p) => list.patch({ page: p })}
            onPageSizeChange={(s) => {
              list.patch({ pageSize: s, page: 1 });
            }}
            itemLabel="items"
          />
        </div>
        </>
        )}
      </Card>
    </div>
  );
}
