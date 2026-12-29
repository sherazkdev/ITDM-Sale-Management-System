import { apiFetch, apiGet, apiGetPage, apiPatch, apiPost, type PaginatedResult } from "./client";
import { toQueryString } from "./query-string";
import type { CreateEmployeeInput, UpdateEmployeeInput, positionPackageOptions } from "@/lib/validators/employee";

export type Employee = {
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string | null;
  department: string | null;
  designation: string | null;
  positionPackage: (typeof positionPackageOptions)[number] | null;
  cnicNumber?: string | null;
  officialPhone: string | null;
  officialEmail: string | null;
  personalPhone?: string | null;
  personalEmail?: string | null;
  joiningDate: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  address?: string | null;
  contactNumber: string | null;
  email: string | null;
  isActive: boolean;
};

export type EmployeeLookupRecord = Pick<
  Employee,
  "employeeId" | "employeeNumber" | "fullName" | "department"
>;

export type EmployeeDirectoryParams = {
  search: string;
  searchBy?: "all" | "fullName" | "employeeNumber" | "nameOrId" | "phone" | "cnicNumber" | "email";
  page?: number;
};

export type EmployeeDeletionCheck = {
  employee: Pick<Employee, "employeeId" | "employeeNumber" | "fullName">;
  references: {
    assignedAssets: number;
    assetTransactions: number;
    assetMovementDocuments: number;
    nonAssetStockMovements: number;
    linkedUserAccounts: number;
    storedDocuments: number;
    notificationEvents: number;
  };
  blockers: string[];
};

function cleanOptional(body: Record<string, unknown>, preserveEmpty = false) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue;
    if (value === "") {
      if (preserveEmpty) out[key] = null;
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function fetchEmployees(params: EmployeeDirectoryParams): Promise<PaginatedResult<Employee>> {
  return apiGetPage<Employee>(
    `/employees${toQueryString({
      search: params.search,
      page: params.page,
      searchBy: params.searchBy,
    })}`,
  );
}

export function lookupEmployees(search: string) {
  return apiGetPage<EmployeeLookupRecord>(`/employees/lookup${toQueryString({ search })}`);
}

export function fetchEmployee(id: string) {
  return apiGet<Employee>(`/employees/${id}`);
}

export function fetchEmployeeDeletionCheck(id: string) {
  return apiGet<EmployeeDeletionCheck>(`/employees/${id}/deletion-check`);
}

export function createEmployee(input: CreateEmployeeInput) {
  return apiPost<Employee, CreateEmployeeInput>("/employees", cleanOptional(input) as CreateEmployeeInput);
}

export function updateEmployee(id: string, input: UpdateEmployeeInput) {
  return apiPatch<Employee, UpdateEmployeeInput>(
    `/employees/${id}`,
    cleanOptional(input, true) as UpdateEmployeeInput,
  );
}

export function deleteEmployee(id: string) {
  return apiFetch<Employee>(`/employees/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ confirm: true }),
  }).then((response) => response.data);
}

export function deactivateEmployee(id: string) {
  return apiPost<Employee>(`/employees/${id}/deactivate`);
}
