"use client";

import type { FieldErrors, UseFormRegisterReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { FormField } from "./FormField";
import { DepartmentSelect } from "./DepartmentSelect";
import { EmployeeSearchSelect } from "./EmployeeSearchSelect";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import type { Contract } from "@/lib/api/contracts";
import type { UpdateContractInput } from "@/lib/validators/contract";

export function ContractAssignmentFields({
  prefix, register, errors,
}: {
  prefix: string;
  register: (name: "plant" | "budgetHead" | "accountAssignmentCategory") => UseFormRegisterReturn;
  errors: FieldErrors<UpdateContractInput>;
}) {
  return (
    <>
      <FormField label="Plant" htmlFor={prefix + "plant"} error={errors.plant?.message}>
        <NativeSelect id={prefix + "plant"} {...register("plant")}>
          <option value="">No plant selected</option>
          <option value="P001">P001</option>
          <option value="P002">P002</option>
        </NativeSelect>
      </FormField>
      <FormField label="Budget Head" htmlFor={prefix + "budgetHead"} error={errors.budgetHead?.message}>
        <Input id={prefix + "budgetHead"} maxLength={128} {...register("budgetHead")} />
      </FormField>
      <FormField label="Contract Account Assignment Category" htmlFor={prefix + "accountAssignmentCategory"}
        error={errors.accountAssignmentCategory?.message}>
        <Input id={prefix + "accountAssignmentCategory"} maxLength={128} {...register("accountAssignmentCategory")} />
      </FormField>
    </>
  );
}

type AssignmentSelection = { value?: string; onChange: (value: string) => void };

export function ContractDepartment({ value, onChange, saved }: AssignmentSelection & { saved?: Contract["department"] }) {
  const { hasPermission } = useAuth();
  const enabled = hasPermission(PermissionKeys.departmentsRead);
  return (
    <FormField label="Department Name">
      <DepartmentSelect value={value ?? ""} onChange={onChange} disabled={!enabled} />
      {value && saved?.departmentId === value ? <p className="mt-1 text-xs text-muted-foreground">Saved: {saved.departmentName}</p> : null}
      {enabled && value ? <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>Clear department</Button> : null}
    </FormField>
  );
}

export function ContractEndUser({ value, onChange, saved }: AssignmentSelection & { saved?: Contract["endUser"] }) {
  const { hasPermission } = useAuth();
  const enabled = hasPermission(PermissionKeys.employeesRead);
  return (
    <FormField label="End User Name">
      <EmployeeSearchSelect ariaLabel="End User Name" value={value ?? ""} onChange={onChange} disabled={!enabled}
        placeholder={saved && saved.employeeId === value ? `${saved.fullName} (${saved.employeeNumber})` : "Select employee"} />
      {enabled && value ? <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>Clear end user</Button> : null}
    </FormField>
  );
}
