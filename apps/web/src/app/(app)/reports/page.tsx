"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BarChart3, Download, FileJson } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { ExportDisclaimerNotice } from "@/components/reports/ExportDisclaimerNotice";
import { Button } from "@/components/ui/button";
import { FilterSelect } from "@/components/common/FilterSelect";
import {
  REPORT_DEFINITIONS,
  downloadReportExport,
  fetchReportJson,
  type ReportFormat,
  type ReportSlug,
} from "@/lib/api/reports";
import { REPORT_EXPORT_LIMIT_NOTE } from "@/lib/domain/report-export-limits";
import { fetchFinancialYears } from "@/lib/api/budgets";
import { useAuth } from "@/components/providers/AuthProvider";
import { PermissionKeys } from "@/lib/permissions";
import { ApiClientError } from "@/lib/api/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const EXPORT_FORMATS: Array<Exclude<ReportFormat, "json">> = ["csv", "pdf", "xlsx"];

export default function ReportsPage() {
  const { hasPermission } = useAuth();
  const reports = REPORT_DEFINITIONS.filter((report) =>
    (report.slug !== "complaints" || hasPermission(PermissionKeys.maintenanceRead)) &&
    (report.slug !== "invoices" || hasPermission(PermissionKeys.invoicesRead)),
  );
  const [financialYearId, setFinancialYearId] = useState("");
  const [previewSlug, setPreviewSlug] = useState<ReportSlug | null>(null);
  const [previewJson, setPreviewJson] = useState<unknown>(null);

  const yearsQuery = useQuery({
    queryKey: ["financial-years"],
    queryFn: fetchFinancialYears,
  });

  const previewMutation = useMutation({
    mutationFn: (slug: ReportSlug) =>
      fetchReportJson(slug, slug === "budget-utilization" ? financialYearId || undefined : undefined),
    onSuccess: (data, slug) => {
      setPreviewSlug(slug);
      setPreviewJson(data);
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Preview failed"),
  });

  const exportMutation = useMutation({
    mutationFn: ({
      slug,
      format,
    }: {
      slug: ReportSlug;
      format: Exclude<ReportFormat, "json">;
    }) =>
      downloadReportExport(
        slug,
        format,
        slug === "budget-utilization" ? financialYearId || undefined : undefined,
      ),
    onSuccess: (result) => {
      if (result.disclaimer) {
        toast.message("Provisional export downloaded", {
          description: "Header: NON-OFFICIAL-D12 — not an approved organizational template.",
        });
      } else {
        toast.success("Download started");
      }
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Export failed"),
  });

  return (
    <div className="page-stack">
      <PageHeader
        title="Reports & exports"
        description="Preview reports and download them in Excel, CSV or PDF format."
      />

      <ExportDisclaimerNotice />
      <p className="text-xs text-muted-foreground -mt-2">{REPORT_EXPORT_LIMIT_NOTE}</p>

      <SectionCard title="Budget report filter">
        <label className="text-xs font-medium text-muted-foreground block mb-2">Financial year (budget utilization only)</label>
        <FilterSelect
          value={financialYearId}
          onChange={setFinancialYearId}
          placeholder="All years (default)"
          options={(yearsQuery.data ?? []).map((y) => ({
            value: y.financialYearId,
            label: y.yearName,
          }))}
          aria-label="Financial year"
        />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        {reports.map((report) => (
          <SectionCard key={report.slug} title={report.title}>
            <p className="text-sm text-muted-foreground mb-2">{report.description}</p>
            <p className="text-xs text-muted-foreground mb-4">
              Excel/CSV downloads use the same column set as JSON preview (register cap applies).
            </p>
            {report.inventoryAlias && (
              <p className="text-xs text-muted-foreground mb-3">
                Inventory-style reporting uses the asset register endpoint until a separate inventory report exists.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={previewMutation.isPending}
                onClick={() => previewMutation.mutate(report.slug)}
              >
                <FileJson className="h-4 w-4 mr-1" />
                Preview JSON
              </Button>
              {EXPORT_FORMATS.map((format) => (
                <Button
                  key={format}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={exportMutation.isPending}
                  aria-busy={exportMutation.isPending}
                  onClick={() => exportMutation.mutate({ slug: report.slug, format })}
                >
                  <Download className="h-4 w-4 mr-1" />
                  {format.toUpperCase()}
                </Button>
              ))}
            </div>
          </SectionCard>
        ))}
      </div>

      {!reports.length && (
        <SectionCard title="No reports">
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            No report endpoints configured.
          </p>
        </SectionCard>
      )}

      <Dialog open={previewSlug !== null} onOpenChange={(open) => !open && setPreviewSlug(null)}>
        <DialogContent className="flex max-h-[80dvh] w-[calc(100%-24px)] max-w-3xl flex-col">
          <DialogHeader className="shrink-0 pr-6">
            <DialogTitle>JSON preview — {previewSlug}</DialogTitle>
          </DialogHeader>
          <pre className="min-h-0 min-w-0 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs [overflow-wrap:anywhere]">{JSON.stringify(previewJson, null, 2)}</pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
