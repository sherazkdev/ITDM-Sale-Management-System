"use client";

import type { UseFormRegister } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { FormField } from "@/components/forms/FormField";
import { EmployeeSearchSelect } from "@/components/forms/EmployeeSearchSelect";
import type { PurchaseOrder } from "@/lib/api/purchase-orders";
import type { CreatePurchaseOrderInput } from "@/lib/validators/purchase-order";

export const orderReferenceFields = [
  { name: "prNumber", label: "PR Number", maxLength: 64 },
  { name: "approvedBy", label: "Approved By", maxLength: 255 },
  { name: "glAccountOrCostCenter", label: "G/L Account or Cost Center", maxLength: 128 },
  { name: "orderNetwork", label: "Order/Network", maxLength: 128 },
] as const;

export function OrderFormDetails({
  order, register, requisitionerId, onRequisitionerChange, errors, canSearchEmployees,
}: {
  order?: PurchaseOrder;
  register?: UseFormRegister<CreatePurchaseOrderInput>;
  requisitionerId: string;
  onRequisitionerChange: (id: string) => void;
  errors?: { expenseType?: { message?: string }; plant?: { message?: string } };
  canSearchEmployees: boolean;
}) {
  const saved = order?.requisitioner;
  const savedLabel = saved && saved.employeeId === requisitionerId
    ? `${saved.fullName} (${saved.employeeNumber})` : undefined;
  return (
    <>
      <FormField label="OPEX/CAPEX" htmlFor="expenseType" required={!order} error={errors?.expenseType?.message}>
        <NativeSelect id="expenseType" name="expenseType" defaultValue={order?.expenseType ?? ""}
          {...register?.("expenseType", { setValueAs: (value) => value || null })}>
          <option value="">Select OPEX or CAPEX</option>
          <option value="OPEX">OPEX</option>
          <option value="CAPEX">CAPEX</option>
        </NativeSelect>
      </FormField>
      <FormField label="Plant" htmlFor="plant" required={!order} error={errors?.plant?.message}>
        <NativeSelect id="plant" name="plant" defaultValue={order?.plant ?? ""}
          {...register?.("plant", { setValueAs: (value) => value || null })}>
          <option value="">Select plant</option>
          <option value="P001">P001</option>
          <option value="P002">P002</option>
        </NativeSelect>
      </FormField>
      {orderReferenceFields.map(({ name, label, maxLength }) => (
        <FormField key={name} label={label} htmlFor={name}>
          <Input id={name} name={name} maxLength={maxLength} defaultValue={order?.[name] ?? ""} {...register?.(name)} />
        </FormField>
      ))}
      <FormField label="Requisitioner">
        <EmployeeSearchSelect
          ariaLabel="Requisitioner"
          value={requisitionerId}
          onChange={onRequisitionerChange}
          placeholder={savedLabel ?? "Select an employee"}
          disabled={!canSearchEmployees}
        />
        {requisitionerId && canSearchEmployees ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onRequisitionerChange("")}>
            Clear requisitioner
          </Button>
        ) : null}
      </FormField>
    </>
  );
}
