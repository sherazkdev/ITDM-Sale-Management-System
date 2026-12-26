import { Prisma, type PrismaClient } from "@prisma/client";
import type { AuditService } from "../../shared/audit/audit.service.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import type { EmployeeRepository } from "./employee.repository.js";
import type { createEmployeeSchema, updateEmployeeSchema } from "./employee.schema.js";
import type { z } from "zod";

type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
type EmployeeClient = PrismaClient | Prisma.TransactionClient;

type EmployeeDeleteReferences = {
  assignedAssets: number;
  assetTransactions: number;
  assetMovementDocuments: number;
  nonAssetStockMovements: number;
  linkedUserAccounts: number;
  storedDocuments: number;
  notificationEvents: number;
};

function normalizedContact(value: string | null | undefined): string | null | undefined {
  return value === undefined ? undefined : value?.trim() || null;
}

function contactAlias(
  official: string | null | undefined,
  legacy: string | null | undefined,
  fieldName: string,
): string | null | undefined {
  const officialValue = normalizedContact(official);
  const legacyValue = normalizedContact(legacy);
  if (
    officialValue !== undefined &&
    legacyValue !== undefined &&
    (officialValue?.toLocaleLowerCase() ?? null) !==
      (legacyValue?.toLocaleLowerCase() ?? null)
  ) {
    throw new AppError(
      ErrorCodes.VALIDATION_ERROR,
      `Official and legacy ${fieldName} values must match`,
      422,
    );
  }
  return officialValue !== undefined ? officialValue : legacyValue;
}

function deletionBlockers(references: EmployeeDeleteReferences): string[] {
  const labels: Array<[keyof EmployeeDeleteReferences, string]> = [
    ["assignedAssets", "Assets currently assigned to this employee"],
    ["assetTransactions", "Asset issuance or return history"],
    ["assetMovementDocuments", "Asset movement documents"],
    ["nonAssetStockMovements", "Non-asset stock movement history"],
    ["linkedUserAccounts", "Linked user accounts"],
    ["storedDocuments", "Linked stored documents"],
    ["notificationEvents", "Employee-linked notification history"],
  ];
  return labels
    .filter(([key]) => references[key] > 0)
    .map(([key, label]) => `${label} (${references[key]})`);
}

