"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import {
  CreateFormActions,
  CreateFormLayout,
} from "@/components/crud/CreateFormLayout";
import {
  CreateFormTips,
  CreateFormValidationCard,
} from "@/components/crud/CreateFormAside";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { createVendor, type Vendor } from "@/lib/api/vendors";
import { createVendorSchema, type CreateVendorInput } from "@/lib/validators/vendor";
import { ApiClientError } from "@/lib/api/client";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes-warning";
import { fieldErrorMessage, fieldHasError } from "@/lib/forms/field-error";

export default function NewVendorPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.vendorsManage);

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, touchedFields, isSubmitted },
  } = useForm<CreateVendorInput>({
    resolver: zodResolver(createVendorSchema),
    mode: "onTouched",
    defaultValues: {
      vendorName: "",
      registrationNumber: "",
      supplierCode: "",
      contactPerson: "",
      phone: "",
      email: "",
      address: "",
    },
  });

  useUnsavedChangesWarning(isDirty);

  const mutation = useMutation({
    mutationFn: createVendor,
    onSuccess: (vendor: Vendor) => {
      toast.success("Vendor created");
      router.push(`/vendors/${vendor.vendorId}`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to create vendor");
    },
  });

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader variant="standard" title="Add vendor" description="Create a new vendor record." />
        <Card className="p-6 text-sm text-muted-foreground">
          You need the vendors.manage permission to add vendors.{" "}
          <Link href="/vendors" className="text-primary hover:underline">
            Back to list
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="standard"
        title="Add vendor"
        description="Register a vendor for procurement and maintenance."
        breadcrumbs={[{ label: "Vendors", href: "/vendors" }, { label: "New" }]}
        actions={
          <Button variant="outline" size="md" asChild>
            <Link href="/vendors">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
        }
      />

      <CreateFormLayout
        aside={
          <>
            <CreateFormValidationCard requiredFields={["Vendor name"]} />
            <CreateFormTips
              tips={[
                "Registration and contact details help link contracts and purchase orders.",
                "Deactivate vendors instead of deleting when historical POs exist.",
              ]}
            />
          </>
        }
      >
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          className="flex flex-col gap-6"
          noValidate
        >
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Vendor details</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <FormField
                label="Vendor name"
                htmlFor="vendorName"
                required
                description="Legal or trading name used on contracts and purchase orders."
                error={fieldErrorMessage("vendorName", touchedFields, isSubmitted, errors)}
              >
                <Input
                  id="vendorName"
                  error={fieldHasError("vendorName", touchedFields, isSubmitted, errors)}
                  {...register("vendorName")}
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Registration number"
                  htmlFor="registrationNumber"
                  description="Company registration or tax identifier, if recorded."
                >
                  <Input id="registrationNumber" {...register("registrationNumber")} />
                </FormField>
                <FormField
                  label="Supplier code"
                  htmlFor="supplierCode"
                  description="SAP / supplier code shown on PO and LVO documents (optional)."
                >
                  <Input id="supplierCode" {...register("supplierCode")} />
                </FormField>
                <FormField label="Contact person" htmlFor="contactPerson" description="Primary vendor liaison.">
                  <Input id="contactPerson" {...register("contactPerson")} />
                </FormField>
                <FormField label="Phone" htmlFor="phone" description="Business phone number.">
                  <Input id="phone" {...register("phone")} />
                </FormField>
                <FormField
                  label="Email"
                  htmlFor="email"
                  description="Vendor billing or operations email."
                  error={fieldErrorMessage("email", touchedFields, isSubmitted, errors)}
                >
                  <Input
                    id="email"
                    type="email"
                    error={fieldHasError("email", touchedFields, isSubmitted, errors)}
                    {...register("email")}
                  />
                </FormField>
              </div>
              <FormField label="Address" htmlFor="address" description="Postal or office address (optional).">
                <Input id="address" {...register("address")} />
              </FormField>
            </CardContent>
          </Card>
          <CreateFormActions>
            <Button type="button" variant="outline" size="md" asChild>
              <Link href="/vendors">Cancel</Link>
            </Button>
            <Button type="submit" size="md" loading={mutation.isPending} disabled={mutation.isPending}>
              Create vendor
            </Button>
          </CreateFormActions>
        </form>
      </CreateFormLayout>
    </div>
  );
}
