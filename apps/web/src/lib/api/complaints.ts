import { apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type { complaintLocations, complaintStatuses } from "@/lib/domain/complaint";

type ComplaintEmployee = {
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  officialPhone?: string | null;
  contactNumber?: string | null;
};

export type ComplaintProgress = { progressId: string; progressDate: string; details: string };
export type Complaint = {
  complaintId: string;
  complaintNumber: string;
  complaintDate: string;
  requester: ComplaintEmployee;
  location: keyof typeof complaintLocations;
  department: { departmentId: string; departmentName: string } | null;
  complaintType: string;
  assignee: ComplaintEmployee;
  status: keyof typeof complaintStatuses;
  solvedOn: string | null;
  solutionDetail: string | null;
};
export type ComplaintDetail = Complaint & { progress: ComplaintProgress[] };

export function fetchComplaints(params: { search: string; page: number; pageSize: number }) {
  return apiGetPage<Complaint>(`/complaints${toQueryString(params)}`);
}

export function fetchComplaint(id: string) {
  return apiGet<ComplaintDetail>(`/complaints/${id}`);
}

export function saveComplaint(input: {
  complaintNumber: string; complaintDate: string; requesterId: string; location: Complaint["location"];
  departmentId?: string | null; complaintType: string; assigneeId: string;
  status: Complaint["status"]; solvedOn?: string; solutionDetail: string | null;
}, id?: string) {
  return id
    ? apiPatch<Pick<Complaint, "complaintId">>(`/complaints/${id}`, input)
    : apiPost<Pick<Complaint, "complaintId">>("/complaints", input);
}

export function appendComplaintProgress(id: string, entry: { progressDate: string; details: string }) {
  return apiPost<ComplaintProgress>(`/complaints/${id}/progress`, entry);
}
