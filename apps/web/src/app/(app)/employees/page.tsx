"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";

import { Pagination } from "@/components/common/Pagination";
import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { DataTableToolbar } from "@/components/common/DataTableToolbar";
import { ImportModal } from "@/components/data-management/ImportModal";
import { ExportMenu } from "@/components/data-management/ExportMenu";
import { StatusPill } from "@/components/common/StatusPill";
import { EmptyState } from "@/components/common/EmptyState";
import { ListToolbar } from "@/components/crud/ListToolbar";
import type { ActiveFilterChip } from "@/components/common/ActiveFilterChips";
import { employeeListCell } from "@/lib/list-entity-cells";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchableSelect } from "@/components/forms/SearchableSelect";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { fetchEmployees, type Employee, type EmployeeDirectoryParams } from "@/lib/api/employees";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { SectionCard } from "@/components/common/SectionCard";
import { ApiClientError } from "@/lib/api/client";

export default function EmployeesPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canReadPersonal = hasPermission(PermissionKeys.employeesPersonalRead);
  const [search, setSearch] = useState("");
  const [searchBy, setSearchBy] =
    useState<EmployeeDirectoryParams["searchBy"]>("all");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const searchOptions = [
    { value: "all", label: "All" },
    { value: "fullName", label: "Employee Name" },
    { value: "phone", label: "Phone / Contact Number" },
    { value: "email", label: "Email" },
    { value: "employeeNumber", label: "Employee ID" },
    ...(canReadPersonal ? [{ value: "cnicNumber", label: "CNIC" }] : []),
  ];

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["employees", "directory", searchBy, debouncedSearch, page],
    queryFn: () => fetchEmployees({ search: debouncedSearch, searchBy, page }),
    enabled: debouncedSearch.length > 0,
  });

  const rows = data?.data ?? [];
  const canManage = hasPermission(PermissionKeys.employeesWrite);
  const selection = useManagementSelection(rows.map((row) => row.employeeId));
  const selected = rows.find((row) => selection.ids.has(row.employeeId));
  const total = data?.meta.total ?? 0;
  const activeFilterChips: ActiveFilterChip[] = search.trim()
    ? [
        {
          id: "search",
          label: searchBy === "cnicNumber" ? "CNIC search" : "Employee search",
          onRemove: () => setSearch(""),
        },
      ]
    : [];

  const columns: Column<Employee>[] = [
    {
      key: "fullName",
      header: "Employee name / ID",
      cell: (employee) => (
        <div className="min-w-0 [&_.truncate]:whitespace-normal [&_.truncate]:[overflow-wrap:anywhere]">
          {employeeListCell(employee)}
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      hideOnMobile: true,
      cell: (employee) => employee.department ?? "—",
    },
    {
      key: "designation",
      header: "Designation",
      hideOnMobile: true,
      cell: (employee) => employee.designation ?? "—",
    },
    {
      key: "isActive",
      header: "Status",
      cell: (employee) => <StatusPill status={employee.isActive ? "active" : "inactive"} dot />,
    },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Employees"
        description="Find employee records by name, ID, contact number or email."
        actionsAlignment="end"
        actions={
          canManage ? (
            <ManagementActions entity="employee" create="/employees/new"
              selectedCount={selection.ids.size}
              edit={selected ? `/employees/${selected.employeeId}?edit=1` : undefined} />
          ) : null
        }
      />

      <ListToolbar
        search={search}
        onSearchChange={(value) => { setSearch(value); setPage(1); }}
        searchPlaceholder={searchBy === "cnicNumber" ? "Enter 13-digit CNIC" : "Search employees"}
        filters={
          <div className="w-full sm:w-48">
            <SearchableSelect
              aria-label="Employee search field"
              value={searchBy ?? "all"}
              onChange={(value) =>
                (setSearchBy(value as EmployeeDirectoryParams["searchBy"]), setPage(1))
              }
              options={searchOptions}
              placeholder="Search by"
              searchable={false}
            />
          </div>
        }
        activeFilterChips={activeFilterChips}
        onResetFilters={() => setSearch("")}
      />

      {isError ? (
        <Card role="alert" className="border-destructive/30 p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to search employees."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <SectionCard flush className="shadow-soft">
        <DataTableToolbar
          rangeLabel={
            !debouncedSearch ? "Search to view an employee"
              : isLoading ? "Searching employees…"
              : isError ? "Search unavailable"
              : `${total} match${total === 1 ? "" : "es"}`
          }
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              {hasPermission(PermissionKeys.employeesWrite) ? (
                <ImportModal entity="employees" />
              ) : null}
              {hasPermission(PermissionKeys.reportsRead) ? (
                <ExportMenu entity="employees" />
              ) : null}
            </div>
          }
        />
        <DataTable
          tableId="employees"
          data={rows}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(employee) => employee.employeeId}
          loading={isLoading}
          sortMode="off"
          caption="Employee directory"
          onRowClick={(employee) => router.push(`/employees/${employee.employeeId}`)}
          empty={
            <EmptyState
              icon={Users}
              title={isError ? "Employee results are unavailable" : debouncedSearch ? "No employee found" : "Search the employee directory"}
              description={
                isError ? "Retry the search to load results." : debouncedSearch
                  ? "Check the identifier and search field, then try again."
                  : "Enter a name, identifier or contact detail."
              }
            />
          }
          className="border-0 shadow-none rounded-none"
        />
        <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / 20))} total={total} pageSize={20} onPageChange={setPage} itemLabel="employees" />
      </SectionCard>
    </div>
  );
}
