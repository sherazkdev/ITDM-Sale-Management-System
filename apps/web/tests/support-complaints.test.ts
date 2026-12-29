import { describe, expect, it } from "vitest";
import { findNavItemForPath, filterNavByPermissions, ITDMS_NAV } from "@/config/itdms-navigation";
import { getWritePermissionForPath } from "@/config/route-write-permissions";
import { complaintDate, complaintLocations, complaintStatuses, employeeLabel, isComplaintDate } from "@/lib/domain/complaint";
import { LIST_REPORT_EXPORT } from "@/lib/list-export-config";
import { PermissionKeys } from "@/lib/permissions";

describe("Support / Reporting", () => {
  it("uses the client locations and statuses and validates real date-only values", () => {
    expect(Object.values(complaintLocations)).toEqual(["Islamabad", "RPF", "Portable Well"]);
    expect(Object.values(complaintStatuses)).toEqual(["Under Process", "Close"]);
    expect(isComplaintDate("2024-02-29")).toBe(true);
    for (const date of ["2025-02-29", "2026-04-31", "0000-02-03", "2026-2-01", ""]) {
      expect(isComplaintDate(date)).toBe(false);
    }
    expect(complaintDate("2026-12-03T00:00:00.000Z")).toBe("2026-12-03");
    expect(employeeLabel({ fullName: "Test Employee", employeeNumber: "EMP-1" })).toBe("Test Employee (EMP-1)");
  });

  it("links gated navigation, edit and create routes, and report exports", () => {
    expect(findNavItemForPath("/support/41")?.permission).toBe(PermissionKeys.maintenanceRead);
    expect(filterNavByPermissions(ITDMS_NAV, []).flatMap((section) => section.items).some((item) => item.href === "/support")).toBe(false);
    expect(getWritePermissionForPath("/support/41")).toBeUndefined();
    for (const path of ["/support/new", "/support/41/edit"]) {
      expect(getWritePermissionForPath(path)).toBe(PermissionKeys.maintenanceManage);
    }
    expect(LIST_REPORT_EXPORT.complaints).toMatchObject({ reportSlug: "complaints", filterKeys: ["search"] });
  });
});
