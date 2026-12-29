"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ComponentPropsWithoutRef, type FormEvent, type ReactNode } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { DepartmentSelect } from "@/components/forms/DepartmentSelect";
import { EmployeeSearchSelect } from "@/components/forms/EmployeeSearchSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/AuthProvider";
import { ApiClientError } from "@/lib/api/client";
import { fetchComplaint, saveComplaint, type Complaint, type ComplaintDetail } from "@/lib/api/complaints";
import { fetchEmployee } from "@/lib/api/employees";
import { complaintDate, complaintLocations, complaintStatuses, employeeLabel, isComplaintDate } from "@/lib/domain/complaint";
import { PermissionKeys } from "@/lib/permissions";

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function ComplaintEditScreen({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["complaint", id], queryFn: () => fetchComplaint(id) });
  if (query.isPending) return <p role="status">Loading complaint…</p>;
  if (query.isError) return <p role="alert">{query.error.message}</p>;
  return <ComplaintForm key={id} record={query.data} />;
}

export function ComplaintForm({ record }: { record?: ComplaintDetail }) {
  const router = useRouter();
  const queries = useQueryClient();
  const { hasPermission } = useAuth();
  const [requesterId, setRequesterId] = useState(record?.requester.employeeId ?? "");
  const [assigneeId, setAssigneeId] = useState(record?.assignee.employeeId ?? "");
  const [department, setDepartment] = useState<{ requesterId: string; id: string }>();
  const [status, setStatus] = useState<Complaint["status"]>(record?.status ?? "UNDER_PROCESS");
  const [error, setError] = useState("");
  const requesterChanged = requesterId !== record?.requester.employeeId;
  const canReadEmployees = hasPermission(PermissionKeys.employeesRead);
  const lookup = useQuery({
    queryKey: ["support-requester", requesterId],
    queryFn: () => fetchEmployee(requesterId),
    enabled: canReadEmployees && requesterChanged && !!requesterId,
  });
  const requester = requesterChanged ? lookup.data : record?.requester;
  const departmentId = department?.requesterId === requesterId
    ? department.id
    : requesterChanged ? lookup.data?.departmentId ?? "" : record?.department?.departmentId ?? "";
  const cancelUrl = record ? `/support/${record.complaintId}` : "/support";

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof saveComplaint>[0]) => saveComplaint(input, record?.complaintId),
    onSuccess: async ({ complaintId }) => {
      await Promise.all([
        queries.invalidateQueries({ queryKey: ["complaints"] }),
        queries.invalidateQueries({ queryKey: ["complaint", complaintId] }),
      ]);
      router.push(`/support/${complaintId}`);
    },
    onError: (problem) => setError(problem instanceof ApiClientError ? problem.message : "Could not save the complaint."),
  });
  const pending = mutation.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const number = String(form.get("complaintNumber") ?? "").trim();
    const date = String(form.get("complaintDate") ?? "");
    const type = String(form.get("complaintType") ?? "").trim();
    const solvedOn = String(form.get("solvedOn") ?? "") || complaintDate(record?.solvedOn);
    if (!number || !type || !requesterId || !assigneeId) {
      setError("Enter Complain Number and Type, and select both employees.");
      return;
    }
    if (!isComplaintDate(date) || (status === "CLOSE" && !solvedOn) ||
        (solvedOn && (!isComplaintDate(solvedOn) || solvedOn < date))) {
      setError("Enter valid dates. Closing requires a Solved On date on or after Complain Date.");
      return;
    }
    // An unchanged department is left intact. A new requester defaults to their linked department on the API.
    const explicitDepartment = department?.requesterId === requesterId ? department.id : undefined;
    mutation.mutate({
      complaintNumber: number,
      complaintDate: date,
      requesterId,
      location: form.get("location") as Complaint["location"],
      departmentId: explicitDepartment,
      complaintType: type,
      assigneeId,
      status,
      solvedOn: solvedOn || undefined,
      solutionDetail: String(form.get("solutionDetail") ?? "").trim() || null,
    });
  }

  return (
    <div className="page-stack">
      <PageHeader title={record ? "Edit complaint" : "Create complaint"} />
      <SectionCard title="Complaint details">
        <form className="space-y-5" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Complain Number" id="complaintNumber">
              <Input name="complaintNumber" id="complaintNumber" defaultValue={record?.complaintNumber} required maxLength={64} />
            </Field>
            <Field label="Complain Date" id="complaintDate">
              <Input name="complaintDate" id="complaintDate" type="date" defaultValue={complaintDate(record?.complaintDate)} required />
            </Field>
            <Field label="Request By">
              <EmployeeSearchSelect ariaLabel="Request By" value={requesterId} onChange={(id) => {
                setRequesterId(id);
                setDepartment(undefined);
              }} placeholder={!requesterChanged && record ? employeeLabel(record.requester) : undefined} />
              {canReadEmployees && requester ? (
                <span className="break-words text-xs text-muted-foreground">
                  Contact Number {requester.officialPhone || requester.contactNumber || "—"}
                </span>
              ) : null}
            </Field>
            <Field label="Location" id="location">
              <select id="location" name="location" className={selectClass} defaultValue={record?.location ?? ""} required>
                <option value="" disabled>Select location</option>
                {Object.entries(complaintLocations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Department">
              <DepartmentSelect value={departmentId} onChange={(id) => setDepartment({ requesterId, id })} />
              {!requesterChanged && record?.department ? (
                <span className="text-xs text-muted-foreground">Linked department {record.department.departmentName}</span>
              ) : null}
            </Field>
            <Field label="Complain Type" id="complaintType">
              <Input name="complaintType" id="complaintType" defaultValue={record?.complaintType} required maxLength={255} />
            </Field>
            <Field label="Job Assigned To">
              <EmployeeSearchSelect ariaLabel="Job Assigned To" value={assigneeId} onChange={setAssigneeId}
                placeholder={record?.assignee.employeeId === assigneeId && record ? employeeLabel(record.assignee) : undefined} />
            </Field>
            <Field label="Status" id="status">
              <select id="status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as Complaint["status"])}>
                {Object.entries(complaintStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            {status === "CLOSE" || record?.solvedOn ? (
              <Field label="Solved On" id="solvedOn">
                <Input name="solvedOn" id="solvedOn" type="date" defaultValue={complaintDate(record?.solvedOn)} required={status === "CLOSE"} />
              </Field>
            ) : null}
          </div>
          <Field label="Solution Detail" id="solutionDetail">
            <ComplaintTextarea name="solutionDetail" id="solutionDetail" defaultValue={record?.solutionDetail ?? ""} rows={4} maxLength={10000} />
          </Field>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" asChild><Link href={cancelUrl}>Cancel</Link></Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save complaint"}</Button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}

export function ComplaintTextarea(props: ComponentPropsWithoutRef<"textarea">) {
  return <textarea className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" {...props} />;
}

export function Field({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      {id ? <label className="text-sm font-medium" htmlFor={id}>{label}</label> : <span className="text-sm font-medium">{label}</span>}
      {children}
    </div>
  );
}
