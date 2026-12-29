import type { Employee } from "@prisma/client";
import type { Request, Response } from "express";
import type { z } from "zod";
import multer from "multer";
import { PermissionKeys } from "../../shared/auth/permissions.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import {
  cnicNumberSchema,
  createEmployeeSchema,
  deleteEmployeeSchema,
  employeeDirectoryQuerySchema,
  employeeLookupQuerySchema,
  updateEmployeeSchema,
} from "./employee.schema.js";
import type { EmployeeService } from "./employee.service.js";
import type { EmployeeImportService } from "./employee-import.service.js";

type CreateEmployeeBody = z.infer<typeof createEmployeeSchema>;
type UpdateEmployeeBody = z.infer<typeof updateEmployeeSchema>;
const PERSONAL_FIELD_KEYS = [
  "cnicNumber", "personalPhone", "personalEmail", "dateOfBirth", "gender", "address",
] as const;
type PersonalField = (typeof PERSONAL_FIELD_KEYS)[number];
type EmployeeResponse = Omit<Employee, PersonalField> & Partial<Pick<Employee, PersonalField>>;

function parseEmployeeId(raw: string): bigint {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid employee id", 400);
  }
  return BigInt(raw);
}

function hasPersonalFields(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return false;
  return PERSONAL_FIELD_KEYS.some((key) => Object.prototype.hasOwnProperty.call(body, key));
}

function canReadPersonalFields(req: Request): boolean {
  return req.principal?.permissions.has(PermissionKeys.employeesPersonalRead) === true;
}

function presentEmployee(employee: Employee, includePersonalFields: boolean): EmployeeResponse {
  const safe = {
    employeeId: employee.employeeId,
    employeeNumber: employee.employeeNumber,
    fullName: employee.fullName,
    department: employee.department,
    departmentId: employee.departmentId,
    designation: employee.designation,
    positionPackage: employee.positionPackage,
    officialPhone: employee.officialPhone,
    officialEmail: employee.officialEmail,
    joiningDate: employee.joiningDate,
    contactNumber: employee.contactNumber,
    email: employee.email,
    isActive: employee.isActive,
  };
  return includePersonalFields
    ? {
        ...safe,
        cnicNumber: employee.cnicNumber,
        personalPhone: employee.personalPhone,
        personalEmail: employee.personalEmail,
        dateOfBirth: employee.dateOfBirth,
        gender: employee.gender,
        address: employee.address,
      }
    : safe;
}

