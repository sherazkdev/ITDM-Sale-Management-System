import type { ReactNode } from "react";
import type { FieldErrors, UseFormRegisterReturn } from "react-hook-form";
import { SectionCard } from "@/components/common/SectionCard";
import { FormField } from "@/components/forms/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { positionPackageOptions, type UpdateEmployeeInput } from "@/lib/validators/employee";

const genderOptions = ["Male", "Female"] as const;
const fieldGrid = "grid min-w-0 gap-4 sm:grid-cols-2";

export function EmployeeFormFields({
  prefix, register, errors, employeeIdField, departmentField, cnicField, legacyGender, showPersonal,
}: {
  prefix: string;
  register: (name: keyof UpdateEmployeeInput) => UseFormRegisterReturn;
  errors: FieldErrors<UpdateEmployeeInput>;
  employeeIdField: ReactNode;
  departmentField: ReactNode;
  cnicField: ReactNode;
  legacyGender?: string | null;
  showPersonal: boolean;
}) {
  const id = (name: keyof UpdateEmployeeInput) => `${prefix}${name}`;
  const input = (name: keyof UpdateEmployeeInput, label: string, type = "text", required = false) => (
    <FormField label={label} htmlFor={id(name)} required={required} error={errors[name]?.message}>
      <Input id={id(name)} type={type} required={required} error={!!errors[name]} {...register(name)} />
    </FormField>
  );
  const hasLegacyGender = legacyGender && !genderOptions.some((option) => option === legacyGender);

  return (
    <>
      <SectionCard title="Employee information">
        <div className={fieldGrid}>
          {employeeIdField}
          {input("fullName", "Employee name", "text", true)}
          <FormField label="Department" error={errors.departmentId?.message}>{departmentField}</FormField>
          {input("designation", "Designation")}
          {input("joiningDate", "Joining date", "date")}
          <FormField label="Position Package" htmlFor={id("positionPackage")} error={errors.positionPackage?.message}>
            <NativeSelect id={id("positionPackage")} {...register("positionPackage")}>
              <option value="" disabled>Select position package</option>
              {positionPackageOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </NativeSelect>
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Contact information">
        <div className={fieldGrid}>
          {input("officialPhone", "Official contact number", "tel")}
          {input("officialEmail", "Official email", "email")}
          {showPersonal ? input("personalPhone", "Personal contact number", "tel") : null}
          {showPersonal ? input("personalEmail", "Personal email", "email") : null}
        </div>
      </SectionCard>
      {showPersonal ? (
        <SectionCard title="Personal details">
          <div className={fieldGrid}>
            <FormField label="CNIC" htmlFor={id("cnicNumber")} error={errors.cnicNumber?.message}
              hint="Enter 13 digits. Hyphens are added automatically.">
              {cnicField}
            </FormField>
            {input("dateOfBirth", "Date of birth", "date")}
            <FormField label="Gender" htmlFor={id("gender")} error={errors.gender?.message}>
              <NativeSelect id={id("gender")} {...register("gender")}>
                <option value="">No selection</option>
                {hasLegacyGender ? <option value={legacyGender} disabled>{legacyGender} (saved value)</option> : null}
                {genderOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label="Address" htmlFor={id("address")} error={errors.address?.message} className="sm:col-span-2">
              <textarea id={id("address")} rows={2} {...register("address")}
                className="w-full rounded-lg border border-input bg-card p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </FormField>
          </div>
        </SectionCard>
      ) : null}
    </>
  );
}
