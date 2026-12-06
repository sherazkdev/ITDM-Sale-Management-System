"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { Pagination } from "@/components/common/Pagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { apiGetPage, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSearchParams } from "next/navigation";

type Result = { kind: string; id: string; label: string; reference: string; href: string };
const scopes = [["all", "All", "search.read"], ["employee", "Employee", "employees.read"], ["vendor", "Vendor", "vendors.read"], ["purchase-order", "Purchase Order", "purchaseOrders.read"], ["low-value-order", "Low Value Order", "purchaseOrders.read"], ["contract", "Contract", "contracts.read"], ["invoice", "Invoice", "invoices.read"], ["inventory", "Asset / Inventory", "assets.read"]] as const;
export default function GlobalSearchPage() {
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? params.get("po") ?? "");
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(1);
  const { session } = useAuth();
  const permissions = session.user?.permissions ?? [];
  const term = useDebouncedValue(search.trim());
  const result = useQuery({
    queryKey: ["global-search", term, scope, page, permissions],
    queryFn: ({ signal }) => apiGetPage<Result>(`/search?${new URLSearchParams({search: term, scope, page: String(page), pageSize: "20"})}`, { signal }),
    enabled: term.length > 0 && search.trim().length > 0,
    retry: false,
  });
  const items = search.trim() && term === search.trim() ? result.data?.data ?? [] : [];
  const total = result.data?.meta.total ?? 0;
  const groups = [...new Set(items.map(row => row.kind))];
  return <div className="page-stack">
    <PageHeader title="Global Search" description="Find employees, vendors, orders, contracts, invoices and inventory across authorized fields." />
    <SectionCard title="Search records">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input aria-label="Global search" value={search} maxLength={100} placeholder="Name, number, phone, asset code, serial or item description" onChange={e => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="Search scope" className="rounded-md border bg-background p-2" value={scope} onChange={e => {setScope(e.target.value); setPage(1);}}>
          {scopes.filter(([, , permission]) => permissions.includes(permission)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
    </SectionCard>
    {!search.trim() ? <p>Enter a search term to find records.</p> : result.isError ? <div role="alert" className="rounded border border-destructive/30 p-4">
      {result.error instanceof ApiClientError ? result.error.message : "Search could not be completed."} <Button onClick={() => result.refetch()}>Retry</Button>
    </div> : result.isFetching ? <p role="status">Searching...</p> : !items.length ? <p>No matching records.</p> : groups.map(kind => <SectionCard key={kind} title={kind.replaceAll("-", " ")}>
      <ul className="space-y-3">{items.filter(row => row.kind === kind).map(row => <li key={`${row.kind}:${row.id}`} className="flex flex-wrap items-center justify-between gap-2">
        <Link className="text-primary hover:underline" href={row.href}>{row.label} <span className="text-muted-foreground">{row.reference}</span></Link>
        {row.kind === "purchase-order" || row.kind === "low-value-order" ? <Link className="text-primary hover:underline" href={`/search/order?po=${encodeURIComponent(row.label)}`}>Linked records</Link> : null}
      </li>)}</ul>
    </SectionCard>)}
    {items.length > 0 ? <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / 20))} pageSize={20} total={total} onPageChange={setPage} itemLabel="results" /> : null}
  </div>;
}
