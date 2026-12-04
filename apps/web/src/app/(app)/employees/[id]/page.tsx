"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Trash2, UserX } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { UserAvatar } from "@/components/ui/avatar";
import {
  DetailField,
  DetailRecordLayout,
  RecordOverviewCard,
} from "@/components/crud/DetailRecordLayout";
import { StatusPill } from "@/components/common/StatusPill";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import { updateEmployeeSchema, type UpdateEmployeeInput } from "@/lib/validators/employee";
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

  const [editOpen, setEditOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  const { data: employee, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["employee", id],
    queryFn: () => fetchEmployee(id),
    enabled: !!id,
  });

  const editForm = useForm<UpdateEmployeeInput>({
    resolver: zodResolver(updateEmployeeSchema),
    values: employee
      ? {
          fullName: employee.fullName,
          departmentId: employee.departmentId ?? "",
          designation: employee.designation ?? "",
          officialPhone: employee.officialPhone ?? "",
          officialEmail: employee.officialEmail ?? "",
          joiningDate: employee.joiningDate?.slice(0, 10) ?? "",
          ...(canReadPersonal
            ? {
                cnicNumber: employee.cnicNumber ?? "",
                personalPhone: employee.personalPhone ?? "",
                personalEmail: employee.personalEmail ?? "",
              }
            : {}),
        }
      : undefined,
  });

  const updateMutation = useMutation({
    mutationFn: (input: UpdateEmployeeInput) => updateEmployee(id, input),
    onSuccess: () => {
      toast.success("Employee updated");
      void queryClient.invalidateQueries({ queryKey: ["employee", id] });
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      setEditOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed");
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
        description={`Employee #${employee.employeeNumber}`}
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
                <Button variant="outline" size="md" onClick={() => setEditOpen(true)}>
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

      <RecordOverviewCard>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <UserAvatar name={employee.fullName} size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold truncate">{employee.fullName}</h2>
            <p className="text-sm text-muted-foreground">Employee #{employee.employeeNumber}</p>
            <div className="mt-2">
              <StatusPill status={employee.isActive ? "active" : "inactive"} dot />
            </div>
          </div>
        </div>
      </RecordOverviewCard>

      <DetailRecordLayout
        aside={
          <SectionCard title="Contact">
            <dl className="flex flex-col gap-3">
              <DetailField label="Official email" value={employee.officialEmail ?? "—"} />
              <DetailField label="Official phone" value={employee.officialPhone ?? "—"} />
              {canReadPersonal ? (
                <>
                  <DetailField label="Personal email" value={employee.personalEmail ?? "—"} />
                  <DetailField label="Personal phone" value={employee.personalPhone ?? "—"} />
                </>
              ) : null}
            </dl>
          </SectionCard>
        }
      >
        <SectionCard title="Organization">
          <dl className="grid gap-4 sm:grid-cols-2">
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
            <DetailField
              label="Joining date"
              value={employee.joiningDate ? employee.joiningDate.slice(0, 10) : "—"}
            />
            {canReadPersonal ? (
              <DetailField label="CNIC" value={employee.cnicNumber ?? "—"} />
            ) : null}
            <DetailField label="Employee number" value={employee.employeeNumber} />
            <DetailField
              label="Status"
              value={<StatusPill status={employee.isActive ? "active" : "inactive"} dot />}
            />
          </dl>
        </SectionCard>
      </DetailRecordLayout>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit employee</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((values) => updateMutation.mutate(values))}
            className="flex flex-col gap-4"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-fullName">Full name</Label>
              <Input
                id="edit-fullName"
                error={!!editForm.formState.errors.fullName}
                {...editForm.register("fullName")}
              />
              {editForm.formState.errors.fullName ? (
                <p className="text-xs text-destructive">{editForm.formState.errors.fullName.message}</p>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label>Department</Label>
                <Controller
                  name="departmentId"
                  control={editForm.control}
                  render={({ field }) => (
                    <DepartmentSelect
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      legacyDepartment={employee.department}
                    />
                  )}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-designation">Designation</Label>
                <Input id="edit-designation" {...editForm.register("designation")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-officialPhone">Official phone</Label>
                <Input id="edit-officialPhone" {...editForm.register("officialPhone")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-officialEmail">Official email</Label>
                <Input id="edit-officialEmail" type="email" {...editForm.register("officialEmail")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-joiningDate">Joining date</Label>
                <Input id="edit-joiningDate" type="date" {...editForm.register("joiningDate")} />
              </div>
              {canReadPersonal ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="edit-cnicNumber">CNIC</Label>
                    <Input
                      id="edit-cnicNumber"
                      placeholder="12345-1234567-1"
                      {...editForm.register("cnicNumber")}
                    />
                    {editForm.formState.errors.cnicNumber ? (
                      <p className="text-xs text-destructive">
                        {editForm.formState.errors.cnicNumber.message}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="edit-personalPhone">Personal phone</Label>
                    <Input id="edit-personalPhone" {...editForm.register("personalPhone")} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="edit-personalEmail">Personal email</Label>
                    <Input id="edit-personalEmail" type="email" {...editForm.register("personalEmail")} />
                    {editForm.formState.errors.personalEmail ? (
                      <p className="text-xs text-destructive">
                        {editForm.formState.errors.personalEmail.message}
                      </p>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save changes
              </Button>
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
