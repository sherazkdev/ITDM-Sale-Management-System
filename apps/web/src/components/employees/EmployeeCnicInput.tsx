"use client";

import { forwardRef } from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { editEmployeeCnic, formatEmployeeCnic } from "@/lib/domain/employee-cnic";

type EmployeeCnicInputProps = Omit<InputProps, "value" | "onChange"> & {
  value: string;
  onChange: (digits: string) => void;
};

export const EmployeeCnicInput = forwardRef<HTMLInputElement, EmployeeCnicInputProps>(
  ({ value, onChange, ...props }, ref) => (
    <Input {...props} ref={ref} type="text" inputMode="numeric" autoComplete="off"
      placeholder="12345-1234567-1" value={formatEmployeeCnic(value)}
      onChange={(event) => {
        const input = event.currentTarget;
        const next = editEmployeeCnic(value, input.value, input.selectionStart ?? input.value.length,
          (event.nativeEvent as InputEvent).inputType);
        input.value = next.formatted;
        input.setSelectionRange(next.caret, next.caret);
        onChange(next.digits);
      }} />
  ),
);
EmployeeCnicInput.displayName = "EmployeeCnicInput";
