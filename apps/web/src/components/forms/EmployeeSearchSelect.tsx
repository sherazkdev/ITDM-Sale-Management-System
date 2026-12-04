"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api/client";
import { lookupEmployees, type EmployeeLookupRecord } from "@/lib/api/employees";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { SearchableSelect } from "./SearchableSelect";

type EmployeeSearchSelectProps = {
  value: string;
  onChange: (value: string) => void;
  onEmployeeSelected?: (employee: EmployeeLookupRecord) => void;
  initialSearch?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel: string;
  disabled?: boolean;
};

const EMPTY_EMPLOYEES: EmployeeLookupRecord[] = [];

export function EmployeeSearchSelect({
  value,
  onChange,
  onEmployeeSelected,
  initialSearch = "",
  placeholder = "Search employees…",
  searchPlaceholder = "Search by name or number",
  ariaLabel,
  disabled,
}: EmployeeSearchSelectProps) {
  const [search, setSearch] = useState(initialSearch);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeLookupRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());
  const employeeQuery = useQuery({
    queryKey: ["employees", "lookup", debouncedSearch],
    queryFn: () => lookupEmployees(debouncedSearch),
    enabled: debouncedSearch.length >= 2,
  });
  const employees = employeeQuery.data?.data ?? EMPTY_EMPLOYEES;

  useEffect(() => {
    if (!value) {
      setSelectedEmployee(null);
      return;
    }
    const matchedEmployee = employees.find((employee) => employee.employeeId === value);
    if (matchedEmployee) setSelectedEmployee(matchedEmployee);
  }, [employees, value]);

  const options = useMemo(() => {
    const uniqueEmployees = new Map<string, EmployeeLookupRecord>();
    if (selectedEmployee && selectedEmployee.employeeId === value) {
      uniqueEmployees.set(selectedEmployee.employeeId, selectedEmployee);
    }
    for (const employee of employees) uniqueEmployees.set(employee.employeeId, employee);
    return [...uniqueEmployees.values()].map((employee) => ({
      value: employee.employeeId,
      label: `${employee.fullName} (${employee.employeeNumber})`,
      hint: employee.department ?? undefined,
    }));
  }, [employees, selectedEmployee, value]);

  return (
    <div className="flex flex-col gap-1">
      <SearchableSelect
        aria-label={ariaLabel}
        value={value}
        onChange={(nextValue) => {
          const employee = employees.find((option) => option.employeeId === nextValue);
          if (employee) {
            setSelectedEmployee(employee);
            onEmployeeSelected?.(employee);
          }
          onChange(nextValue);
        }}
        onSearchChange={setSearch}
        options={options}
        searchable
        disabled={disabled}
        placeholder={employeeQuery.isFetching ? "Searching…" : placeholder}
        searchPlaceholder={searchPlaceholder}
        emptyMessage={
          employeeQuery.isError
            ? employeeQuery.error instanceof ApiClientError
              ? employeeQuery.error.message
              : "Employee search failed."
            : debouncedSearch.length < 2
              ? "Type at least two characters to search employees."
              : "No employees found."
        }
      />
      {employeeQuery.isError ? (
        <p role="alert" className="text-xs text-destructive">
          {employeeQuery.error instanceof ApiClientError
            ? employeeQuery.error.message
            : "Employee search failed."}
        </p>
      ) : null}
    </div>
  );
}
