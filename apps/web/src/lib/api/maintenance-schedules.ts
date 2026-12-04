import { apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";

/** Phase 05 — recurring (quarterly by default) maintenance on a PO and/or contract. */
export type MaintenanceDueState = "OVERDUE" | "DUE_SOON" | "SCHEDULED" | "INACTIVE";

export type MaintenanceSchedule = {
  scheduleId: string;
  title: string;
  purchaseOrderId: string | null;
  contractId: string | null;
  vendorId: string | null;
  anchorDate: string;
  intervalMonths: number;
  completedPeriods: number;
  nextDueDate: string;
  lastCompletedDate: string | null;
  endDate: string | null;
  status: "ACTIVE" | "PAUSED" | "ENDED";
  reminderLeadDays: number;
  notes: string | null;
  dueState: MaintenanceDueState;
  daysUntilDue: number;
  upcomingDueDates: string[];
  purchaseOrder?: { purchaseOrderId: string; poNumber: string } | null;
  contract?: { contractId: string; contractNumber: string } | null;
  vendor?: { vendorId: string; vendorName: string } | null;
  records?: Array<{
    maintenanceId: string;
    scheduleDueDate: string | null;
    completionDate: string | null;
    cost: string | null;
    remarks: string | null;
    status: string;
  }>;
};

export type MaintenanceScheduleListParams = {
  page?: number;
  pageSize?: number;
  status?: string;
  dueState?: string;
  purchaseOrderId?: string;
  contractId?: string;
  search?: string;
};

export type CreateMaintenanceScheduleInput = {
  title: string;
  purchaseOrderId?: string;
  contractId?: string;
  anchorDate: string;
  intervalMonths?: number;
  endDate?: string;
  reminderLeadDays?: number;
  notes?: string;
};

export function fetchMaintenanceSchedules(params: MaintenanceScheduleListParams) {
  return apiGetPage<MaintenanceSchedule>(
    `/maintenance-schedules${toQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      status: params.status,
      dueState: params.dueState,
      purchaseOrderId: params.purchaseOrderId,
      contractId: params.contractId,
      search: params.search,
    })}`,
  );
}

export function fetchMaintenanceSchedule(id: string) {
  return apiGet<MaintenanceSchedule>(`/maintenance-schedules/${id}`);
}

export function createMaintenanceSchedule(input: CreateMaintenanceScheduleInput) {
  const body: Record<string, unknown> = { title: input.title.trim(), anchorDate: input.anchorDate };
  if (input.purchaseOrderId) body.purchaseOrderId = input.purchaseOrderId;
  if (input.contractId) body.contractId = input.contractId;
  if (input.intervalMonths) body.intervalMonths = input.intervalMonths;
  if (input.endDate) body.endDate = input.endDate;
  if (input.reminderLeadDays !== undefined) body.reminderLeadDays = input.reminderLeadDays;
  if (input.notes?.trim()) body.notes = input.notes.trim();
  return apiPost<MaintenanceSchedule>("/maintenance-schedules", body);
}

export function updateMaintenanceSchedule(
  id: string,
  input: Partial<{
    title: string;
    status: "ACTIVE" | "PAUSED" | "ENDED";
    endDate: string | null;
    reminderLeadDays: number;
    notes: string | null;
  }>,
) {
  return apiPatch<MaintenanceSchedule>(`/maintenance-schedules/${id}`, input);
}

export function completeMaintenancePeriod(
  id: string,
  input: { dueDate: string; completionDate: string; cost?: number; remarks?: string },
) {
  const body: Record<string, unknown> = { dueDate: input.dueDate, completionDate: input.completionDate };
  if (input.cost !== undefined) body.cost = input.cost;
  if (input.remarks?.trim()) body.remarks = input.remarks.trim();
  return apiPost<{ replayed: boolean; schedule: MaintenanceSchedule }>(
    `/maintenance-schedules/${id}/complete`,
    body,
  );
}

export const DUE_STATE_LABELS: Record<MaintenanceDueState, string> = {
  OVERDUE: "Overdue",
  DUE_SOON: "Due soon",
  SCHEDULED: "Scheduled",
  INACTIVE: "Paused / ended",
};

export function dueStatePill(state: MaintenanceDueState): "overdue" | "due_today" | "scheduled" | "draft" {
  switch (state) {
    case "OVERDUE":
      return "overdue";
    case "DUE_SOON":
      return "due_today";
    case "SCHEDULED":
      return "scheduled";
    default:
      return "draft";
  }
}
