import { apiDelete, apiFetchBinary, apiGet, apiGetPage, apiPatch, apiPost, saveBlobAsFile } from "./client";
import type { IssueAssetsInput, ReturnAssetsInput } from "@/lib/validators/asset-movement";
import type { Asset } from "./assets";
import { toQueryString } from "./query-string";

export type MovementDocumentLine = {
  assetId: string;
  asset?: Pick<Asset, "assetId" | "assetCode" | "assetName" | "currentLocation" |
    "itemDescription" | "linkedPoNumber" | "purchaseOrderConflict">;
  transaction?: { conditionNotes: string | null };
};

export type MovementDocument = {
  documentId: string;
  documentType: string;
  deleteRestriction: string | null;
  referenceNumber: string | null;
  occurredAt: string;
  employeeId: string;
  receivingDepartment?: string | null;
  location?: string | null;
  employee?: {
    employeeId: string;
    fullName: string;
    employeeNumber: string;
    department?: string | null;
    designation?: string | null;
  } | null;
  processedByUser?: { displayName: string } | null;
  lines: MovementDocumentLine[];
};

export type OfficialMovementKind = "issuance" | "return";

function toMovementBody(input: IssueAssetsInput | ReturnAssetsInput) {
  const receivingDepartment =
    "receivingDepartment" in input ? input.receivingDepartment : undefined;
  return {
    employeeId: input.employeeId,
    ...(receivingDepartment ? { receivingDepartment } : {}),
    referenceNumber: input.referenceNumber || undefined,
    location: input.location || undefined,
    occurredAt: input.occurredAt || undefined,
    idempotencyKey: input.idempotencyKey,
    assets: input.assets.map((a) => ({
      assetId: a.assetId,
      conditionNotes: a.conditionNotes || undefined,
    })),
  };
}

export function issueAssets(input: IssueAssetsInput) {
  return apiPost<MovementDocument>("/asset-issuances", toMovementBody(input));
}

export function returnAssets(input: ReturnAssetsInput) {
  return apiPost<MovementDocument>("/asset-returns", toMovementBody(input));
}

export function fetchIssuanceDocument(documentId: string) {
  return apiGet<MovementDocument>(`/asset-issuances/${documentId}`);
}

export function fetchReturnDocument(documentId: string) {
  return apiGet<MovementDocument>(`/asset-returns/${documentId}`);
}

type AssetFormSummary = Pick<MovementDocument, "documentId" | "referenceNumber" | "occurredAt" | "employee">;

function movementPath(operation: "issue" | "return") {
  return operation === "return" ? "/asset-returns" : "/asset-issuances";
}

export function fetchAssetForms(operation: "issue" | "return", search: string, page: number, pageSize: number) {
  return apiGetPage<AssetFormSummary>(`${movementPath(operation)}${toQueryString({ search, page, pageSize })}`);
}

export function updateAssetForm(operation: "issue" | "return", id: string, input: {
  location?: string | null;
  referenceNumber?: string | null;
  receivingDepartment?: string;
  conditions?: { assetId: string; conditionNotes: string | null }[];
}) {
  return apiPatch<unknown>(`${movementPath(operation)}/${id}`, input);
}

export function deleteAssetForm(operation: "issue" | "return", id: string) {
  return apiDelete<unknown>(`${movementPath(operation)}/${id}`);
}

function officialXlsxPath(documentId: string, kind: OfficialMovementKind): string {
  return kind === "issuance"
    ? `/asset-issuances/${documentId}/official-xlsx`
    : `/asset-returns/${documentId}/official-xlsx`;
}

function fileNameFromDisposition(headers: Headers, fallback: string): string {
  const cd = headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(cd);
  return match?.[1] ?? fallback;
}

export async function downloadOfficialMovementXlsx(
  documentId: string,
  kind: OfficialMovementKind,
): Promise<{ blob: Blob; fileName: string }> {
  const path = officialXlsxPath(documentId, kind);
  const { blob, headers } = await apiFetchBinary(path);
  const fileName = fileNameFromDisposition(headers, `ITDMS-${kind}-${documentId}.xlsx`);
  return { blob, fileName };
}

export async function saveOfficialMovementXlsx(documentId: string, kind: OfficialMovementKind) {
  const { blob, fileName } = await downloadOfficialMovementXlsx(documentId, kind);
  saveBlobAsFile(blob, fileName);
}
