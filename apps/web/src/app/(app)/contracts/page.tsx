"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Handshake } from "lucide-react";

import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState } from "@/components/common/EmptyState";
import { FilterSelect } from "@/components/common/FilterSelect";
import { Card } from "@/components/ui/card";
import { fetchContracts, type Contract } from "@/lib/api/contracts";
import { fetchVendors } from "@/lib/api/vendors";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";
import { contractListCell } from "@/lib/list-entity-cells";
import { ListLoadBoundary } from "@/components/common/ListLoadBoundary";
import { formatDateOnly } from "@/lib/utils";
import { formatContractValue } from "@/lib/domain/contract-ui";

function expiringBeforeDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function ContractsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const [vendorFilter, setVendorFilter] = useState("");
  const expiringWithinParam = Number(searchParams.get("expiringWithin") ?? "");
  const defaultExpiringDays =
    Number.isFinite(expiringWithinParam) && expiringWithinParam > 0 ? expiringWithinParam : 60;
  const [expiringOnly, setExpiringOnly] = useState(
    searchParams.get("expiringWithin") != null && searchParams.get("expiringWithin") !== "",
  );
  const [expiringDays] = useState(defaultExpiringDays);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const expiringBefore = useMemo(
    () => (expiringOnly ? expiringBeforeDate(expiringDays) : undefined),
    [expiringOnly, expiringDays],
  );

  const { data: vendorPage } = useQuery({
    queryKey: ["vendors", "filter", "contracts"],
    queryFn: () => fetchVendors({ page: 1, pageSize: 100, isActive: true }),
  });

  const vendorOptions = useMemo(
    () =>
      (vendorPage?.data ?? []).map((v) => ({
        value: v.vendorId,
        label: v.vendorName,
      })),
    [vendorPage?.data],
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["contracts", page, pageSize, vendorFilter, expiringOnly, expiringDays],
    queryFn: () =>
      fetchContracts({
        page,
        pageSize,
        vendorId: vendorFilter || undefined,
        expiringBefore,
      }),
  });

  const rows = data?.data ?? [];
  const canManage = hasPermission(PermissionKeys.contractsManage);
  const selection = useManagementSelection(rows.map((row) => row.contractId));
  const selected = rows.find((row) => selection.ids.has(row.contractId));
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const columns: Column<Contract>[] = [
    {
      key: "contractNumber",
      header: "Contract",
      sortable: true,
      cell: (c) => contractListCell(c),
    },
    {
      key: "startDate",
      header: "Start",
      hideOnMobile: true,
      cell: (c) => formatDateOnly(c.startDate),
    },
    {
      key: "expiryDate",
      header: "Expires",
      cell: (c) => formatDateOnly(c.expiryDate),
    },
    {
      key: "contractValue",
      header: "Value",
      hideOnMobile: true,
      cell: (c) =>
        c.contractValue != null ? (
          formatContractValue(c.contractValue, c.currency)
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "remainingDays",
      header: "Remaining time",
      cell: (c) => c.expired ? "Expired" : `${c.remainingDays} days`,
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Contracts"
        description="Vendor and service contracts."
        actionsAlignment="end"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(PermissionKeys.reportsRead) ? (
              <ReportListExportMenu listKey="contracts" />
            ) : null}
            {canManage ? (
              <ManagementActions entity="contract" create="/contracts/new"
              selectedCount={selection.ids.size}
              edit={selected ? `/contracts/${selected.contractId}?edit=1` : undefined} />
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterSelect
          aria-label="Vendor filter"
          value={vendorFilter}
          onChange={(v) => {
            setVendorFilter(v);
            setPage(1);
          }}
          placeholder="All vendors"
          options={vendorOptions}
        />
        <FilterSelect
          aria-label="Expiry filter"
          value={expiringOnly ? "expiring" : ""}
          onChange={(v) => {
            setExpiringOnly(v === "expiring");
            setPage(1);
          }}
          placeholder="All contracts"
          options={[
            { value: "expiring", label: `Expiring within ${expiringDays} days` },
          ]}
        />
      </div>

      <ListLoadBoundary isError={isError} error={error} label="contracts" onRetry={refetch}>
      <Card className="overflow-hidden">
        <DataTable
          tableId="contracts"
          sortMode="off"
          data={rows}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(c) => c.contractId}
          loading={isLoading}
          onRowClick={(c) => router.push(`/contracts/${c.contractId}`)}
          empty={
            <EmptyState
              icon={Handshake}
              title="No contracts found"
              description="Adjust filters or add a new contract."
            />
          }
        />
        <div className="border-t border-border p-4">
          <Pagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            itemLabel="contracts"
          />
        </div>
      </Card>
      </ListLoadBoundary>
    </div>
  );
}
