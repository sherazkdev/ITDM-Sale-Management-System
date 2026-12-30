import type { EditRecord, EditRecordSource } from "@/components/common/EditRecordPicker";
import type { PaginatedResult } from "@/lib/api/client";
import { fetchAssetCategories, type AssetCategory } from "@/lib/api/asset-categories";
import { fetchAssetForms } from "@/lib/api/asset-movements";
import { fetchAssets } from "@/lib/api/assets";
import { fetchComplaints } from "@/lib/api/complaints";
import { complaintStatuses } from "@/lib/domain/complaint";
import { fetchContracts } from "@/lib/api/contracts";
import { fetchDepartments, type Department } from "@/lib/api/departments";
import { fetchEmployees } from "@/lib/api/employees";
import { fetchInvoices } from "@/lib/api/invoices";
import { fetchMaintenanceRecords } from "@/lib/api/maintenance";
import { fetchNonAssetStockItems, fetchStockForms } from "@/lib/api/non-asset-stock";
import { fetchPurchaseOrders } from "@/lib/api/purchase-orders";
import { fetchSoftwareLicenses } from "@/lib/api/software-licenses";
import { fetchVendors } from "@/lib/api/vendors";
import { isPoComposableStatus } from "@/lib/domain/purchase-order-ui";

const pageSize = 20;

export function editRecordPage<T>(result: PaginatedResult<T>, map: (row: T) => EditRecord) {
  return { rows: result.data.map(map), total: result.meta.total, pageSize: result.meta.pageSize };
}

export const employeeEditSource: EditRecordSource = {
  key: "employee",
  collectionLabel: "employees",
  searchPlaceholder: "search by employee name or employee ID…",
  load: async (search, page) => editRecordPage(await fetchEmployees({ search, page, searchBy: "nameOrId" }), (row) => ({
    id: row.employeeId, name: row.fullName, identifier: row.employeeNumber,
    details: [row.department, row.designation].filter(Boolean).join(" · "),
    edit: row.isActive ? `/employees/${row.employeeId}?edit=1` : undefined,
    unavailable: row.isActive ? undefined : "Inactive employee",
  })),
};

export function movementEditSource(permissions: { issue: boolean; return: boolean; stock: boolean }): EditRecordSource {
  const options = [
    ...(permissions.issue ? [{ value: "issue", label: "Fixed asset issuances" }] : []),
    ...(permissions.return ? [{ value: "return", label: "Fixed asset returns" }] : []),
    ...(permissions.stock ? [{ value: "stock", label: "Consumable issues and returns" }] : []),
  ];
  return {
    key: "inventory-forms",
    collectionLabel: "movements",
    searchPlaceholder: "Search by form, employee, item or reference",
    options,
    async load(search, page, kind) {
      if (kind === "stock") {
        return editRecordPage(await fetchStockForms(search, page, pageSize), (row) => ({
          id: row.movementId,
          name: row.stockItem.itemName,
          identifier: row.referenceReason || `#${row.movementId}`,
          details: [row.movementType === "RETURN" ? "Return" : "Issuance", row.stockItem.stockCode, row.employee?.fullName].filter(Boolean).join(" · "),
          edit: `/asset-issuance?stockItemId=${row.stockItemId}&movementId=${row.movementId}&edit=1`,
        }));
      }
      const operation = kind === "return" ? "return" : "issue";
      return editRecordPage(await fetchAssetForms(operation, search, page, pageSize), (row) => ({
        id: row.documentId, name: row.employee?.fullName ?? (operation === "return" ? "Asset return" : "Asset issuance"),
        identifier: row.referenceNumber || `#${row.documentId}`,
        details: [row.employee?.employeeNumber, row.occurredAt.slice(0, 10)].filter(Boolean).join(" · "),
        edit: `/asset-issuance?documentId=${row.documentId}&type=${operation}&edit=1`,
      }));
    },
  };
}

export const inventoryEditSource: EditRecordSource = {
  key: "inventory",
  collectionLabel: "inventory items",
  options: [{ value: "assets", label: "Fixed assets" }, { value: "non_asset", label: "Consumables" }],
  async load(search, page, kind) {
    if (kind === "non_asset") {
      return editRecordPage(await fetchNonAssetStockItems({ search, page, pageSize }), (row) => ({
        id: row.stockItemId, name: row.itemName, identifier: row.stockCode,
        details: row.itemIdentifier ?? undefined, edit: `/assets/non-asset/${row.stockItemId}?edit=1`,
      }));
    }
    return editRecordPage(await fetchAssets({ search, page, pageSize }), (row) => ({
      id: row.assetId, name: row.assetName, identifier: row.assetCode,
      details: row.serialNumber ?? undefined, edit: `/assets/${row.assetId}?edit=1`,
    }));
  },
};

