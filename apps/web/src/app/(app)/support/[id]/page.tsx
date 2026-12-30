"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { useAuth } from "@/components/providers/AuthProvider";
import { ComplaintTextarea } from "@/components/support/ComplaintForm";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appendComplaintProgress, fetchComplaint } from "@/lib/api/complaints";
import { complaintDate, complaintLocations, complaintStatuses, employeeLabel } from "@/lib/domain/complaint";
import { PermissionKeys } from "@/lib/permissions";

export default function ViewComplaintPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.maintenanceManage);
  const client = useQueryClient();
  const queryKey = ["complaint", id];
  const query = useQuery({ queryKey, queryFn: () => fetchComplaint(id) });
  const progress = useMutation({
    mutationFn: (input: { progressDate: string; details: string }) => appendComplaintProgress(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });

  function submitProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    progress.mutate({
      progressDate: String(data.get("progressDate") ?? ""),
      details: String(data.get("details") ?? "").trim(),
    }, { onSuccess: () => form.reset() });
  }

  if (query.isPending) return <p role="status">Loading complaint…</p>;
  if (query.isError) return <p role="alert">{query.error.message}</p>;
  const row = query.data;
  const contact: [string, string | null | undefined] = ["Contact Number", row.requester.officialPhone || row.requester.contactNumber];
  const fields: Array<[string, string | null | undefined]> = [
    ["Complain Date", complaintDate(row.complaintDate)],
    ["Request By", employeeLabel(row.requester)],
    ...(hasPermission(PermissionKeys.employeesRead) ? [contact] : []),
    ["Location", complaintLocations[row.location]],
    ["Department", row.department?.departmentName],
    ["Complain Type", row.complaintType],
    ["Job Assigned To", employeeLabel(row.assignee)],
    ["Status", complaintStatuses[row.status]],
    ["Solved On", complaintDate(row.solvedOn)],
    ["Solution Detail", row.solutionDetail],
  ];

  return (
    <div className="page-stack">
      <PageHeader title={row.complaintNumber} description="Complaint details" actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/support">Back to complaints</Link></Button>
          {canManage && <Button asChild><Link href={`/support/${id}/edit`}>Edit complaint</Link></Button>}
        </div>
      } />
      <SectionCard title="Complaint details">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-sm font-medium">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
      <SectionCard title="Daily Progress">
        {row.progress.length ? (
          <ol className="divide-y">
            {row.progress.map((entry) => (
              <li key={entry.progressId} className="grid gap-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <time className="text-sm font-medium" dateTime={complaintDate(entry.progressDate)}>{complaintDate(entry.progressDate)}</time>
                <p className="whitespace-pre-wrap break-words text-sm">{entry.details}</p>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted-foreground">No progress recorded.</p>}
        {canManage && row.status === "UNDER_PROCESS" && (
          <form className="mt-5 grid gap-4 border-t pt-4" onSubmit={submitProgress}>
            <FormField htmlFor="progressDate" label="Progress date" required>
              <Input id="progressDate" name="progressDate" type="date" min={complaintDate(row.complaintDate)} required className="sm:max-w-xs" />
            </FormField>
            <FormField htmlFor="progressDetails" label="Progress details" required>
              <ComplaintTextarea id="progressDetails" name="details" rows={3} maxLength={10000} required />
            </FormField>
            {progress.isError && <p role="alert" className="text-sm text-destructive">{progress.error.message}</p>}
            <Button type="submit" className="justify-self-start" disabled={progress.isPending}>Add progress</Button>
          </form>
        )}
      </SectionCard>
    </div>
  );
}
