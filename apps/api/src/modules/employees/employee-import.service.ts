import type { PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { mapRowsByHeader, parseSpreadsheetBuffer } from "../../shared/import/spreadsheet-parse.js";
import type {
  BulkImportPreviewResult,
  BulkImportPreviewRow,
  BulkImportResult,
} from "../../shared/import/bulk-import-result.js";
import type { DepartmentService } from "../departments/department.service.js";
import { createEmployeeSchema } from "./employee.schema.js";
import type { EmployeeService } from "./employee.service.js";

type ImportOptions = { allowPersonalFields?: boolean };

const HEADER_ALIASES: Record<string, string> = {
  employee_number: "employeeNumber",
  full_name: "fullName",
  contact_number: "contactNumber",
  official_phone: "officialPhone",
  official_email: "officialEmail",
  personal_phone: "personalPhone",
  personal_email: "personalEmail",
  cnic: "cnicNumber",
  cnic_number: "cnicNumber",
  joining_date: "joiningDate",
};

const PERSONAL_IMPORT_FIELDS = new Set(["cnicNumber", "personalPhone", "personalEmail"]);

function normalizeRecord(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = HEADER_ALIASES[key] ?? key;
    out[normalizedKey] = value;
  }
  return out;
}

function ensurePersonalImportPermission(
  records: Record<string, string>[],
  options: ImportOptions,
): void {
  if (
    !options.allowPersonalFields &&
    records.some((record) => Object.keys(record).some((key) => PERSONAL_IMPORT_FIELDS.has(key)))
  ) {
    throw new AppError(
      ErrorCodes.FORBIDDEN,
      "Importing CNIC or personal contact fields requires permission",
      403,
    );
  }
}

function employeeInput(normalized: Record<string, string>, departmentId: bigint | null) {
  const department = (normalized.department || "").trim();
  return {
    employeeNumber: normalized.employeeNumber ?? normalized.employeenumber,
    fullName: normalized.fullName ?? normalized.fullname,
    departmentId: departmentId ?? undefined,
    department: department || undefined,
    designation: normalized.designation || undefined,
    cnicNumber: normalized.cnicNumber || undefined,
    officialPhone: normalized.officialPhone || normalized.contactNumber || undefined,
    officialEmail: normalized.officialEmail || normalized.email || undefined,
    personalPhone: normalized.personalPhone || undefined,
    personalEmail: normalized.personalEmail || undefined,
    joiningDate: normalized.joiningDate || undefined,
    contactNumber: normalized.contactNumber || undefined,
    email: normalized.email || undefined,
  };
}

export class EmployeeImportService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly departments: DepartmentService,
    private readonly employees: EmployeeService,
  ) {}

  async previewBuffer(
    buffer: Buffer,
    fileName: string,
    options: ImportOptions = {},
  ): Promise<BulkImportPreviewResult> {
    const { header, rows } = await parseSpreadsheetBuffer(buffer, fileName);
    const mapped = mapRowsByHeader(header, rows).map(normalizeRecord);
    ensurePersonalImportPermission(mapped, options);
    const previewRows: BulkImportPreviewRow[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;
    const seenInFile = new Set<string>();

    for (let i = 0; i < mapped.length; i++) {
      const rowIndex = i + 2;
      const normalized = mapped[i]!;
      const values = {
        employeeNumber: normalized.employeeNumber ?? "",
        fullName: normalized.fullName ?? "",
        department: normalized.department ?? "",
        designation: normalized.designation ?? "",
        officialPhone: normalized.officialPhone ?? normalized.contactNumber ?? "",
        officialEmail: normalized.officialEmail ?? normalized.email ?? "",
        cnicNumber: normalized.cnicNumber ?? "",
        personalPhone: normalized.personalPhone ?? "",
        personalEmail: normalized.personalEmail ?? "",
        joiningDate: normalized.joiningDate ?? "",
      };
      const department = (normalized.department || "").trim();
      const departmentId = department
        ? await this.departments.resolveDepartmentIdByName(department)
        : null;
      if (department && !departmentId) {
        invalidCount++;
        previewRows.push({
          row: rowIndex,
          status: "invalid",
          values,
          message: `Unknown department "${department}"`,
        });
        continue;
      }
      const parsed = createEmployeeSchema.safeParse(employeeInput(normalized, departmentId));
      if (!parsed.success) {
        invalidCount++;
        previewRows.push({
          row: rowIndex,
          status: "invalid",
          values,
          message: parsed.error.flatten().formErrors.join("; ") || "Invalid row",
        });
        continue;
      }
      if (seenInFile.has(parsed.data.employeeNumber)) {
        duplicateCount++;
        previewRows.push({
          row: rowIndex,
          status: "duplicate",
          values,
          message: "Duplicate employee number in file",
        });
        continue;
      }
      const existing = await this.prisma.employee.findUnique({
        where: { employeeNumber: parsed.data.employeeNumber },
        select: { employeeId: true },
      });
      if (existing) {
        duplicateCount++;
        previewRows.push({ row: rowIndex, status: "duplicate", values, message: "Already exists" });
        continue;
      }
      if (parsed.data.cnicNumber) {
        const existingCnic = await this.prisma.employee.findUnique({
          where: { cnicNumber: parsed.data.cnicNumber },
          select: { employeeId: true },
        });
        if (existingCnic) {
          duplicateCount++;
          previewRows.push({
            row: rowIndex,
            status: "duplicate",
            values,
            message: "CNIC is already registered",
          });
          continue;
        }
      }
      seenInFile.add(parsed.data.employeeNumber);
      validCount++;
      previewRows.push({ row: rowIndex, status: "valid", values });
    }
    return {
      totalRows: mapped.length,
      validCount,
      duplicateCount,
      invalidCount,
      rows: previewRows.slice(0, 200),
    };
  }

  async importBuffer(
    buffer: Buffer,
    fileName: string,
    options: ImportOptions = {},
  ): Promise<BulkImportResult> {
    const { header, rows } = await parseSpreadsheetBuffer(buffer, fileName);
    const mapped = mapRowsByHeader(header, rows).map(normalizeRecord);
    ensurePersonalImportPermission(mapped, options);
    const result: BulkImportResult = { imported: 0, skipped: 0, errors: [] };

    for (let i = 0; i < mapped.length; i++) {
      const rowIndex = i + 2;
      const normalized = mapped[i]!;
      const department = (normalized.department || "").trim();
      const departmentId = department
        ? await this.departments.resolveDepartmentIdByName(department)
        : null;
      if (department && !departmentId) {
        result.errors.push({
          row: rowIndex,
          message: `Unknown department "${department}" — register in Departments first`,
        });
        continue;
      }
      const parsed = createEmployeeSchema.safeParse(employeeInput(normalized, departmentId));
      if (!parsed.success) {
        result.errors.push({
          row: rowIndex,
          message: parsed.error.flatten().formErrors.join("; ") || "Invalid row",
        });
        continue;
      }
      const existing = await this.prisma.employee.findFirst({
        where: {
          OR: [
            { employeeNumber: parsed.data.employeeNumber },
            ...(parsed.data.cnicNumber ? [{ cnicNumber: parsed.data.cnicNumber }] : []),
          ],
        },
        select: { employeeId: true },
      });
      if (existing) {
        result.skipped++;
        continue;
      }
      try {
        await this.employees.create(parsed.data);
        result.imported++;
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 409) {
          result.skipped++;
          continue;
        }
        throw error;
      }
    }
    return result;
  }
}