function invalidQuery(message: string): AppError {
  return new AppError(ErrorCodes.VALIDATION_ERROR, message, 422);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

export class EmployeeController {
  constructor(
    private readonly service: EmployeeService,
    private readonly importService: EmployeeImportService,
  ) {}

  create = asyncHandler(async (req: Request, res: Response) => {
    if (hasPersonalFields(req.body) && !canReadPersonalFields(req)) {
      await this.service.recordSensitiveAccessDenied({
        actorUserId: req.principal?.userId,
        requestId: getRequestId(req),
        action: "employee.personal.write",
      });
      throw new AppError(ErrorCodes.FORBIDDEN, "Personal employee fields require permission", 403);
    }
    const employee = await this.service.create(req.body as CreateEmployeeBody);
    sendSuccess(
      res,
      toPublicJson(presentEmployee(employee, canReadPersonalFields(req))),
      { requestId: getRequestId(req) },
      201,
    );
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const rawSearch = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const editDirectory = req.query.searchBy === "nameOrId";
    if (editDirectory && !req.principal?.permissions.has(PermissionKeys.employeesWrite)) {
      throw new AppError(ErrorCodes.FORBIDDEN, "Employee edit permission is required", 403);
    }
    if (!rawSearch && !editDirectory) {
      sendSuccess(res, [], { requestId: getRequestId(req), ...paginationMeta(1, 1, 0) });
      return;
    }
    const query = employeeDirectoryQuerySchema.safeParse({
      search: rawSearch,
      page: req.query.page,
      pageSize: req.query.pageSize,
      ...(req.query.searchBy === undefined ? {} : { searchBy: req.query.searchBy }),
    });
    if (!query.success) throw invalidQuery("Invalid employee search query");

    let search = query.data.search;
    if (query.data.searchBy === "cnicNumber") {
      if (!canReadPersonalFields(req)) {
        await this.service.recordSensitiveAccessDenied({
          actorUserId: req.principal?.userId,
          requestId: getRequestId(req),
          action: "employee.personal.read",
        });
        throw new AppError(ErrorCodes.FORBIDDEN, "CNIC search requires permission", 403);
      }
      const cnic = cnicNumberSchema.safeParse(search);
      if (!cnic.success || typeof cnic.data !== "string") {
        throw invalidQuery("Search must be a valid 13-digit CNIC");
      }
      search = cnic.data;
    }

    const result = await this.service.search(search, query.data.searchBy, canReadPersonalFields(req), query.data.page, query.data.pageSize);
    const items = result.items.map(employee => presentEmployee(employee, canReadPersonalFields(req)));
    sendSuccess(res, toPublicJson(items), {
      requestId: getRequestId(req),
      ...paginationMeta(query.data.page, query.data.pageSize, result.total),
    });
  });

  lookup = asyncHandler(async (req: Request, res: Response) => {
    const query = employeeLookupQuerySchema.safeParse(req.query);
    if (!query.success) throw invalidQuery("Employee lookup requires at least two search characters");
    const employees = await this.service.lookup(query.data.search);
    sendSuccess(res, toPublicJson(employees), {
      requestId: getRequestId(req),
      ...paginationMeta(1, employees.length || 1, employees.length),
    });
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const employee = await this.service.getById(parseEmployeeId(String(req.params.id)));
    if (!employee) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Employee not found", 404);
    }
    sendSuccess(res, toPublicJson(presentEmployee(employee, canReadPersonalFields(req))), {
      requestId: getRequestId(req),
    });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const employeeId = parseEmployeeId(String(req.params.id));
    if (hasPersonalFields(req.body) && !canReadPersonalFields(req)) {
      await this.service.recordSensitiveAccessDenied({
        actorUserId: req.principal?.userId,
        employeeId,
        requestId: getRequestId(req),
        action: "employee.personal.write",
      });
      throw new AppError(ErrorCodes.FORBIDDEN, "Personal employee fields require permission", 403);
    }
    const employee = await this.service.update(employeeId, req.body as UpdateEmployeeBody, {
      actorUserId: req.principal?.userId,
      requestId: getRequestId(req),
    });
    sendSuccess(
      res,
      toPublicJson(presentEmployee(employee, canReadPersonalFields(req))),
      { requestId: getRequestId(req) },
    );
  });

  deactivate = asyncHandler(async (req: Request, res: Response) => {
    const employee = await this.service.deactivate(parseEmployeeId(String(req.params.id)));
    sendSuccess(
      res,
      toPublicJson(presentEmployee(employee, canReadPersonalFields(req))),
      { requestId: getRequestId(req) },
    );
  });

  deletionCheck = asyncHandler(async (req: Request, res: Response) => {
    if (!req.principal?.permissions.has(PermissionKeys.employeesDelete)) {
      await this.service.recordSensitiveAccessDenied({
        actorUserId: req.principal?.userId,
        employeeId: parseEmployeeId(String(req.params.id)),
        requestId: getRequestId(req),
        action: "employee.delete",
      });
      throw new AppError(ErrorCodes.FORBIDDEN, "Employee deletion permission required", 403);
    }
    const result = await this.service.deletionCheck(parseEmployeeId(String(req.params.id)));
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) });
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const employeeId = parseEmployeeId(String(req.params.id));
    if (!req.principal?.permissions.has(PermissionKeys.employeesDelete)) {
      await this.service.recordSensitiveAccessDenied({
        actorUserId: req.principal?.userId,
        employeeId,
        requestId: getRequestId(req),
        action: "employee.delete",
      });
      throw new AppError(ErrorCodes.FORBIDDEN, "Employee deletion permission required", 403);
    }
    const confirmation = deleteEmployeeSchema.safeParse(req.body);
    if (!confirmation.success) {
      throw invalidQuery('Explicit confirmation is required to permanently remove an employee');
    }
    const employee = await this.service.delete(employeeId, req.principal.userId, getRequestId(req));
    sendSuccess(res, toPublicJson(employee), { requestId: getRequestId(req) });
  });

  importSpreadsheet = [
    upload.single("file"),
    asyncHandler(async (req: Request, res: Response) => {
      const file = req.file;
      if (!file?.buffer) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Missing import file", 422);
      }
      const data = await this.importService.importBuffer(file.buffer, file.originalname, {
        allowPersonalFields: canReadPersonalFields(req),
      });
      sendSuccess(res, data, { requestId: getRequestId(req) });
    }),
  ];

  importPreviewSpreadsheet = [
    upload.single("file"),
    asyncHandler(async (req: Request, res: Response) => {
      const file = req.file;
      if (!file?.buffer) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Missing import file", 422);
      }
      const data = await this.importService.previewBuffer(file.buffer, file.originalname, {
        allowPersonalFields: canReadPersonalFields(req),
      });
      sendSuccess(res, data, { requestId: getRequestId(req) });
    }),
  ];
}
