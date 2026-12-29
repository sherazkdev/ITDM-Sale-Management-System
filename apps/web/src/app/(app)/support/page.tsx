"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DataTable, type Column } from "@/components/common/DataTable";
import { ManagementActions } from "@/components/common/ManagementActions";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchComplaints, type Complaint } from "@/lib/api/complaints";
import { complaintDate, complaintLocations, complaintStatuses } from "@/lib/domain/complaint";
import { complaintEditSource } from "@/lib/domain/edit-record-sources";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { PermissionKeys } from "@/lib/permissions";

const pageSize = 20;

export default function SupportPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.maintenanceManage);
  const canReport = hasPermission(PermissionKeys.reportsRead);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const filter = useDebouncedValue(search.trim());
  const query = useQuery({
    queryKey: ["complaints", page, filter],
    queryFn: () => fetchComplaints({ search: filter, page, pageSize }),
  });
  const total = query.data?.meta.total ?? 0;

  const columns: Column<Complaint>[] = [
    { key: "number", header: "Complain Number", cell: (row) => (
      <Link className="font-semibold text-primary hover:underline" href={`/support/${row.complaintId}`}>{row.complaintNumber}</Link>
    ) },
    { key: "date", header: "Complain Date", cell: (row) => complaintDate(row.complaintDate), hideOnMobile: true },
    { key: "requester", header: "Request By", cell: (row) => row.requester.fullName, hideOnMobile: true },
    { key: "location", header: "Location", cell: (row) => complaintLocations[row.location], hideOnMobile: true },
    { key: "type", header: "Complain Type", cell: (row) => row.complaintType, hideOnMobile: true },
    { key: "status", header: "Status", cell: (row) => complaintStatuses[row.status] },
    { key: "actions", header: "Actions", cell: (row) => (
      <div className="flex flex-wrap gap-1">
        <Button asChild variant="ghost" size="sm"><Link href={`/support/${row.complaintId}`}>View</Link></Button>
        {canManage && (
          <Button asChild variant="ghost" size="sm"><Link href={`/support/${row.complaintId}/edit`}>Edit</Link></Button>
        )}
      </div>
    ) },
  ];

  return (
    <div className="page-stack">
      <PageHeader title="Support / Reporting" actionsAlignment="end" actions={
        <div className="flex flex-wrap items-center gap-2">
          {canReport && <ReportListExportMenu listKey="complaints" buttonLabel="Report" filterParams={{ search: filter }} />}
          {canManage && <ManagementActions entity="complaint" create="/support/new" editSource={complaintEditSource} />}
        </div>
      } />
      <Input className="sm:max-w-sm" aria-label="Search complaints" placeholder="Search by number, type or requester"
        value={search} maxLength={100} onChange={(event) => { setPage(1); setSearch(event.target.value); }} />
      {query.isError ? <p role="alert">{query.error.message}</p> : (
        <SectionCard flush>
          <DataTable data={query.data?.data ?? []} columns={columns} getRowId={(row) => row.complaintId}
            sortMode="off" loading={query.isPending} caption="Complaints"
            empty={<p className="p-4 text-sm text-muted-foreground">No complaints found.</p>} />
          <Pagination page={page} pageSize={pageSize} total={total} totalPages={Math.max(1, Math.ceil(total / pageSize))}
            onPageChange={setPage} itemLabel="complaints" />
        </SectionCard>
      )}
    </div>
  );
}