export function orderEditSource(orderType: "PO" | "LVO" | "REVIEW"): EditRecordSource {
  const base = orderType === "LVO" ? "/low-value-orders" : "/purchase-orders";
  return {
    key: `order-${orderType}`,
    collectionLabel: orderType === "LVO" ? "low value orders" : "purchase orders",
    load: async (search, page) => editRecordPage(await fetchPurchaseOrders({ search, page, pageSize, orderType }), (row) => ({
      id: row.purchaseOrderId, name: row.vendor?.vendorName ?? row.poNumber, identifier: row.poNumber,
      edit: isPoComposableStatus(row.status) ? `${base}/${row.purchaseOrderId}/edit` : undefined,
      unavailable: isPoComposableStatus(row.status) ? undefined : "Order cannot be edited in its current state",
    })),
  };
}

export const contractEditSource: EditRecordSource = {
  key: "contract",
  collectionLabel: "contracts",
  load: async (search, page) => editRecordPage(await fetchContracts({ search, page, pageSize }), (row) => ({
    id: row.contractId, name: row.contractNumber, details: row.vendor?.vendorName,
    edit: `/contracts/${row.contractId}?edit=1`,
  })),
};

export function invoiceEditSource(canManage: boolean): EditRecordSource {
  return {
    key: "draft-invoice",
    collectionLabel: "invoices",
    load: async (search, page) => editRecordPage(await fetchInvoices({ search, page, pageSize }), (row) => ({
      id: row.invoiceId, name: row.invoiceNumber, details: row.accounting?.orderReference ?? undefined,
      edit: row.draftRestriction ? undefined : `/invoices/${row.invoiceId}${canManage ? "/edit" : "#draft-correction"}`,
      unavailable: row.draftRestriction ?? undefined,
    })),
  };
}

export const vendorEditSource: EditRecordSource = {
  key: "vendor",
  collectionLabel: "vendors",
  load: async (search, page) => editRecordPage(await fetchVendors({ search, page, pageSize }), (row) => ({
    id: row.vendorId, name: row.vendorName, identifier: row.supplierCode ?? row.registrationNumber ?? row.vendorId,
    edit: row.isActive ? `/vendors/${row.vendorId}?edit=1` : undefined,
    unavailable: row.isActive ? undefined : "Inactive vendor",
  })),
};

export const licenseEditSource: EditRecordSource = {
  key: "license",
  collectionLabel: "licenses",
  load: async (search, page) => editRecordPage(await fetchSoftwareLicenses({ search, page, pageSize }), (row) => ({
    id: row.licenseId, name: row.softwareName, identifier: row.licenseId, edit: `/software-licenses/${row.licenseId}?edit=1`,
  })),
};

export const complaintEditSource: EditRecordSource = {
  key: "complaints",
  collectionLabel: "complaints",
  searchPlaceholder: "search by complaint number, type or requester…",
  load: async (search, page) => editRecordPage(await fetchComplaints({ search, page, pageSize }), (row) => ({
    id: row.complaintId, name: row.complaintNumber, identifier: row.complaintType,
    details: `${row.requester.fullName} · ${complaintStatuses[row.status]}`,
    edit: `/support/${row.complaintId}/edit`,
  })),
};

export const maintenanceEditSource: EditRecordSource = {
  key: "maintenance",
  collectionLabel: "maintenance requests",
  load: async (search, page) => editRecordPage(await fetchMaintenanceRecords({ search, page, pageSize }), (row) => {
    const closed = row.status === "COMPLETED" || row.status === "CANCELLED";
    return { id: row.maintenanceId, name: row.maintenanceType, identifier: row.maintenanceId,
      details: row.asset?.assetCode, edit: closed ? undefined : `/maintenance/${row.maintenanceId}?edit=1`,
      unavailable: closed ? "Maintenance record is closed" : undefined };
  }),
};

export function departmentEditSource(openEdit: (record: Department) => void): EditRecordSource {
  return {
    key: "department",
    collectionLabel: "departments",
    load: async (search, page) => editRecordPage(await fetchDepartments({ search, page, pageSize }), (row) => ({
      id: row.departmentId, name: row.departmentName, identifier: row.departmentCode, edit: () => openEdit(row),
    })),
  };
}

export function assetCategoryEditSource(openEdit: (record: AssetCategory) => void): EditRecordSource {
  return {
    key: "asset-category",
    collectionLabel: "categories",
    async load(search, page) {
      const rows = (await fetchAssetCategories()).filter((row) =>
        row.categoryName.toLowerCase().includes(search.toLowerCase()) || row.categoryId === search);
      return { total: rows.length, pageSize, rows: rows.slice((page - 1) * pageSize, page * pageSize).map((row) => ({
        id: row.categoryId, name: row.categoryName, identifier: row.categoryId, edit: () => openEdit(row),
      })) };
    },
  };
}
