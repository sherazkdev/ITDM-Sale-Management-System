"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";

import { Pagination } from "@/components/common/Pagination";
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
    { value: "employeeNumber", label: "Employee number" },
    ...(canReadPersonal ? [{ value: "cnicNumber", label: "CNIC" }] : []),
  ];

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["employees", "directory", searchBy, debouncedSearch, page],
    queryFn: () => fetchEmployees({ search: debouncedSearch, searchBy, page }),
    enabled: debouncedSearch.length > 0,
  });

  const rows = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const activeFilterChips: ActiveFilterChip[] = search.trim()
    ? [
        {
          id: "search",
          label: `Search: ${search.trim()}`,
          onRemove: () => setSearch(""),
        },
      ]
    : [];

  const columns: Column<Employee>[] = [
    {
      key: "fullName",
      header: "Employee",
      cell: (employee) => employeeListCell(employee),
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
        eyebrow="Directory"
        title="Employees"
        description="Search by name, employee number, contact number or email. CNIC requires personal-data access."
        actions={
          hasPermission(PermissionKeys.employeesWrite) ? (
            <Button asChild size="md">
              <Link href="/employees/new">
                <Plus className="h-4 w-4" />
                Add employee
              </Link>
            </Button>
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
        <Card className="border-destructive/30 p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to search employees."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <SectionCard flush className="shadow-soft">
        <DataTableToolbar
          rangeLabel={
            !debouncedSearch
              ? "Search to view an employee"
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
          getRowId={(employee) => employee.employeeId}
          loading={isLoading}
          sortMode="off"
          caption="Employee directory"
          onRowClick={(employee) => router.push(`/employees/${employee.employeeId}`)}
          empty={
            <EmptyState
              icon={Users}
              title={debouncedSearch ? "No employee found" : "Search the employee directory"}
              description={
                debouncedSearch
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
