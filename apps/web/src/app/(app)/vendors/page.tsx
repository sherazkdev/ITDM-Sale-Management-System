"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";

import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { DataTableToolbar } from "@/components/common/DataTableToolbar";
import { ImportModal } from "@/components/data-management/ImportModal";
import { ExportMenu } from "@/components/data-management/ExportMenu";
import { Pagination } from "@/components/common/Pagination";
import { StatusPill } from "@/components/common/StatusPill";
import { EmptyState } from "@/components/common/EmptyState";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { vendorListCell } from "@/lib/list-entity-cells";
import { Card } from "@/components/ui/card";
import { FilterSelect } from "@/components/common/FilterSelect";
import { fetchVendors, type Vendor } from "@/lib/api/vendors";
import { useServerListTable } from "@/lib/hooks/use-server-list-table";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ListLoadBoundary } from "@/components/common/ListLoadBoundary";

const VENDOR_LIST_DEFAULTS = { page: 1, pageSize: 20, active: "all" };

export default function VendorsPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const list = useServerListTable({ defaults: VENDOR_LIST_DEFAULTS, defaultSortBy: "vendorName" });
  const activeFilter = list.extras.active ?? "all";

  const isActive =
    activeFilter === "active" ? true : activeFilter === "inactive" ? false : undefined;

  const sortParams = useMemo(
    () => ({
      sortBy: list.sortBy || "vendorName",
      sortDir: list.sortDir,
    }),
    [list.sortBy, list.sortDir],
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      "vendors",
      list.page,
      list.pageSize,
      list.debouncedSearch,
      activeFilter,
      sortParams.sortBy,
      sortParams.sortDir,
    ],
    queryFn: () =>
      fetchVendors({
        page: list.page,
        pageSize: list.pageSize,
        search: list.debouncedSearch || undefined,
        isActive,
        sortBy: sortParams.sortBy,
        sortDir: sortParams.sortDir,
      }),
  });

  const rows = data?.data ?? [];
  const canManage = hasPermission(PermissionKeys.vendorsManage);
  const selection = useManagementSelection(rows.map((row) => row.vendorId));
  const selected = rows.find((row) => selection.ids.has(row.vendorId));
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
    if (activeFilter !== "all") {
      chips.push({
        id: "active",
        label: activeFilter === "active" ? "Status: Active" : "Status: Archived",
        onRemove: () => list.patch({ extras: { active: "all" }, page: 1 }),
      });
    }
    return chips;
  }, [activeFilter, list]);

  const columns: Column<Vendor>[] = [
    {
      key: "vendorName",
      header: "Vendor",
      sortable: true,
      serverSortKey: "vendorName",
      cell: (v) => vendorListCell(v),
    },
    {
      key: "email",
      header: "Email",
      hideOnMobile: true,
      cell: (v) => v.email ?? "—",
    },
    {
      key: "phone",
      header: "Phone",
      hideOnMobile: true,
      cell: (v) => v.phone ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "isActive",
      header: "Status",
      cell: (v) => <StatusPill status={v.isActive ? "active" : "inactive"} dot />,
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Vendors"
        description="Supplier details and contact information."
        actionsAlignment="end"
        actions={
          canManage ? (
            <ManagementActions entity="vendor" create="/vendors/new"
              selectedCount={selection.ids.size}
              edit={selected?.isActive ? `/vendors/${selected.vendorId}?edit=1` : undefined}
              editUnavailable={selected ? "This vendor is inactive." : undefined} />
          ) : null
        }
      />

      <ListToolbar
        search={list.search}
        onSearchChange={(v) => {
          list.patch({ search: v, page: 1 });
        }}
        searchPlaceholder="Search name, registration number, supplier code or contact…"
        filters={
          <FilterSelect
            aria-label="Status filter"
            value={activeFilter === "all" ? "" : activeFilter}
            onChange={(v) => {
              list.patch({ extras: { active: v || "all" }, page: 1 });
            }}
            placeholder="All statuses"
            options={[
              { value: "active", label: "Active" },
              { value: "inactive", label: "Archived" },
            ]}
          />
        }
        activeFilterChips={activeFilterChips}
        onResetFilters={() =>
          list.patch({
            search: "",
            extras: { active: "all" },
            page: 1,
          })
        }
      />

      <ListLoadBoundary isError={isError} error={error} label="vendors" onRetry={refetch}>
      <Card className="overflow-hidden">
        <DataTableToolbar
          rangeLabel={`${total === 0 ? "No" : total} vendor${total === 1 ? "" : "s"} in view`}
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              {hasPermission(PermissionKeys.vendorsManage) ? <ImportModal entity="vendors" /> : null}
              {hasPermission(PermissionKeys.vendorsRead) ? (
                <ExportMenu
                  entity="vendors"
                  filterParams={{
                    search: list.debouncedSearch || undefined,
                    active: activeFilter !== "all" ? activeFilter : undefined,
                    sortBy: sortParams.sortBy,
                    sortDir: sortParams.sortDir,
                  }}
                />
              ) : null}
            </div>
          }
        />
        <DataTable
          tableId="vendors"
          sortMode="server"
          serverSort={sortParams}
          onServerSortChange={list.onServerSortChange}
          data={rows}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(v) => v.vendorId}
          loading={isLoading}
          caption="Vendor directory"
          onRowClick={(v) => router.push(`/vendors/${v.vendorId}`)}
          empty={
            <EmptyState
              icon={Building2}
              title="No vendors found"
              description="Adjust filters or add a new vendor."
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
            itemLabel="vendors"
          />
        </div>
      </Card>
      </ListLoadBoundary>
    </div>
  );
}
