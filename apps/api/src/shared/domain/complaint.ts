export const complaintLocations = {
  ISLAMABAD: "Islamabad",
  RPF: "RPF",
  PORTABLE_WELL: "Portable Well",
} as const;

export const complaintStatuses = {
  UNDER_PROCESS: "Under Process",
  CLOSE: "Close",
} as const;

export function isComplaintDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
