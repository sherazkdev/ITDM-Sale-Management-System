export { complaintLocations, complaintStatuses, isComplaintDate } from "../../../../api/src/shared/domain/complaint";

export function employeeLabel(employee: { fullName: string; employeeNumber: string }) {
  return `${employee.fullName} (${employee.employeeNumber})`;
}

export function complaintDate(value: string | null | undefined) {
  return value?.slice(0, 10) ?? "";
}
