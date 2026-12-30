"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { ManagementActions } from "@/components/common/ManagementActions";
import { ReportListExportMenu } from "@/components/data-management/ReportListExportMenu";
import { FormField } from "@/components/forms/FormField";
import {
  InventoryMovementForm,
  type InventoryKind,
  type InventoryOperation,
  type MovementLink,
} from "@/components/inventory/InventoryMovementForm";
import { InventoryMovementView } from "@/components/inventory/InventoryMovementView";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { movementEditSource } from "@/lib/domain/edit-record-sources";
import { PermissionKeys } from "@/lib/permissions";

export default function AssetIssuancePage() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission, loading } = useAuth();
  const [requestedOperation, setOperation] = useState<InventoryOperation>("issue");
  const [requestedKind, setKind] = useState<InventoryKind>("asset");
  const canIssueAsset = hasPermission(PermissionKeys.assetsIssue);
  const canReturnAsset = hasPermission(PermissionKeys.assetsReturn);
  const canMoveStock = hasPermission(PermissionKeys.assetsManage);
  const canRead = hasPermission(PermissionKeys.assetsRead);
  const canReport = hasPermission(PermissionKeys.reportsRead);
  const canIssue = canIssueAsset || canMoveStock;
  const canReturn = canReturnAsset || canMoveStock;
  const operation = requestedOperation === "issue" && !canIssue ? "return" : requestedOperation;
  const canMoveAsset = operation === "issue" ? canIssueAsset : canReturnAsset;
  const kind = canMoveAsset && (requestedKind === "asset" || !canMoveStock) ? "asset" : "stock";
  const documentId = params.get("documentId");
  const movementId = params.get("movementId");
  const stockItemId = params.get("stockItemId");
  const view: MovementLink | null = movementId && stockItemId
    ? { kind: "stock", id: movementId, stockItemId }
    : documentId
      ? { kind: "asset", id: documentId, operation: params.get("type") === "return" ? "return" : "issue" }
      : null;

  function openMovement(movement: MovementLink, edit = false) {
    const target = new URLSearchParams(movement.kind === "asset"
      ? { documentId: movement.id, type: movement.operation }
      : { stockItemId: movement.stockItemId, movementId: movement.id });
    if (edit) target.set("edit", "1");
    router.push("/asset-issuance?" + target.toString());
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Inventory Forms"
        description="Issue and return fixed assets and consumable stock."
        actionsAlignment="end"
        actions={
          <div className="flex flex-wrap gap-2">
            {view && (canIssue || canReturn) ? (
              <Button asChild><Link href="/asset-issuance">New movement</Link></Button>
            ) : null}
            {canReport ? (
              <>
                <ReportListExportMenu listKey="asset-movements" buttonLabel="Asset report" />
                <ReportListExportMenu listKey="non-asset-ledger" buttonLabel="Stock report" />
              </>
            ) : null}
            {canIssue || canReturn ? (
              <ManagementActions entity="movement" create="/asset-issuance"
                editSource={canRead ? movementEditSource({ issue: canIssueAsset, return: canReturnAsset, stock: canMoveStock }) : undefined} />
            ) : null}
          </div>
        }
      />
      {loading ? <p role="status" className="text-sm">Loading Inventory Forms…</p> : view ? (
        <InventoryMovementView key={`${view.kind}-${view.id}-${params.get("edit") ?? "view"}`} link={view}
          editing={params.get("edit") === "1"} onEdit={() => openMovement(view, true)}
          onSaved={() => openMovement(view)} onDeleted={() => router.push("/asset-issuance")} />
      ) : canIssue || canReturn ? (
        <Tabs value={operation} onValueChange={(value) => setOperation(value as InventoryOperation)}>
          <TabsList aria-label="Movement type">
            {canIssue ? <TabsTrigger value="issue" aria-label="Issue assets">Issuance</TabsTrigger> : null}
            {canReturn ? <TabsTrigger value="return" aria-label="Return assets">Return</TabsTrigger> : null}
          </TabsList>
          <TabsContent value={operation} className="mt-4 flex flex-col gap-4">
            {canMoveAsset && canMoveStock ? (
              <FormField label="Inventory type" htmlFor="inventory-kind" className="max-w-xs">
                <NativeSelect id="inventory-kind" value={kind} onChange={(event) => setKind(event.target.value as InventoryKind)}>
                  <option value="asset">Fixed assets</option>
                  <option value="stock">Consumable stock</option>
                </NativeSelect>
              </FormField>
            ) : null}
            <InventoryMovementForm
              key={operation + "-" + kind}
              operation={operation}
              kind={kind}
              initialEmployeeSearch={params.get("employee")?.trim() ?? ""}
              onSaved={canRead ? openMovement : () => router.refresh()}
            />
          </TabsContent>
        </Tabs>
      ) : <Card className="p-4 text-sm">Your account does not have permission to post movements.</Card>}
    </div>
  );
}