export class EmployeeService {
  constructor(
    private readonly repository: EmployeeRepository,
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private async resolveDepartmentFields(input: {
    departmentId?: bigint | null;
    department?: string | null;
  }): Promise<{ departmentId?: bigint | null; department?: string | null }> {
    if (input.departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { departmentId: input.departmentId, isActive: true },
      });
      if (!dept) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Unknown or inactive department", 422);
      }
      return { departmentId: dept.departmentId, department: dept.departmentName };
    }
    return { department: input.department, departmentId: null };
  }

  private synchronizedContactFields(input: {
    officialPhone?: string | null;
    contactNumber?: string | null;
    officialEmail?: string | null;
    email?: string | null;
  }) {
    const data: {
      officialPhone?: string | null;
      contactNumber?: string | null;
      officialEmail?: string | null;
      email?: string | null;
    } = {};
    if (input.officialPhone !== undefined || input.contactNumber !== undefined) {
      const phone = contactAlias(input.officialPhone, input.contactNumber, "phone");
      data.officialPhone = phone;
      data.contactNumber = phone;
    }
    if (input.officialEmail !== undefined || input.email !== undefined) {
      const email = contactAlias(input.officialEmail, input.email, "email");
      data.officialEmail = email;
      data.email = email;
    }
    return data;
  }

  async create(input: CreateEmployeeInput) {
    const deptFields = await this.resolveDepartmentFields(input);
    const contactFields = this.synchronizedContactFields(input);
    try {
      return await this.repository.create({ ...input, ...deptFields, ...contactFields });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const target = err.meta?.target;
        const targetText = Array.isArray(target)
          ? target.filter((value): value is string => typeof value === "string").join(",")
          : typeof target === "string"
            ? target
            : "";
        if (targetText.includes("cnic_number")) {
          throw new AppError(ErrorCodes.CONFLICT, "CNIC is already registered", 409);
        }
        throw new AppError(ErrorCodes.CONFLICT, "Employee number already exists", 409);
      }
      throw err;
    }
  }

  getById(employeeId: bigint) {
    return this.repository.findById(employeeId);
  }

  search(search: string, field: string, personal: boolean, page: number, pageSize: number) {
    return this.repository.search(search, field, personal, page, pageSize);
  }

  findExact(searchBy: "employeeNumber" | "cnicNumber", search: string) {
    return searchBy === "cnicNumber"
      ? this.repository.findByCnicNumber(search)
      : this.repository.findByEmployeeNumber(search);
  }

  lookup(search: string) {
    return this.repository.lookup(search);
  }

  async update(
    employeeId: bigint,
    input: UpdateEmployeeInput,
    auditContext: { actorUserId?: bigint; requestId: string },
  ) {
    const data: Prisma.EmployeeUncheckedUpdateInput = {
      ...input,
      ...this.synchronizedContactFields(input),
    };
    if (input.departmentId !== undefined || input.department !== undefined) {
      Object.assign(data, await this.resolveDepartmentFields(input));
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const employee = await this.repository.update(employeeId, data, tx);
        await this.audit.record({
          ...auditContext,
          action: "employee.update",
          targetType: "employee",
          targetId: employeeId.toString(),
          result: "success",
          metadata: { fields: Object.keys(input) },
        }, tx);
        return employee;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2025") {
          throw new AppError(ErrorCodes.NOT_FOUND, "Employee not found", 404);
        }
        if (err.code === "P2002") {
          const target = err.meta?.target;
          const targetText = Array.isArray(target)
            ? target.filter((value): value is string => typeof value === "string").join(",")
            : typeof target === "string"
              ? target
              : "";
          if (targetText.includes("cnic_number")) {
            throw new AppError(ErrorCodes.CONFLICT, "CNIC is already registered", 409);
          }
        }
      }
      throw err;
    }
  }

  deactivate(employeeId: bigint) {
    return this.repository.deactivate(employeeId);
  }

  private async deleteReferences(
    client: EmployeeClient,
    employeeId: bigint,
  ): Promise<EmployeeDeleteReferences> {
    const employeeIdText = employeeId.toString();
    const [
      assignedAssets,
      assetTransactions,
      assetMovementDocuments,
      nonAssetStockMovements,
      linkedUserAccounts,
      storedDocuments,
      notificationEvents,
    ] = await Promise.all([
      client.asset.count({ where: { currentAssigneeEmployeeId: employeeId } }),
      client.assetTransaction.count({ where: { employeeId } }),
      client.assetMovementDocument.count({ where: { employeeId } }),
      client.nonAssetStockMovement.count({ where: { employeeId } }),
      client.user.count({ where: { employeeId } }),
      client.documentLink.count({
        where: { ownerType: { equals: "employee", mode: "insensitive" }, ownerId: employeeIdText },
      }),
      client.notificationEvent.count({
        where: {
          entityType: { equals: "employee", mode: "insensitive" },
          entityId: employeeIdText,
        },
      }),
    ]);
    return {
      assignedAssets,
      assetTransactions,
      assetMovementDocuments,
      nonAssetStockMovements,
      linkedUserAccounts,
      storedDocuments,
      notificationEvents,
    };
  }

  async deletionCheck(employeeId: bigint) {
    const employee = await this.prisma.employee.findUnique({
      where: { employeeId },
      select: { employeeId: true, employeeNumber: true, fullName: true },
    });
    if (!employee) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Employee not found", 404);
    }
    const references = await this.deleteReferences(this.prisma, employeeId);
    return { employee, references, blockers: deletionBlockers(references) };
  }

  async delete(employeeId: bigint, actorUserId: bigint, requestId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const employee = await tx.employee.findUnique({
          where: { employeeId },
          select: { employeeId: true, employeeNumber: true, fullName: true },
        });
        if (!employee) {
          throw new AppError(ErrorCodes.NOT_FOUND, "Employee not found", 404);
        }
        const references = await this.deleteReferences(tx, employeeId);
        const blockers = deletionBlockers(references);
        if (blockers.length > 0) {
          throw new AppError(
            ErrorCodes.CONFLICT,
            "Employee cannot be permanently removed while protected records are linked",
            409,
            { details: { blockers, references } },
          );
        }
        await tx.employee.delete({ where: { employeeId } });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "employee.delete",
            targetType: "employee",
            targetId: employeeId.toString(),
            result: "success",
            requestId,
            metadata: {
              employeeNumber: employee.employeeNumber,
              linkedRecordCount: 0,
            },
          },
        });
        return employee;
      });
    } catch (error) {
      if (error instanceof AppError) {
        const blockerCount =
          typeof error.details === "object" &&
          error.details !== null &&
          "blockers" in error.details &&
          Array.isArray(error.details.blockers)
            ? error.details.blockers.length
            : undefined;
        await this.audit.record({
          actorUserId,
          action: "employee.delete",
          targetType: "employee",
          targetId: employeeId.toString(),
          result: "failure",
          requestId,
          metadata: {
            errorCode: error.code,
            ...(blockerCount === undefined ? {} : { blockerCount }),
          },
        });
        throw error;
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2003"
      ) {
        const conflict = new AppError(
          ErrorCodes.CONFLICT,
          "Employee has protected records and cannot be permanently removed",
          409,
        );
        await this.audit.record({
          actorUserId,
          action: "employee.delete",
          targetType: "employee",
          targetId: employeeId.toString(),
          result: "failure",
          requestId,
          metadata: { errorCode: conflict.code, reason: "protected_reference" },
        });
        throw conflict;
      }
      throw error;
    }
  }

  async recordSensitiveAccessDenied(input: {
    actorUserId?: bigint;
    employeeId?: bigint;
    requestId: string;
    action: "employee.personal.read" | "employee.personal.write" | "employee.delete";
  }) {
    await this.audit.record({
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: "employee",
      targetId: input.employeeId?.toString(),
      result: "failure",
      requestId: input.requestId,
      metadata: { reason: "permission_required" },
    });
  }
}
