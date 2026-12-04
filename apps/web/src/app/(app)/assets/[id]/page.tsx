"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Archive, Pencil, RefreshCcw } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { StatusPill } from "@/components/common/StatusPill";
import {
  DetailField,
  DetailRecordLayout,
  RecordOverviewCard,
} from "@/components/crud/DetailRecordLayout";
import { DataTable, type Column } from "@/components/common/DataTable";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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
  fetchAsset,
  fetchAssetCurrentHolder,
  fetchAssetHistory,
  retireAsset,
  changeAssetStatus,
  fetchAssetStatusHistory,
  type AssetStatusChangeRow,
  type ManualAssetStatus,
  updateAssetMetadata,
  type AssetHistoryRow,
} from "@/lib/api/assets";
import { updateAssetMetadataSchema, type UpdateAssetMetadataInput } from "@/lib/validators/asset";
import {
  ASSET_STATUS_LABELS,
  MANUAL_ASSET_TRANSITIONS,
  assetStatusToPill,
  assetTransitionRequiresReason,
} from "@/lib/domain/asset-status-ui";
import { ApiClientError } from "@/lib/api/client";
import { OfficialMovementDownloadButton } from "@/components/inventory/OfficialMovementDownloadButton";

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function AssetDetailPage() {
  const params = useParams();
  const id = String(params.id ?? "");
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.assetsManage);
  const canSeeFinancials =
    hasPermission(PermissionKeys.assetsManage) ||
    hasPermission(PermissionKeys.assetsFinancialsRead) ||
    hasPermission(PermissionKeys.invoicesRead);
  const canDownloadOfficial = hasPermission(PermissionKeys.assetsRead);

  const [editOpen, setEditOpen] = useState(false);
  const [retireOpen, setRetireOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<ManualAssetStatus | "">("");
  const [statusReason, setStatusReason] = useState("");
  const [statusDate, setStatusDate] = useState("");
  const [statusError, setStatusError] = useState<string | null>(null);

  const { data: asset, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["asset", id],
    queryFn: () => fetchAsset(id),
    enabled: !!id,
  });

  const { data: holder } = useQuery({
    queryKey: ["asset", id, "holder"],
    queryFn: () => fetchAssetCurrentHolder(id),
    enabled: !!id,
  });

  const { data: history = [], isLoading: historyLoading } = useQuery({
    queryKey: ["asset", id, "history"],
    queryFn: () => fetchAssetHistory(id),
    enabled: !!id,
  });

  const editForm = useForm<UpdateAssetMetadataInput>({
    resolver: zodResolver(updateAssetMetadataSchema),
    values: asset
      ? {
          assetName: asset.assetName,
          serialNumber: asset.serialNumber ?? "",
          currentLocation: asset.currentLocation ?? "",
        }
      : undefined,
  });

  const updateMutation = useMutation({
    mutationFn: (input: UpdateAssetMetadataInput) => updateAssetMetadata(id, input),
    onSuccess: () => {
      toast.success("Asset updated");
      void queryClient.invalidateQueries({ queryKey: ["asset", id] });
      void queryClient.invalidateQueries({ queryKey: ["assets"] });
      setEditOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed");
    },
  });

  const retireMutation = useMutation({
    mutationFn: () => retireAsset(id),
    onSuccess: () => {
      toast.success("Asset retired");
      void queryClient.invalidateQueries({ queryKey: ["asset", id] });
      void queryClient.invalidateQueries({ queryKey: ["assets"] });
      setRetireOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Retire failed");
    },
  });

  const { data: statusHistory = [] } = useQuery({
    queryKey: ["asset", id, "status-history"],
    queryFn: () => fetchAssetStatusHistory(id),
    enabled: !!id,
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      changeAssetStatus(id, {
        toStatus: statusTarget as ManualAssetStatus,
        reason: statusReason,
        effectiveDate: statusDate || undefined,
      }),
    onSuccess: () => {
      toast.success(`Status changed to ${ASSET_STATUS_LABELS[statusTarget] ?? statusTarget}`);
      void queryClient.invalidateQueries({ queryKey: ["asset", id] });
      void queryClient.invalidateQueries({ queryKey: ["assets"] });
      setStatusOpen(false);
    },
    onError: (err) => {
      setStatusError(err instanceof ApiClientError ? err.message : "Status change failed");
    },
  });

  const openStatusDialog = (target: ManualAssetStatus | "") => {
    setStatusTarget(target);
    setStatusReason("");
    setStatusDate("");
    setStatusError(null);
    setStatusOpen(true);
  };

  const statusHistoryColumns: Column<AssetStatusChangeRow>[] = [
    { key: "date", header: "Effective", cell: (r) => r.effectiveDate.slice(0, 10) },
    {
      key: "change",
      header: "Change",
      cell: (r) =>
        `${ASSET_STATUS_LABELS[r.fromStatus] ?? r.fromStatus} → ${ASSET_STATUS_LABELS[r.toStatus] ?? r.toStatus}`,
    },
    { key: "reason", header: "Reason", cell: (r) => r.reason ?? "—" },
    {
      key: "by",
      header: "By",
      cell: (r) => r.changedByUser?.displayName ?? r.changedByUser?.username ?? "—",
    },
  ];

  const historyColumns: Column<AssetHistoryRow>[] = useMemo(
    () => [
      {
        key: "transactionDate",
        header: "Date",
        cell: (row) => formatDateTime(row.transactionDate),
      },
      {
        key: "transactionType",
        header: "Type",
        cell: (row) => row.transactionType.replace(/_/g, " "),
      },
      {
        key: "department",
        header: "Department",
        hideOnMobile: true,
        cell: (row) => row.receivingDepartment ?? (row.transactionType === "ISSUE" ? "—" : ""),
      },
      {
        key: "employee",
        header: "Employee",
        cell: (row) =>
          row.employee ? (
            <Link href={`/employees/${row.employee.employeeId}`} className="text-primary hover:underline">
              {row.employee.fullName}
            </Link>
          ) : (
            "—"
          ),
      },
      {
        key: "movementDocument",
        header: "Document",
        cell: (row) => {
          const doc = row.movementDocument;
          if (!doc?.documentId) return "—";
          const kind = row.transactionType === "RETURN" ? "return" : "issuance";
          return (
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
              <span className="tabular text-sm">{doc.documentNumber ?? doc.documentId}</span>
              {canDownloadOfficial ? (
                <OfficialMovementDownloadButton documentId={doc.documentId} kind={kind} />
              ) : null}
            </div>
          );
        },
      },
    ],
    [canDownloadOfficial],
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Asset" description="Loading…" />
        <Card className="h-48 animate-pulse bg-muted/30" />
      </div>
    );
  }

  if (isError || !asset) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Asset" />
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Asset not found."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  const canRetire = canManage && asset.assetStatus === "IN_STOCK";
  const statusTargets = MANUAL_ASSET_TRANSITIONS[asset.assetStatus] ?? [];
  const canChangeStatus = canManage && statusTargets.length > 0;
  const reasonRequired = statusTarget !== "" && assetTransitionRequiresReason(statusTarget);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={asset.assetName}
        description={`Asset ${asset.assetCode}`}
        breadcrumbs={[{ label: "Assets", href: "/assets" }, { label: asset.assetCode }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="md" asChild>
              <Link href="/assets">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
            </Button>
            {canManage ? (
              <Button variant="outline" size="md" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                Edit metadata
              </Button>
            ) : null}
            {canChangeStatus ? (
              <Button variant="outline" size="md" onClick={() => openStatusDialog("")} data-testid="asset-update-status">
                <RefreshCcw className="h-4 w-4" />
                Update status
              </Button>
            ) : null}
            {canChangeStatus ? (
              <Button variant="outline" size="md" onClick={() => openStatusDialog("DISPOSED")} data-testid="asset-dispose">
                Dispose off
              </Button>
            ) : null}
            {canChangeStatus ? (
              <Button variant="destructive" size="md" onClick={() => openStatusDialog("WRITTEN_OFF")} data-testid="asset-write-off">
                Write-off
              </Button>
            ) : null}
            {canRetire ? (
              <Button variant="destructive" size="md" onClick={() => setRetireOpen(true)}>
                <Archive className="h-4 w-4" />
                Retire
              </Button>
            ) : null}
          </div>
        }
      />

      <RecordOverviewCard>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold truncate">{asset.assetName}</h2>
            <p className="text-sm text-muted-foreground font-medium tabular">{asset.assetCode}</p>
          </div>
          <StatusPill
            status={assetStatusToPill(asset.assetStatus)}
            label={ASSET_STATUS_LABELS[asset.assetStatus] ?? asset.assetStatus}
            dot
          />
        </div>
      </RecordOverviewCard>

      <DetailRecordLayout
        aside={
          <SectionCard title="Current holder" description="Employee holding this asset, if issued.">
            {holder ? (
              <p className="text-sm">
                <Link
                  href={`/employees/${holder.employeeId}`}
                  className="font-medium text-primary hover:underline"
                >
                  {holder.fullName}
                </Link>
                <span className="text-muted-foreground"> · #{holder.employeeNumber}</span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Not currently issued to an employee.</p>
            )}
          </SectionCard>
        }
      >
        <SectionCard title="Register details">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailField label="Code" value={asset.assetCode} />
            <DetailField label="Category" value={asset.category?.categoryName ?? "—"} />
            <DetailField label="Serial number" value={asset.serialNumber ?? "—"} />
            <DetailField label="Location" value={asset.currentLocation ?? "—"} />
            <DetailField label="Purchase date" value={asset.purchaseDate ?? "—"} />
            {canSeeFinancials ? (
              <DetailField
                label="Purchase cost"
                value={
                  asset.purchaseCost != null && asset.purchaseCost !== ""
                    ? asset.purchaseCost
                    : "—"
                }
              />
            ) : null}
          </dl>
        </SectionCard>

        {statusHistory.length > 0 ? (
          <SectionCard title="Status changes" description="Update status, dispose off and write-off history (audited)." flush>
            <DataTable
              data={statusHistory}
              columns={statusHistoryColumns}
              getRowId={(row) => row.statusChangeId}
              empty={<p className="p-6 text-sm text-muted-foreground">No status changes.</p>}
            />
          </SectionCard>
        ) : null}

        <SectionCard title="Movement history" flush>
          <DataTable
            data={history}
            columns={historyColumns}
            getRowId={(row) => row.transactionId}
            loading={historyLoading}
            empty={<p className="p-6 text-sm text-muted-foreground">No movement history yet.</p>}
          />
        </SectionCard>
      </DetailRecordLayout>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit metadata</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((values) => updateMutation.mutate(values))}
            className="flex flex-col gap-4"
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-assetName">Asset name</Label>
              <Input id="edit-assetName" {...editForm.register("assetName")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-serial">Serial number</Label>
              <Input id="edit-serial" {...editForm.register("serialNumber")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-location">Location</Label>
              <Input id="edit-location" {...editForm.register("currentLocation")} />
            </div>
            {editForm.formState.errors.root ? (
              <p className="text-xs text-destructive">{editForm.formState.errors.root.message}</p>
            ) : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {statusTarget === "DISPOSED"
                ? "Dispose off asset"
                : statusTarget === "WRITTEN_OFF"
                  ? "Write-off asset"
                  : "Update asset status"}
            </DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!statusTarget) {
                setStatusError("Choose the new status.");
                return;
              }
              if (reasonRequired && !statusReason.trim()) {
                setStatusError("A reason is required to dispose off or write off an asset.");
                return;
              }
              setStatusError(null);
              statusMutation.mutate();
            }}
          >
            <p className="text-sm text-muted-foreground">
              {asset.assetCode} is currently <strong>{ASSET_STATUS_LABELS[asset.assetStatus] ?? asset.assetStatus}</strong>.
              Disposed and written-off assets are final and keep their full history.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="status-target">New status</Label>
              <NativeSelect
                id="status-target"
                value={statusTarget}
                onChange={(e) => setStatusTarget(e.target.value as ManualAssetStatus | "")}
              >
                <option value="">Select…</option>
                {statusTargets.map((s) => (
                  <option key={s} value={s}>
                    {ASSET_STATUS_LABELS[s] ?? s}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="status-reason">Reason{reasonRequired ? " (required)" : " (optional)"}</Label>
              <Input
                id="status-reason"
                value={statusReason}
                maxLength={2000}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder={reasonRequired ? "e.g. Beyond economical repair, committee ref…" : ""}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="status-date">Effective date (defaults to today)</Label>
              <Input id="status-date" type="date" value={statusDate} onChange={(e) => setStatusDate(e.target.value)} />
            </div>
            {statusError ? (
              <p className="text-xs text-destructive" role="alert">
                {statusError}
              </p>
            ) : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setStatusOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={reasonRequired ? "destructive" : "default"}
                loading={statusMutation.isPending}
              >
                Confirm
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={retireOpen}
        onOpenChange={setRetireOpen}
        title="Retire asset?"
        description={`${asset.assetCode} will be marked retired and removed from active stock.`}
        confirmLabel="Retire"
        destructive
        loading={retireMutation.isPending}
        onConfirm={() => retireMutation.mutate()}
      />
    </div>
  );
}
