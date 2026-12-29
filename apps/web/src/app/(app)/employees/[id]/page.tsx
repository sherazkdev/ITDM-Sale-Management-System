"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Trash2, UserX } from "lucide-react";

import { useRecordEditDialog } from "@/lib/hooks/use-record-edit-dialog";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import {
  DetailField,
  DetailRecordLayout,
} from "@/components/crud/DetailRecordLayout";
import { StatusPill } from "@/components/common/StatusPill";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { EmployeeFormFields } from "@/components/employees/EmployeeFormFields";
import { EmployeeCnicInput } from "@/components/employees/EmployeeCnicInput";
import { formatEmployeeCnic } from "@/lib/domain/employee-cnic";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import {
  deleteEmployee,
  deactivateEmployee,
  fetchEmployeeDeletionCheck,
  fetchEmployee,
  updateEmployee,
} from "@/lib/api/employees";
import {
  updateEmployeeSchema,
  type UpdateEmployeeInput,
} from "@/lib/validators/employee";
import { ApiClientError } from "@/lib/api/client";
import { DepartmentSelect } from "@/components/forms/DepartmentSelect";

export default function EmployeeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PermissionKeys.employeesWrite);
  const canReadPersonal = hasPermission(PermissionKeys.employeesPersonalRead);
  const canDelete = hasPermission(PermissionKeys.employeesDelete);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  const { data: employee, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["employee", id],
    queryFn: () => fetchEmployee(id),
    enabled: !!id,
  });

  const editValues: UpdateEmployeeInput | undefined = employee
      ? {
          fullName: employee.fullName,
          departmentId: employee.departmentId ?? "",
          designation: employee.designation ?? "",
          positionPackage: employee.positionPackage ?? "",
          officialPhone: employee.officialPhone ?? "",
          officialEmail: employee.officialEmail ?? "",
          joiningDate: employee.joiningDate?.slice(0, 10) ?? "",
          ...(canReadPersonal
            ? {
                cnicNumber: employee.cnicNumber ?? "",
                personalPhone: employee.personalPhone ?? "",
                personalEmail: employee.personalEmail ?? "",
                dateOfBirth: employee.dateOfBirth?.slice(0, 10) ?? "",
                gender: employee.gender ?? "",
                address: employee.address ?? "",
              }
            : {}),
        }
      : undefined;
  const [editOpen, setEditOpen] = useRecordEditDialog(canWrite && !!employee?.isActive);
  const editForm = useForm<UpdateEmployeeInput>({
    mode: "onTouched",
    resolver: zodResolver(updateEmployeeSchema),
    values: editValues,
  });
  const { dirtyFields, errors, isDirty } = editForm.formState;

  const updateMutation = useMutation({
    mutationFn: (input: UpdateEmployeeInput) => updateEmployee(id, input),
    onSuccess: (updatedEmployee) => {
      queryClient.setQueryData(["employee", id], updatedEmployee);
      toast.success("Employee updated");
      void queryClient.invalidateQueries({ queryKey: ["employee", id] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      setEditOpen(false);
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: () => deactivateEmployee(id),
    onSuccess: () => {
      toast.success("Employee deactivated");
      void queryClient.invalidateQueries({ queryKey: ["employee", id] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      setDeactivateOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Deactivation failed");
    },
  });

  const deletionCheckQuery = useQuery({
    queryKey: ["employee-deletion-check", id],
    queryFn: () => fetchEmployeeDeletionCheck(id),
    enabled: deleteOpen && canDelete,
    retry: false,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteEmployee(id),
    onSuccess: () => {
      toast.success("Employee permanently removed");
      queryClient.removeQueries({ queryKey: ["employee", id] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      void queryClient.invalidateQueries({ queryKey: ["employee-deletion-check", id] });
      router.push("/employees");
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Employee removal failed");
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Employee" description="Loading…" />
        <Card className="h-48 animate-pulse bg-muted/30" />
      </div>
    );
  }

  if (isError || !employee) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Employee" />
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Employee not found."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={employee.fullName}
        description={`Employee ID ${employee.employeeNumber}`}
        breadcrumbs={[
          { label: "Employees", href: "/employees" },
          { label: employee.fullName },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/employees">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
            </Button>
            {canWrite && employee.isActive ? (
              <>
                <Button variant="outline" size="md" onClick={() => {
                  editForm.reset(editValues);
                  updateMutation.reset();
                  setEditOpen(true);
                }}>
                  <Pencil className="h-4 w-4" />
                  Edit
                </Button>
                <Button variant="destructive" size="md" onClick={() => setDeactivateOpen(true)}>
                  <UserX className="h-4 w-4" />
                  Deactivate
                </Button>
              </>
            ) : null}
            {canDelete ? (
              <Button
                variant="destructive"
                size="md"
                onClick={() => {
                  setDeleteConfirmed(false);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Permanently remove
              </Button>
            ) : null}
          </div>
        }
      />

      <DetailRecordLayout
        aside={
          <SectionCard title="Contact information">
            <dl className="flex flex-col gap-4 [overflow-wrap:anywhere]">
              <DetailField label="Official email" value={employee.officialEmail ?? "—"} />
              <DetailField label="Official contact number" value={employee.officialPhone ?? "—"} />
              {canReadPersonal ? (
                <>
                  <DetailField label="Personal email" value={employee.personalEmail ?? "—"} />
                  <DetailField label="Personal contact number" value={employee.personalPhone ?? "—"} />
                </>
              ) : null}
            </dl>
          </SectionCard>
        }
      >
        <SectionCard title="Employee information">
          <dl className="grid gap-4 [overflow-wrap:anywhere] sm:grid-cols-2">
            <DetailField
              label="Department"
              value={
                employee.department ?? "—"
              }
            />
            {!employee.departmentId && employee.department ? (
              <DetailField
                label="Department link"
                value={<span className="text-xs text-muted-foreground">Legacy free-text (not linked to catalog)</span>}
              />
            ) : null}
            <DetailField label="Designation" value={employee.designation ?? "—"} />
            <DetailField label="Position Package" value={employee.positionPackage ?? "—"} />
            <DetailField
              label="Joining date"
              value={employee.joiningDate ? employee.joiningDate.slice(0, 10) : "—"}
            />
            <DetailField
              label="Status"
              value={<StatusPill status={employee.isActive ? "active" : "inactive"} dot />}
            />
          </dl>
        </SectionCard>
        {canReadPersonal ? (
          <SectionCard title="Personal details">
            <dl className="grid gap-4 [overflow-wrap:anywhere] sm:grid-cols-2">
              <DetailField label="CNIC" value={employee.cnicNumber ? formatEmployeeCnic(employee.cnicNumber) : "—"} />
              <DetailField label="Date of birth" value={employee.dateOfBirth?.slice(0, 10) ?? "—"} />
              <DetailField label="Gender" value={employee.gender ?? "—"} />
              <DetailField
                label="Address"
                value={<span className="whitespace-pre-wrap break-words">{employee.address ?? "—"}</span>}
              />
            </dl>
          </SectionCard>
        ) : null}
      </DetailRecordLayout>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Edit employee</DialogTitle>
            <DialogDescription>{employee.fullName}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((values) => {
              const changes = Object.fromEntries(
                (Object.keys(dirtyFields) as (keyof UpdateEmployeeInput)[]).map((field) => [
                  field, values[field],
                ]),
              ) as UpdateEmployeeInput;
              if (!updateMutation.isPending) updateMutation.mutate(changes);
            })}
            className="flex flex-col gap-4"
            noValidate
          >
            <EmployeeFormFields prefix="edit-" register={editForm.register} errors={errors}
              showPersonal={canReadPersonal} legacyGender={employee.gender}
              employeeIdField={
                <FormField label="Employee ID" htmlFor="edit-employeeNumber">
                  <Input id="edit-employeeNumber" readOnly value={employee.employeeNumber} />
                </FormField>
              }
              departmentField={
                <Controller name="departmentId" control={editForm.control}
                  render={({ field }) => (
                    <DepartmentSelect value={field.value ?? ""} onChange={field.onChange} legacyDepartment={employee.department} />
                  )} />
              }
              cnicField={
                <Controller name="cnicNumber" control={editForm.control}
                  render={({ field }) => (
                    <EmployeeCnicInput {...field} id="edit-cnicNumber" value={field.value ?? ""} error={!!errors.cnicNumber} />
                  )} />
              }
            />
            {updateMutation.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {updateMutation.error instanceof ApiClientError ? updateMutation.error.message : "Update failed. Try again."}
              </p>
            ) : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!isDirty} loading={updateMutation.isPending}>Save changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deactivateOpen}
        onOpenChange={setDeactivateOpen}
        title="Deactivate employee?"
        description={`${employee.fullName} will be marked inactive and cannot receive new asset assignments.`}
        confirmLabel="Deactivate"
        destructive
        loading={deactivateMutation.isPending}
        onConfirm={() => deactivateMutation.mutate()}
      />

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setDeleteConfirmed(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently remove employee?</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 text-sm">
            <p>
              This permanently removes <strong>{employee.fullName}</strong> (#{employee.employeeNumber}).
              Historical or linked records will never be deleted automatically.
            </p>
            {deletionCheckQuery.isLoading ? (
              <p className="text-muted-foreground">Checking protected records…</p>
            ) : deletionCheckQuery.isError ? (
              <p className="text-destructive">
                {deletionCheckQuery.error instanceof ApiClientError
                  ? deletionCheckQuery.error.message
                  : "Could not verify linked records. Try again before removing this employee."}
              </p>
            ) : deletionCheckQuery.data ? (
              <>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  {Object.entries(deletionCheckQuery.data.references).map(([name, count]) => (
                    <li key={name}>
                      {name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}: {count}
                    </li>
                  ))}
                </ul>
                {deletionCheckQuery.data.blockers.length > 0 ? (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                    <p className="font-medium">Removal is blocked:</p>
                    <ul className="mt-1 list-disc pl-5">
                      {deletionCheckQuery.data.blockers.map((blocker) => (
                        <li key={blocker}>{blocker}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <Checkbox
                    checked={deleteConfirmed}
                    onChange={(event) => setDeleteConfirmed(event.target.checked)}
                    label={`I understand that ${employee.fullName} will be permanently removed.`}
                  />
                )}
              </>
            ) : null}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                !deleteConfirmed ||
                deletionCheckQuery.isLoading ||
                !deletionCheckQuery.data ||
                deletionCheckQuery.data.blockers.length > 0
              }
              loading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              Permanently remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
