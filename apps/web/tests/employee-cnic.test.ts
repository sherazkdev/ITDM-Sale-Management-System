import { describe, expect, it } from "vitest";
import { editEmployeeCnic, formatEmployeeCnic } from "../src/lib/domain/employee-cnic";
import { createEmployeeSchema } from "../src/lib/validators/employee";

describe("Employee CNIC", () => {
  it.each([
    ["", ""],
    ["37405", "37405-"],
    ["374051234567", "37405-1234567-"],
    ["3740512345671", "37405-1234567-1"],
    ["0123412345671", "01234-1234567-1"],
  ])("formats %s and preserves leading zeros", (digits, display) => {
    expect(formatEmployeeCnic(digits)).toBe(display);
  });

  it("accepts formatted and raw paste and drops excess digits without replacing the suffix", () => {
    for (const paste of ["37405-1234567-1", "374051234567198", "37405 1234567 1x"]) {
      expect(editEmployeeCnic("", paste, paste.length, "insertFromPaste"))
        .toMatchObject({ digits: "3740512345671", formatted: "37405-1234567-1" });
    }
    expect(editEmployeeCnic("3740512345671", "937405-1234567-1", 1, "insertText"))
      .toMatchObject({ digits: "3740512345671", caret: 0 });
  });

  it("treats generated separators as part of the surrounding digits during deletion", () => {
    expect(editEmployeeCnic("37405", "37405", 5, "deleteContentBackward"))
      .toEqual({ digits: "3740", formatted: "3740", caret: 4 });
    expect(editEmployeeCnic("3740512345671", "374051234567-1", 5, "deleteContentForward"))
      .toEqual({ digits: "374052345671", formatted: "37405-2345671-", caret: 6 });
  });

  it("keeps CNIC optional and rejects partial values before submitting", () => {
    const employee = { employeeNumber: "EMP-1", fullName: "Test employee" };
    expect(createEmployeeSchema.safeParse({ ...employee, cnicNumber: "" }).success).toBe(true);
    expect(createEmployeeSchema.safeParse({ ...employee, cnicNumber: "37405-" }).success).toBe(false);
  });
});
