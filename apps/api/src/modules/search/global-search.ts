import { Prisma, type PrismaClient } from "@prisma/client";
import { employeeSearchPredicate, searchPattern } from "./field-search.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { PermissionKeys as P } from "../../shared/auth/permissions.js";

export const searchScopes = ["all", "employee", "vendor", "purchase-order", "low-value-order", "contract", "invoice", "inventory"] as const;
export async function globalSearch(db: PrismaClient, input: { search: string; scope: string; page: number; pageSize: number }, permissions: Set<string>) {
  const { search, scope, page, pageSize } = input;
  if (!search) return { items: [], total: 0, page, pageSize };
  const pattern = searchPattern(search);
  const digits = /^\+?[0-9\s().-]+$/.test(search) ? search.replace(/[^0-9]/g, "") : "";
  const queries: Prisma.Sql[] = [];
  const allowed = (kind: string, permission: string) => (scope === "all" || scope === kind) && permissions.has(permission);
  if (allowed("employee", P.employeesRead)) queries.push(Prisma.sql`SELECT 'employee' AS kind, employee_id::text AS id, full_name AS label, employee_number AS reference, '/employees/' || employee_id AS href FROM employees WHERE ${employeeSearchPredicate(search, "all", permissions.has(P.employeesPersonalRead))}`);
  if (allowed("vendor", P.vendorsRead)) queries.push(Prisma.sql`SELECT 'vendor' AS kind, vendor_id::text AS id, vendor_name AS label, coalesce(registration_number, supplier_code, '') AS reference, '/vendors/' || vendor_id AS href FROM vendors WHERE vendor_name ILIKE ${pattern} OR registration_number ILIKE ${pattern} OR supplier_code ILIKE ${pattern} OR contact_person ILIKE ${pattern} OR email ILIKE ${pattern} OR (${digits !== ''} AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') LIKE ${`%${digits}%`})`);
  for (const [kind, type, route] of [["purchase-order", "PO", "purchase-orders"], ["low-value-order", "LVO", "low-value-orders"]]) {
    if (allowed(kind!, P.purchaseOrdersRead)) queries.push(Prisma.sql`SELECT ${kind}::text AS kind, p.purchase_order_id::text AS id, p.po_number AS label, coalesce(p.subject, '') AS reference, ${'/' + route + '/'} || p.purchase_order_id AS href FROM purchase_orders p WHERE (p.order_type = ${type} OR (${type === 'PO'} AND p.order_type IS NULL)) AND (p.po_number ILIKE ${pattern} OR p.subject ILIKE ${pattern} OR p.quotation_reference ILIKE ${pattern} OR EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.purchase_order_id = p.purchase_order_id AND l.description ILIKE ${pattern}))`);
  }
  if (allowed("contract", P.contractsRead)) queries.push(Prisma.sql`SELECT 'contract' AS kind, contract_id::text AS id, contract_number AS label, coalesce(renewal_status, '') AS reference, '/contracts/' || contract_id AS href FROM contracts WHERE contract_number ILIKE ${pattern}`);
  if (allowed("invoice", P.invoicesRead)) queries.push(Prisma.sql`SELECT 'invoice' AS kind, invoice_id::text AS id, invoice_number AS label, payment_status AS reference, '/invoices/' || invoice_id AS href FROM invoices WHERE invoice_number ILIKE ${pattern}`);
  if (allowed("inventory", P.assetsRead)) {
    queries.push(Prisma.sql`SELECT 'asset' AS kind, asset_id::text AS id, asset_name AS label, asset_code AS reference, '/assets/' || asset_id AS href FROM assets WHERE asset_name ILIKE ${pattern} OR asset_code ILIKE ${pattern} OR serial_number ILIKE ${pattern}`);
    queries.push(Prisma.sql`SELECT 'non-asset' AS kind, stock_item_id::text AS id, item_name AS label, stock_code AS reference, '/assets/non-asset/' || stock_item_id AS href FROM non_asset_stock_items WHERE item_name ILIKE ${pattern} OR stock_code ILIKE ${pattern}`);
  }
  if (!queries.length) return { items: [], total: 0, page, pageSize };
  const union = Prisma.join(queries, ' UNION ALL ');
  const [items, counts] = await db.$transaction([
    db.$queryRaw<{kind: string; id: string; label: string; reference: string; href: string}[]>(Prisma.sql`SELECT * FROM (${union}) results ORDER BY CASE WHEN lower(label) = lower(${search}) OR lower(reference) = lower(${search}) THEN 0 ELSE 1 END, kind, lower(label), id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    db.$queryRaw<{total: bigint}[]>(Prisma.sql`SELECT count(*) AS total FROM (${union}) results`),
  ]).catch((error: unknown) => {
    // PostgreSQL rejects UTF-8 input it cannot convert to a legacy server encoding.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2010" &&
        error.meta?.code === "22P05" && typeof error.meta.message === "string" &&
        error.meta.message.includes('in encoding "UTF8" has no equivalent in encoding')) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR, "This database cannot represent one or more characters in the search term.", 422,
        { cause: error },
      );
    }
    throw error;
  });
  return { items, total: Number(counts[0]?.total ?? 0), page, pageSize };
}
