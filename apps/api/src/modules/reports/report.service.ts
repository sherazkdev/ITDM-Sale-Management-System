import type { AuditService } from "../../shared/audit/audit.service.js";
import { budgetDisplayTotals, computeBudgetUsdMetrics } from "../../shared/domain/budget-metrics.js";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  csvFromRows,
  NON_OFFICIAL_DISCLAIMER,
  parseExportFormat,
  type ExportFormat,
} from "../../shared/export/tabular-export.js";
import { buildTabularPdf } from "../../shared/export/tabular-pdf.js";
import { buildTabularXlsx } from "../../shared/export/tabular-xlsx.js";
import { sanitizeAuditMetadataForExport } from "../../shared/export/audit-metadata-sanitize.js";
import { assetInventoryRelations, withInventoryDetails } from "../assets/asset-inventory-details.js";
import { inventoryIdentifierLabel } from "../../shared/domain/inventory-identifier.js";
import { formatEmployeeCnic } from "../../shared/domain/employee-cnic.js";
import { contractTiming } from "../../shared/domain/contract-dates.js";
import { summarizeContractFinancials } from "../../shared/domain/contract-financials.js";
import { invoiceAccounting, invoiceFilters, invoiceOrderRelations, invoiceTotals, invoiceWorkflowStatus } from "../invoices/invoice-record.js";
import { sumDecimals } from "../../shared/money/decimal-math.js";
import { contractRelations } from "../contracts/contract.repository.js";

import { complaintLocations, complaintStatuses } from "../../shared/domain/complaint.js";
import { complaintProgressRelation, complaintRelations, complaintSearch } from "../support/complaint.repository.js";

const inventoryDetailHeaders = [
  "itemsType", "inventoryCategory", "subcategory", "makeBrand", "model",
  "itemIdentifier", "description", "poNumber", "purchaseOrderConflict", "purchaseDate",
];

type ReportAsset = Prisma.AssetGetPayload<{ include: typeof assetInventoryRelations }> & {
  category: { categoryName: string } | null;
};

function assetDetailCells(asset: ReportAsset, includeFinancials: boolean) {
  const { linkedPoNumber, itemDescription, purchaseOrderConflict } = withInventoryDetails(asset);
  return [
    asset.itemType ?? "", "Fixed Asset", asset.category?.categoryName ?? "", asset.make ?? "",
    asset.model ?? "", asset.serialNumber ?? "", itemDescription ?? "", linkedPoNumber ?? "",
    purchaseOrderConflict ? "yes" : "", asset.purchaseDate?.toISOString().slice(0, 10) ?? "",
    ...(includeFinancials ? [asset.purchaseCost?.toString() ?? ""] : []),
    inventoryIdentifierLabel(asset.category?.categoryName),
  ];
}

