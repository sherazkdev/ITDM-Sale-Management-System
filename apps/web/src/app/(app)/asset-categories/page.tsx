"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FolderTree, Pencil } from "lucide-react";

import { ManagementActions } from "@/components/common/ManagementActions";
import { useManagementSelection } from "@/lib/hooks/use-management-selection";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/FormField";
import { fieldErrorMessage, fieldHasError } from "@/lib/forms/field-error";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import {
  createAssetCategory,
  fetchAssetCategories,
  updateAssetCategory,
  type AssetCategory,
} from "@/lib/api/asset-categories";
import {
  createAssetCategorySchema,
  type CreateAssetCategoryInput,
} from "@/lib/validators/asset";
import { ImportModal } from "@/components/data-management/ImportModal";
import { ExportMenu } from "@/components/data-management/ExportMenu";
import { ApiClientError } from "@/lib/api/client";
import { assetCategoryListCell } from "@/lib/list-entity-cells";

type CategoryFormValues = CreateAssetCategoryInput;

export default function AssetCategoriesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PermissionKeys.assetsManage);

  const [createOpen, setCreateOpen] = useState(false);
  const [editCategory, setEditCategory] = useState<AssetCategory | null>(null);

  const { data: categories = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["asset-categories"],
    queryFn: fetchAssetCategories,
  });
  const selection = useManagementSelection(categories.map((row) => row.categoryId));
  const selected = categories.find((row) => selection.ids.has(row.categoryId));

  const createForm = useForm<CategoryFormValues>({
    resolver: zodResolver(createAssetCategorySchema),
    mode: "onTouched",
    defaultValues: { categoryName: "", description: "" },
  });

  const editForm = useForm<CategoryFormValues>({
    resolver: zodResolver(createAssetCategorySchema),
    mode: "onTouched",
    values: editCategory
      ? {
          categoryName: editCategory.categoryName,
          description: editCategory.description ?? "",
        }
      : undefined,
  });

  const createMutation = useMutation({
    mutationFn: createAssetCategory,
    onSuccess: () => {
      toast.success("Category created");
      void queryClient.invalidateQueries({ queryKey: ["asset-categories"] });
      setCreateOpen(false);
      createForm.reset();
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Create failed");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: CategoryFormValues }) =>
      updateAssetCategory(id, input),
    onSuccess: () => {
      toast.success("Category updated");
      void queryClient.invalidateQueries({ queryKey: ["asset-categories"] });
      setEditCategory(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed");
    },
  });

  const columns: Column<AssetCategory>[] = [
    {
      key: "categoryName",
      header: "Name",
      cell: (c) => assetCategoryListCell(c),
    },
    {
      key: "description",
      header: "Description",
      cell: (c) => c.description ?? <span className="text-muted-foreground">—</span>,
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: "",
            cell: (c: AssetCategory) => (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditCategory(c);
                }}
              >
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
            ),
          } as Column<AssetCategory>,
        ]
      : []),
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Asset categories"
        description="Category taxonomy for the asset register."
        actionsAlignment="end"
        actions={
          canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <ImportModal entity="asset-categories" />
              <ExportMenu entity="asset-categories" />
              <ManagementActions entity="category" create={() => setCreateOpen(true)}
                selectedCount={selection.ids.size} edit={selected ? () => setEditCategory(selected) : undefined} />
            </div>
          ) : null
        }
      />

      {isError ? (
        <Card className="p-4 text-sm text-destructive">
          {error instanceof ApiClientError ? error.message : "Failed to load categories."}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <DataTable
          data={categories}
          columns={columns}
          selection={canManage ? selection : undefined}
          getRowId={(c) => c.categoryId}
          loading={isLoading}
          empty={
            <EmptyState
              icon={FolderTree}
              title="No categories"
              description="Create categories to classify assets."
            />
          }
        />
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New category</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            className="flex flex-col gap-4"
            noValidate
          >
            <FormField
              label="Name"
              htmlFor="create-name"
              required
              description="Short label used in asset registers and filters."
              error={fieldErrorMessage(
                "categoryName",
                createForm.formState.touchedFields,
                createForm.formState.isSubmitted,
                createForm.formState.errors,
              )}
            >
              <Input
                id="create-name"
                error={fieldHasError(
                  "categoryName",
                  createForm.formState.touchedFields,
                  createForm.formState.isSubmitted,
                  createForm.formState.errors,
                )}
                {...createForm.register("categoryName")}
              />
            </FormField>
            <FormField
              label="Description"
              htmlFor="create-desc"
              description="Optional context for auditors and asset managers."
            >
              <Input id="create-desc" {...createForm.register("description")} />
            </FormField>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={createMutation.isPending}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editCategory} onOpenChange={(open) => !open && setEditCategory(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit category</DialogTitle>
          </DialogHeader>
          {editCategory ? (
            <form
              onSubmit={editForm.handleSubmit((values) =>
                updateMutation.mutate({ id: editCategory.categoryId, input: values }),
              )}
              className="flex flex-col gap-4"
              noValidate
            >
              <FormField
                label="Name"
                htmlFor="edit-name"
                required
                description="Short label used in asset registers and filters."
                error={fieldErrorMessage(
                  "categoryName",
                  editForm.formState.touchedFields,
                  editForm.formState.isSubmitted,
                  editForm.formState.errors,
                )}
              >
                <Input
                  id="edit-name"
                  error={fieldHasError(
                    "categoryName",
                    editForm.formState.touchedFields,
                    editForm.formState.isSubmitted,
                    editForm.formState.errors,
                  )}
                  {...editForm.register("categoryName")}
                />
              </FormField>
              <FormField
                label="Description"
                htmlFor="edit-desc"
                description="Optional context for auditors and asset managers."
              >
                <Input id="edit-desc" {...editForm.register("description")} />
              </FormField>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setEditCategory(null)}>
                  Cancel
                </Button>
                <Button type="submit" loading={updateMutation.isPending}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
