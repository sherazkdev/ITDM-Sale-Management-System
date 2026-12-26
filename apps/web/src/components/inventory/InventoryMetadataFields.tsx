"use client";

import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { UseFormRegisterReturn } from "react-hook-form";
import { ChevronDown } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SectionCard } from "@/components/common/SectionCard";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetchAssetCategories } from "@/lib/api/asset-categories";
import {
  inventoryIdentifierLabel,
  inventoryIdentifierSubcategories,
  inventorySubcategoryKey,
} from "@/lib/domain/inventory-identifier";

type InventoryMetadataFieldsProps = {
  fields: Record<
    | "type"
    | "subcategory"
    | "make"
    | "model"
    | "identifier"
    | "description"
    | "purchaseDate",
    UseFormRegisterReturn
  > & {
    purchaseCost?: UseFormRegisterReturn;
  };
  legacyType?: string;
  subcategory?: string;
  onSubcategorySelect: (categoryName: string) => void;
  errors?: Record<string, unknown>;
  category: "Fixed Asset" | "Consumable Items";
  identification: ReactNode;
  purchaseOrder: ReactNode;
  locationAndStock: ReactNode;
};

export function InventoryMetadataFields({
  fields,
  legacyType,
  subcategory,
  onSubcategorySelect,
  errors,
  category,
  identification,
  purchaseOrder,
  locationAndStock,
}: InventoryMetadataFieldsProps) {
  const id = useId();
  const [categorySearch, setCategorySearch] = useState("");
  const categories = useQuery({
    queryKey: ["asset-categories"],
    queryFn: fetchAssetCategories,
  });
  const choices = new Map<string, string>();
  for (const name of [
    ...(categories.data?.map((category) => category.categoryName) ?? []),
    ...inventoryIdentifierSubcategories,
  ]) {
    const key = inventorySubcategoryKey(name);
    if (!choices.has(key)) choices.set(key, name);
  }
  const categoryNames = [...choices.values()]
    .filter((name) =>
      inventorySubcategoryKey(name).includes(
        inventorySubcategoryKey(categorySearch),
      ),
    )
    .sort((left, right) => left.localeCompare(right));
  const error = (field: UseFormRegisterReturn) => {
    const entry = errors?.[field.name];
    return entry &&
      typeof entry === "object" &&
      "message" in entry &&
      typeof entry.message === "string"
      ? entry.message
      : undefined;
  };

  const grid = "grid min-w-0 gap-4 sm:grid-cols-2";
  return (
    <>
      <SectionCard title="Item classification">
        <div className={grid}>
          <FormField label="Category" htmlFor={id + "-category"}>
            <Input id={id + "-category"} value={category} readOnly />
          </FormField>
          <FormField
            label="Items Type"
            htmlFor={id + "-type"}
            error={error(fields.type)}
          >
            <NativeSelect id={id + "-type"} {...fields.type}>
              <option value="">
                {legacyType
                  ? `Existing classification: ${legacyType}`
                  : "Select items type"}
              </option>
              <option value="Software">Software</option>
              <option value="Hardware">Hardware</option>
            </NativeSelect>
          </FormField>
          <FormField
            label="Subcategory"
            htmlFor={id + "-subcategory"}
            error={error(fields.subcategory)}
            className="sm:col-span-2"
          >
            <div className="relative">
              <Input
                id={id + "-subcategory"}
                maxLength={128}
                className="pr-11"
                placeholder="Select or enter a subcategory"
                {...fields.subcategory}
                value={subcategory ?? ""}
              />
              <DropdownMenu
                modal={false}
                onOpenChange={() => setCategorySearch("")}
              >
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute inset-y-0 right-0 h-full"
                    aria-label="Choose subcategory"
                  >
                    <ChevronDown aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-72 max-w-[calc(100vw-2rem)] data-[state=closed]:!animate-none"
                >
                  <Input
                    aria-label="Search subcategories"
                    placeholder="Search subcategories"
                    className="mb-1"
                    value={categorySearch}
                    onChange={(event) => setCategorySearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" || event.key === "Tab") return;
                      event.stopPropagation();
                      if (event.key === "ArrowDown") {
                        event.preventDefault();
                        event.currentTarget.parentElement
                          ?.querySelector<HTMLElement>('[role="menuitem"]')
                          ?.focus();
                      }
                      if (event.key === "Enter") event.preventDefault();
                    }}
                  />
                  <div className="max-h-48 overflow-y-auto">
                    {categoryNames.length ? (
                      categoryNames.map((name) => (
                        <DropdownMenuItem
                          key={name}
                          onSelect={() => onSubcategorySelect(name)}
                          className="break-all"
                        >
                          {name}
                        </DropdownMenuItem>
                      ))
                    ) : (
                      <p className="px-2 py-2 text-sm text-muted-foreground">
                        No matches. Enter a new subcategory in the form.
                      </p>
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {categories.isError ? (
              <p role="status" className="text-xs text-muted-foreground">
                Saved subcategories could not be loaded. You can still enter a
                subcategory.
              </p>
            ) : null}
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Item identification">
        <div className={grid}>
          {identification}
          <FormField
            label={inventoryIdentifierLabel(subcategory)}
            htmlFor={id + "-identifier"}
            error={error(fields.identifier)}
          >
            <Input
              id={id + "-identifier"}
              maxLength={128}
              {...fields.identifier}
            />
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Product information">
        <div className={grid}>
          <FormField
            label="Make / Brand"
            htmlFor={id + "-make"}
            error={error(fields.make)}
          >
            <Input id={id + "-make"} maxLength={128} {...fields.make} />
          </FormField>
          <FormField
            label="Model"
            htmlFor={id + "-model"}
            error={error(fields.model)}
          >
            <Input id={id + "-model"} maxLength={128} {...fields.model} />
          </FormField>
          <FormField
            label="Description"
            htmlFor={id + "-description"}
            className="sm:col-span-2"
            error={error(fields.description)}
          >
            <textarea
              id={id + "-description"}
              rows={2}
              maxLength={4000}
              className="w-full rounded-lg border border-input bg-card p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...fields.description}
            />
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Purchase information">
        <div className={grid}>
          {purchaseOrder}
          <FormField
            label="Date of Purchase"
            htmlFor={id + "-purchaseDate"}
            error={error(fields.purchaseDate)}
          >
            <Input
              id={id + "-purchaseDate"}
              type="date"
              {...fields.purchaseDate}
            />
          </FormField>
          {fields.purchaseCost ? (
            <FormField
              label="Item Value / Price"
              htmlFor={id + "-purchaseCost"}
              error={error(fields.purchaseCost)}
            >
              <Input
                id={id + "-purchaseCost"}
                inputMode="decimal"
                {...fields.purchaseCost}
              />
            </FormField>
          ) : null}
        </div>
      </SectionCard>
      <SectionCard
        title={
          category === "Fixed Asset"
            ? "Location"
            : "Location and stock information"
        }
      >
        <div className={grid}>{locationAndStock}</div>
      </SectionCard>
    </>
  );
}