export class ReportService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  parseFormat(raw: string): ExportFormat {
    return parseExportFormat(raw);
  }

  async inventory(format: ExportFormat, includeFinancials = false) {
    const [assets, nonAssets] = await Promise.all([
      this.prisma.asset.findMany({
        include: {
          category: true,
          ...assetInventoryRelations,
          currentAssignee: { select: { fullName: true } },
        },
        orderBy: { assetCode: "asc" },
        take: 5000,
      }),
      this.prisma.nonAssetStockItem.findMany({
        include: { category: true, purchaseOrder: { select: { poNumber: true } } },
        orderBy: { stockCode: "asc" },
        take: 5000,
      }),
    ]);
    const header = [
      "itemClass",
      "code",
      "name",
      "category",
      "quantityOrStatus",
      "unitOrAssignee",
      "location",
      ...inventoryDetailHeaders,
      ...(includeFinancials ? ["itemValue"] : []),
      "identifierType",
    ];
    const assetRows = assets.map((a) => [
      "ASSET",
      a.assetCode,
      a.assetName,
      a.category?.categoryName ?? "",
      a.assetStatus,
      a.currentAssignee?.fullName ?? "",
      a.currentLocation ?? "",
      ...assetDetailCells(a, includeFinancials),
    ]);
    const nonAssetRows = nonAssets.map((n) => [
      "NON_ASSET",
      n.stockCode,
      n.itemName,
      n.category?.categoryName ?? "",
      String(n.quantityAvailable),
      n.unitOfMeasure,
      n.currentLocation ?? "",
      n.itemType ?? "",
      "Consumable Items",
      n.category?.categoryName ?? "",
      n.make ?? "",
      n.model ?? "",
      n.itemIdentifier ?? "",
      n.notes ?? "",
      n.purchaseOrder?.poNumber ?? "",
      "",
      n.purchaseDate?.toISOString().slice(0, 10) ?? "",
      ...(includeFinancials ? [n.purchaseCost?.toString() ?? ""] : []),
      inventoryIdentifierLabel(n.category?.categoryName),
    ]);
    return this.formatTabular("inventory", header, [...assetRows, ...nonAssetRows], format, true, true);
  }

  async nonAssetStockLedger(format: ExportFormat) {
    const items = await this.prisma.nonAssetStockItem.findMany({
      include: {
        purchaseOrder: { select: { poNumber: true } },
        movements: {
          where: { voidedAt: null },
          include: {
            employee: {
              select: {
                employeeNumber: true,
                fullName: true,
                department: true,
                designation: true,
              },
            },
            performedByUser: { select: { displayName: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { stockCode: "asc" },
      take: 5000,
    });

    const header = [
      "stockCode",
      "itemName",
      "unit",
      "registeredReceivedQty",
      "availableQty",
      "movementType",
      "movementQty",
      "qtyBefore",
      "qtyAfter",
      "movementAt",
      "employeeNumber",
      "employeeName",
      "department",
      "referenceReason",
      "designation",
      "itemDescription",
      "location",
      "conditionNotes",
      "issuedBy",
      "receivedBy",
      "poNumber",
    ];

    const rows: string[][] = [];
    for (const item of items) {
      const registered = String(item.quantityOnHand);
      const available = String(item.quantityAvailable);
      if (item.movements.length === 0) {
        rows.push([
          item.stockCode,
          item.itemName,
          item.unitOfMeasure,
          registered,
          available,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          item.notes ?? "",
          item.currentLocation ?? "",
          "",
          "",
          "",
          item.purchaseOrder?.poNumber ?? "",
        ]);
        continue;
      }
      for (const m of item.movements) {
        const operator = m.performedByUser?.displayName ?? "";
        const recipient = m.employee?.fullName ?? m.department ?? "";
        rows.push([
          item.stockCode,
          item.itemName,
          item.unitOfMeasure,
          registered,
          available,
          m.movementType,
          String(m.quantity),
          m.quantityBefore != null ? String(m.quantityBefore) : "",
          m.quantityAfter != null ? String(m.quantityAfter) : "",
          m.createdAt.toISOString(),
          m.employee?.employeeNumber ?? "",
          m.employee?.fullName ?? "",
          m.department ?? m.employee?.department ?? "",
          m.referenceReason ?? "",
          m.employee?.designation ?? "",
          item.notes ?? "",
          m.location ?? item.currentLocation ?? "",
          m.conditionNotes ?? "",
          m.movementType === "ISSUE" ? operator : m.movementType === "RETURN" ? recipient : "",
          m.movementType === "ISSUE" ? recipient : m.movementType === "RETURN" ? operator : "",
          item.purchaseOrder?.poNumber ?? "",
        ]);
      }
    }
    return this.formatTabular("non-asset-stock-ledger", header, rows, format, true, true);
  }

  async assetRegister(format: ExportFormat, includeFinancials = false) {
    const assets = await this.prisma.asset.findMany({
      include: {
        category: true,
        ...assetInventoryRelations,
        currentAssignee: { select: { fullName: true } },
      },
      orderBy: { assetCode: "asc" },
      take: 5000,
    });
    const header = [
      "assetCode", "assetName", "status", "category", "assignee", "location",
      ...inventoryDetailHeaders,
      ...(includeFinancials ? ["itemValue"] : []),
      "identifierType",
    ];
    const rows = assets.map((a) => [
      a.assetCode,
      a.assetName,
      a.assetStatus,
      a.category?.categoryName ?? "",
      a.currentAssignee?.fullName ?? "",
      a.currentLocation ?? "",
      ...assetDetailCells(a, includeFinancials),
    ]);
    return this.formatTabular("asset-register", header, rows, format, true, true);
  }

  async budgetUtilization(financialYearId: bigint | undefined, format: ExportFormat) {
    const allocations = await this.prisma.budgetAllocation.findMany({
      where: financialYearId ? { financialYearId } : undefined,
      include: { budgetTransactions: true, financialYear: true },
    });
    const header = [
      "year",
      "category",
      "allocatedUsd",
      "utilizedUsd",
      "actualUsd",
      "remainingUsd",
      "budgetHead", "totalBudgetPkr", "totalBudgetPln", "allocateFor",
    ];
    const rows = allocations.map((a) => {
      const metrics = computeBudgetUsdMetrics({
        allocatedAmount: a.allocatedAmount,
        currency: a.currency,
        transactions: a.budgetTransactions,
      });
      const allocatedUsd =
        metrics.allocatedUsd !== null ? metrics.allocatedUsd.toString() : "PROVISIONAL_NON_USD_ALLOC";
      const remaining =
        metrics.remainingUsd !== null ? metrics.remainingUsd.toString() : "PROVISIONAL";
      const totals = budgetDisplayTotals(a);
      return [
        a.financialYear.yearName,
        a.budgetCategory,
        allocatedUsd,
        metrics.utilizedUsd.toString(),
        metrics.actualUsd.toString(),
        remaining,
        a.budgetHead ?? "", totals.totalBudgetPkr ?? "", totals.totalBudgetPln ?? "", a.allocateFor ?? "",
      ];
    });
    return this.formatTabular("budget-utilization", header, rows, format, true);
  }

  async purchaseOrders(format: ExportFormat, filters?: {
    status?: string; orderType?: string; includeLines?: boolean; search?: string;
  }) {
    const search = filters?.includeLines ? filters.search : undefined;
    const pos = await this.prisma.purchaseOrder.findMany({
      where: {
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.orderType ? { orderType: filters.orderType === "REVIEW" ? null : filters.orderType } : {}),
        ...(search ? {
          OR: [
            { poNumber: { contains: search, mode: "insensitive" } },
            { vendor: { vendorName: { contains: search, mode: "insensitive" } } },
          ],
        } : {}),
      },
      include: {
        vendor: true,
        requisitioner: filters?.includeLines ? { select: { employeeNumber: true, fullName: true } } : false,
        lines: filters?.includeLines ? { orderBy: { lineNumber: "asc" } } : false,
      },
      orderBy: { poNumber: "asc" },
    });
    const header = ["poNumber", "vendor", "orderType", "status", "totalAmount", "currency", "validUntil"];
    const rows = pos.map((p) => [
      p.poNumber,
      p.vendor.vendorName,
      p.orderType ?? "Legacy - review",
      p.status,
      String(p.totalAmount),
      p.currency,
      p.validUntil ? p.validUntil.toISOString().slice(0, 10) : "",
    ]);
    if (filters?.includeLines) {
      const detailHeader = [
        ...header, "prNumber", "orderDate", "expenseType", "plant", "requisitioner",
        "glAccountOrCostCenter", "orderNetwork", "approvedBy",
        "lineNumber", "materialOrService", "description", "quantity", "unitOfMeasure", "unitPrice", "lineTotal",
      ];
      const detailRows = pos.flatMap((p, index) => {
        const order = [
          ...rows[index]!, p.prNumber ?? "", p.poDate.toISOString().slice(0, 10), p.expenseType ?? "",
          p.plant ?? "", p.requisitioner ? `${p.requisitioner.fullName} (${p.requisitioner.employeeNumber})` : "",
          p.glAccountOrCostCenter ?? "", p.orderNetwork ?? "", p.approvedBy ?? "",
        ];
        return p.lines.length ? p.lines.map((line) => [
          ...order, String(line.lineNumber), line.lineType, line.description, line.quantity.toString(),
          line.unitOfMeasure ?? "", line.unitPrice.toString(), line.lineSubtotal.toString(),
        ]) : [[...order, "", "", "", "", "", "", ""]];
      });
      return this.formatTabular("purchase-order-lines", detailHeader, detailRows, format, true);
    }
    return this.formatTabular("purchase-orders", header, rows, format);
  }

  async contracts(format: ExportFormat, includeFinancials = false) {
    const contracts = await this.prisma.contract.findMany({
      include: {
        ...contractRelations,
        purchaseOrders: {
          ...(includeFinancials ? {} : { where: { purchaseOrderId: { in: [] } } }),
          select: { invoices: { include: { payments: { select: { amount: true } } } } },
        },
      },
      orderBy: { contractNumber: "asc" },
    });
    const header = [
      "contractNumber", "vendor", "expiryDate", "contractValue", "currency", "contractDate",
      "durationDays", "remainingDays", "plant", "budgetHead", "accountAssignmentCategory", "departmentName", "endUserName",
      ...(includeFinancials ? ["remainingValue", "totalPaidValue"] : []),
    ];
    const rows = contracts.map((c) => {
      const timing = contractTiming(c.startDate, c.expiryDate);
      const row = [
        c.contractNumber, c.vendor.vendorName, c.expiryDate.toISOString().slice(0, 10),
        c.contractValue?.toFixed(2) ?? "", c.currency ?? "", c.startDate.toISOString().slice(0, 10),
        String(timing.durationDays), String(timing.remainingDays), c.plant ?? "", c.budgetHead ?? "",
        c.accountAssignmentCategory ?? "", c.department?.departmentName ?? "", c.endUser?.fullName ?? "",
      ];
      if (includeFinancials) {
        const summary = summarizeContractFinancials({
          contractValue: c.contractValue, contractCurrency: c.currency,
          invoices: c.purchaseOrders.flatMap((po) => po.invoices),
        });
        const paidByCurrency = summary.byCurrency.filter((bucket) => bucket.postedInvoiceCount > 0)
          .map((bucket) => `${bucket.currency} ${bucket.paid}`).join(" / ");
        row.push(
          summary.mixedCurrency ? "Unavailable — mixed currencies"
            : summary.remainingValue ?? "Unavailable",
          summary.mixedCurrency || !summary.contractCurrency ? paidByCurrency || "Unavailable" : summary.paid ?? "",
        );
      }
      return row;
    });
    return this.formatTabular("contracts", header, rows, format, true);
  }

  async invoices(format: ExportFormat, filters?: { search?: string; paymentStatus?: string }) {
    const invoices = await this.prisma.invoice.findMany({
      where: invoiceFilters(filters?.search, filters?.paymentStatus),
      include: { purchaseOrder: { include: invoiceOrderRelations }, payments: true },
      orderBy: { invoiceNumber: "asc" },
    });
    const header = [
      "invoiceNumber", "poNumber", "currency", "invoiceAmount", "postedAt", "commitmentAmountUsd",
      "actualPaidUsd", "paymentStatus", "outstandingInInvoiceCurrency",
      "invoiceDate", "orderReference", "totalValue", "remainingValue", "totalPaidValue", "plant",
      "accountAssignmentCategory", "glAccountOrCostCenter", "orderNetwork", "invoiceStatus", "remarks",
    ];
    const rows = invoices.map((inv) => {
      const totals = invoiceTotals(inv, inv.payments);
      const accounting = invoiceAccounting(inv);
      const remaining = totals.outstanding?.toString() ?? "";
      return [
        inv.invoiceNumber,
        inv.purchaseOrder?.poNumber ?? "",
        inv.currency.trim(),
        inv.invoiceAmount.toString(),
        inv.postedAt?.toISOString() ?? "",
        inv.commitmentAmountUsd?.toString() ?? (inv.postedAt ? "PROVISIONAL_COMMITMENT_USD" : ""),
        inv.postedAt || inv.payments.length ? sumDecimals(inv.payments.map((p) => p.amountUsd)).toString() : "",
        inv.paymentStatus,
        remaining,
        inv.invoiceDate.toISOString().slice(0, 10),
        accounting.orderReference ?? "",
        totals.totalValue.toString(),
        remaining,
        totals.paidTotal?.toString() ?? "",
        accounting.plant ?? "",
        accounting.accountAssignmentCategory ?? "",
        accounting.glAccountOrCostCenter ?? "",
        accounting.orderNetwork ?? "",
        invoiceWorkflowStatus(inv.onHold, totals),
        inv.remarks ?? "",
      ];
    });
    return this.formatTabular("invoices", header, rows, format, true, true);
  }

  /** Operational issuance/return lines (non-official layout — D12). */
  async assetMovements(format: ExportFormat) {
    const lines = await this.prisma.assetMovementDocumentLine.findMany({
      where: { document: { voidedAt: null } },
      include: {
        document: {
          include: {
            employee: { select: { employeeNumber: true, fullName: true, department: true, designation: true } },
            processedByUser: { select: { displayName: true } },
          },
        },
        asset: { include: assetInventoryRelations },
        transaction: { select: { conditionNotes: true } },
      },
      orderBy: [{ document: { occurredAt: "desc" } }, { documentLineId: "asc" }],
      take: 10000,
    });
    const header = [
      "documentType",
      "referenceNumber",
      "occurredAt",
      "employee",
      "receivingDepartment",
      "assetCode",
      "assetName",
      "employeeNumber",
      "department",
      "designation",
      "location",
      "itemDescription",
      "poNumber",
      "purchaseOrderConflict",
      "conditionNotes",
      "issuedBy",
      "receivedBy",
    ];
    const rows: string[][] = lines.map(({ document, asset, transaction }) => {
      const item = withInventoryDetails(asset);
      const employee = document.employee;
      const operator = document.processedByUser?.displayName ?? "";
      const isReturn = document.documentType === "RETURN";
      return [
        document.documentType,
        document.referenceNumber ?? "",
        document.occurredAt.toISOString(),
        employee?.fullName ?? "",
        document.receivingDepartment ?? "",
        item.assetCode,
        item.assetName,
        employee?.employeeNumber ?? "",
        document.receivingDepartment ?? employee?.department ?? "",
        employee?.designation ?? "",
        document.location ?? item.currentLocation ?? "",
        item.itemDescription ?? "",
        item.linkedPoNumber ?? "",
        item.purchaseOrderConflict ? "yes" : "",
        transaction?.conditionNotes ?? "",
        isReturn ? employee?.fullName ?? "" : operator,
        isReturn ? operator : employee?.fullName ?? "",
      ];
    });
    return this.formatTabular("asset-movements", header, rows, format, true, true);
  }

  async complaints(format: ExportFormat, includeContact: boolean, search: string) {
    const complaints = await this.prisma.supportComplaint.findMany({
      where: complaintSearch(search),
      take: 5000,
      include: { ...complaintRelations(includeContact), progress: complaintProgressRelation },
      orderBy: [{ complaintDate: "desc" }, { complaintId: "desc" }],
    });
    const header = [
      "Complain Number", "Complain Date", "Request By",
      ...(includeContact ? ["Contact Number"] : []),
      "Location", "Department", "Complain Type", "Job Assigned To", "Status",
      "Solved On", "Solution Detail", "Daily Progress",
    ];
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const name = (employee: { fullName: string; employeeNumber: string }) =>
      `${employee.fullName} (${employee.employeeNumber})`;
    const rows = complaints.map((complaint) => [
      complaint.complaintNumber,
      date(complaint.complaintDate),
      name(complaint.requester),
      ...(includeContact ? [complaint.requester.officialPhone || complaint.requester.contactNumber || ""] : []),
      complaintLocations[complaint.location],
      complaint.department?.departmentName ?? "",
      complaint.complaintType,
      name(complaint.assignee),
      complaintStatuses[complaint.status],
      complaint.solvedOn ? date(complaint.solvedOn) : "",
      complaint.solutionDetail ?? "",
      complaint.progress.map((entry) => `${date(entry.progressDate)}: ${entry.details}`).join("\n"),
    ]);
    return this.formatTabular("complaints", header, rows, format, true, true);
  }

  async maintenance(
    format: ExportFormat,
    filters?: { status?: string; assetId?: bigint },
  ) {
    const where: Prisma.MaintenanceRecordWhereInput = {
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.assetId ? { assetId: filters.assetId } : {}),
    };
    const rowsData = await this.prisma.maintenanceRecord.findMany({
      where,
      orderBy: { requestDate: "desc" },
      include: { asset: true, vendor: true, contract: true },
    });
    const header = [
      "maintenanceType",
      "status",
      "requestDate",
      "completionDate",
      "cost",
      "assetCode",
      "vendorName",
      "contractNumber",
      "remarks",
    ];
    const rows = rowsData.map((r) => [
      r.maintenanceType,
      r.status,
      r.requestDate.toISOString().slice(0, 10),
      r.completionDate ? r.completionDate.toISOString().slice(0, 10) : "",
      r.cost != null ? String(r.cost) : "",
      r.asset?.assetCode ?? "",
      r.vendor?.vendorName ?? "",
      r.contract?.contractNumber ?? "",
      r.remarks ?? "",
    ]);
    return this.formatTabular("maintenance", header, rows, format);
  }

  async softwareLicenses(format: ExportFormat, filters?: { expiringBefore?: string }) {
    const where: Prisma.SoftwareLicenseWhereInput = filters?.expiringBefore
      ? { expiryDate: { lte: new Date(`${filters.expiringBefore}T00:00:00.000Z`) } }
      : {};
    const licenses = await this.prisma.softwareLicense.findMany({
      where,
      orderBy: { expiryDate: "asc" },
      include: { vendor: true, purchaseOrder: true },
    });
    const header = [
      "softwareName",
      "status",
      "startDate",
      "expiryDate",
      "licenseQuantity",
      "renewalCost",
      "vendor",
      "poNumber",
    ];
    const rows = licenses.map((l) => [
      l.softwareName,
      l.status,
      l.startDate.toISOString().slice(0, 10),
      l.expiryDate.toISOString().slice(0, 10),
      String(l.licenseQuantity),
      l.renewalCost != null ? String(l.renewalCost) : "",
      l.vendor?.vendorName ?? "",
      l.purchaseOrder?.poNumber ?? "",
    ]);
    return this.formatTabular("software-licenses", header, rows, format);
  }

  /** Metadata register only — file bytes are never included in tabular exports. */
  async documentMetadata(format: ExportFormat) {
    const docs = await this.prisma.storedDocument.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        link: true,
        uploadedBy: { select: { username: true, displayName: true } },
      },
    });
    const header = [
      "originalFileName",
      "mimeType",
      "sizeBytes",
      "sha256",
      "createdAt",
      "uploadedBy",
      "ownerType",
      "ownerId",
    ];
    const rows = docs.map((d) => [
      d.originalFileName,
      d.mimeType,
      String(d.sizeBytes),
      d.sha256,
      d.createdAt.toISOString(),
      d.uploadedBy?.displayName ?? d.uploadedBy?.username ?? "",
      d.link?.ownerType ?? "",
      d.link?.ownerId ?? "",
    ]);
    return this.formatTabular("document-metadata", header, rows, format);
  }

  async auditLogs(format: ExportFormat, filters?: { targetType?: string }) {
    const where: Prisma.AuditLogWhereInput = filters?.targetType
      ? { targetType: filters.targetType }
      : {};
    const events = await this.prisma.auditLog.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      include: { actor: { select: { username: true, displayName: true } } },
    });
    const header = [
      "occurredAt",
      "action",
      "targetType",
      "targetId",
      "result",
      "actor",
      "requestId",
      "metadata",
    ];
    const rows = events.map((e) => [
      e.occurredAt.toISOString(),
      e.action,
      e.targetType,
      e.targetId ?? "",
      e.result,
      e.actor?.displayName ?? e.actor?.username ?? "",
      e.requestId ?? "",
      sanitizeAuditMetadataForExport(e.metadata),
    ]);
    return this.formatTabular("audit-logs", header, rows, format);
  }

  async employees(
    format: ExportFormat,
    filters?: { departmentId?: bigint; includePersonalFields?: boolean },
  ) {
    const employees = await this.prisma.employee.findMany({
      where: filters?.departmentId ? { departmentId: filters.departmentId } : undefined,
      orderBy: { employeeNumber: "asc" },
    });
    const header = [
      "employeeNumber",
      "fullName",
      "department",
      "email",
      "contactNumber",
      "isActive",
      "designation",
      "joiningDate",
      "officialPhone",
      "officialEmail",
      ...(filters?.includePersonalFields ? ["cnicNumber", "personalPhone", "personalEmail"] : []),
      "positionPackage",
      ...(filters?.includePersonalFields ? ["dateOfBirth", "gender", "address"] : []),
    ];
    const rows = employees.map((e) => [
      e.employeeNumber,
      e.fullName,
      e.department ?? "",
      e.email ?? "",
      e.contactNumber ?? "",
      e.isActive ? "yes" : "no",
      e.designation ?? "",
      e.joiningDate?.toISOString().slice(0, 10) ?? "",
      e.officialPhone ?? "",
      e.officialEmail ?? "",
      ...(filters?.includePersonalFields
        ? [e.cnicNumber ? formatEmployeeCnic(e.cnicNumber) : "", e.personalPhone ?? "", e.personalEmail ?? ""]
        : []),
      e.positionPackage ?? "",
      ...(filters?.includePersonalFields
        ? [e.dateOfBirth?.toISOString().slice(0, 10) ?? "", e.gender ?? "", e.address ?? ""]
        : []),
    ]);
    return this.formatTabular("employees", header, rows, format, true);
  }

  private async formatTabular(
    title: string,
    header: string[],
    rows: string[][],
    format: ExportFormat,
    widePage = false,
    paginateLongRows = false,
  ) {
    if (format === "json") {
      return {
        type: title,
        disclaimer: NON_OFFICIAL_DISCLAIMER,
        generatedAt: new Date().toISOString(),
        header,
        rows,
      };
    }
    if (format === "csv") {
      return { contentType: "text/csv", body: csvFromRows(header, rows) };
    }
    if (format === "pdf") {
      return {
        contentType: "application/pdf",
        body: await buildTabularPdf({
          title, header, rows, widePage, paginateLongRows, wideColumn: { header: "identifierType", minimumWidth: 64 },
        }),
        disclaimer: NON_OFFICIAL_DISCLAIMER,
      };
    }
    return {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: await buildTabularXlsx(title, header, rows),
      disclaimer: NON_OFFICIAL_DISCLAIMER,
    };
  }

  async logExport(actorUserId: bigint | undefined, reportType: string, requestId?: string) {
    await this.audit.record({
      actorUserId,
      action: "report.export",
      targetType: "report",
      targetId: reportType,
      result: "success",
      requestId,
      metadata: { disclaimer: NON_OFFICIAL_DISCLAIMER },
    });
  }
}
