"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { CreateFormActions } from "@/components/crud/CreateFormLayout";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { createEmployee } from "@/lib/api/employees";
import { createEmployeeSchema, type CreateEmployeeInput } from "@/lib/validators/employee";
import { ApiClientError } from "@/lib/api/client";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes-warning";
import { DepartmentSelect } from "@/components/forms/DepartmentSelect";
import { EmployeeCnicInput } from "@/components/employees/EmployeeCnicInput";
import { EmployeeFormFields } from "@/components/employees/EmployeeFormFields";

export default function NewEmployeePage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PermissionKeys.employeesWrite);
  const canReadPersonal = hasPermission(PermissionKeys.employeesPersonalRead);

  const { register, handleSubmit, control, formState: { errors, isDirty } } = useForm<CreateEmployeeInput>({
    mode: "onTouched",
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      employeeNumber: "", fullName: "", departmentId: "", designation: "", positionPackage: "",
      cnicNumber: "", officialPhone: "", officialEmail: "", personalPhone: "", personalEmail: "",
      joiningDate: "", dateOfBirth: "", gender: "", address: "",
    },
  });
  const mutation = useMutation({
    mutationFn: createEmployee,
    onSuccess: (employee) => {
      toast.success("Employee created");
      router.push(`/employees/${employee.employeeId}`);
    },
  });

  useUnsavedChangesWarning(isDirty && !mutation.isSuccess);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="standard" title="Add employee"
        breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "New" }]}
        actions={
          <Button variant="outline" size="md" asChild>
            <Link href="/employees"><ArrowLeft className="h-4 w-4" />Back</Link>
          </Button>
        }
      />

      {canWrite ? (
        <form className="flex w-full max-w-4xl flex-col gap-4"
          onSubmit={handleSubmit((values) => {
            if (!mutation.isPending && !mutation.isSuccess) mutation.mutate(values);
          })} noValidate>
          <EmployeeFormFields prefix="" register={register} errors={errors} showPersonal={canReadPersonal}
            employeeIdField={
              <FormField label="Employee ID" htmlFor="employeeNumber" required error={errors.employeeNumber?.message}>
                <Input id="employeeNumber" required error={!!errors.employeeNumber} {...register("employeeNumber")} />
              </FormField>
            }
            departmentField={
              <Controller name="departmentId" control={control}
                render={({ field }) => <DepartmentSelect value={field.value ?? ""} onChange={field.onChange} />} />
            }
            cnicField={
              <Controller name="cnicNumber" control={control}
                render={({ field }) => <EmployeeCnicInput {...field} id="cnicNumber" value={field.value ?? ""} error={!!errors.cnicNumber} />} />
            }
          />
          {mutation.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {mutation.error instanceof ApiClientError ? mutation.error.message : "Failed to create employee. Try again."}
            </p>
          ) : null}
          <CreateFormActions>
            <Button type="button" variant="outline" size="md" asChild><Link href="/employees">Cancel</Link></Button>
            <Button type="submit" size="md" disabled={mutation.isSuccess} loading={mutation.isPending}>Create employee</Button>
          </CreateFormActions>
        </form>
      ) : (
        <Card className="p-6 text-sm text-muted-foreground">
          You need the employees.write permission to add employees.
        </Card>
      )}
    </div>
  );
}
