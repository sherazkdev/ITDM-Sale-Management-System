"use client";

import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Pencil, Search, UserRoundPen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

export type EditRecord = {
  id: string;
  name: string;
  identifier?: string;
  details?: string;
  edit?: string | (() => void);
  unavailable?: string;
};

export type EditRecordPage = { rows: EditRecord[]; total: number; pageSize: number };

export type EditRecordSource = {
  key: string;
  collectionLabel?: string;
  searchPlaceholder?: string;
  options?: { value: string; label: string }[];
  initialOption?: string;
  load: (search: string, page: number, option?: string) => Promise<EditRecordPage>;
};

const avatarColors = [
  "bg-orange-100 text-orange-800", "bg-violet-100 text-violet-800",
  "bg-blue-100 text-blue-800", "bg-pink-100 text-pink-800", "bg-emerald-100 text-emerald-800",
];

export function EditRecordPicker({ entity, source, close, onCloseAutoFocus }: {
  entity: string;
  source: EditRecordSource;
  close: (restoreFocus?: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const router = useRouter();
  const radioGroup = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [option, setOption] = useState(source.initialOption ?? source.options?.[0]?.value);
  const [selectedId, select] = useState<string>();
  const term = useDebouncedValue(search.trim());
  const result = useQuery({
    queryKey: ["edit-record-picker", source.key, term, page, option],
    queryFn: () => source.load(term, page, option),
    staleTime: 0,
  });
  const refreshing = search.trim() !== term || result.isFetching;
  const rows = result.data?.rows ?? [];
  const selected = rows.find((row) => row.id === selectedId);
  const nextPage = Boolean(result.data && page * result.data.pageSize < result.data.total);

  function goToPage(number: number) {
    select(undefined);
    setPage(number);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent
        className="flex max-h-[min(calc(100dvh-16px),720px)] w-[calc(100%-24px)] max-w-[650px] flex-col gap-0 overflow-y-auto overscroll-contain rounded-2xl p-0 shadow-2xl sm:max-h-[min(88dvh,720px)] [&>button:last-child]:rounded-lg [&>button:last-child]:border [&>button:last-child]:p-2"
        onOpenAutoFocus={(event) => { event.preventDefault(); searchInput.current?.focus(); }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className="flex shrink-0 items-start gap-3 border-b px-4 py-3 pr-14 sm:px-6 sm:py-5 sm:pr-14 [@media(max-height:420px)]:py-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-b from-[#df402a] to-[#be2714] text-white shadow-md sm:size-11">
            <UserRoundPen className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <DialogTitle className="leading-snug">select {entity} to edit</DialogTitle>
            <DialogDescription className="mt-1 [@media(max-height:420px)]:sr-only">Choose one record to edit.</DialogDescription>
          </div>
        </div>
        <div className={cn("grid shrink-0 items-center gap-2 px-4 pb-2 pt-3 sm:px-6 sm:pt-4 [@media(max-height:420px)]:gap-1 [@media(max-height:420px)]:pb-1 [@media(max-height:420px)]:pt-2",
          source.options && "sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]")}>
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input ref={searchInput} aria-label={`Search ${entity} records`} value={search} maxLength={100}
              onChange={(event) => { setSearch(event.target.value); goToPage(1); }}
              placeholder={source.searchPlaceholder ?? "search by name or identifier…"}
              className="h-11 rounded-xl pl-9 focus-visible:border-[#d23924] focus-visible:ring-[#f2b7ae] [@media(max-height:420px)]:h-9" />
          </div>
          {source.options ? (
            <NativeSelect aria-label="Record type" className="[@media(max-height:420px)]:h-9" value={option} onChange={(event) => { setOption(event.target.value); goToPage(1); }}>
              {source.options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </NativeSelect>
          ) : null}
        </div>
        <div className="min-h-20 flex-1 overflow-y-auto px-3 pb-3 sm:px-4">
          <p className="px-2 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground" aria-live="polite">
            {refreshing ? "Loading records…" : result.isError ? "Records unavailable" : `${term ? "Matching" : "All"} ${source.collectionLabel ?? "records"} (${result.data?.total ?? 0})`}
          </p>
          {result.isError ? <Button variant="outline" onClick={() => void result.refetch()}>Retry loading records</Button> : null}
          {!refreshing && !result.isError && !rows.length ? <p className="px-2 py-4 text-sm text-muted-foreground">No matching records.</p> : null}
          {!refreshing && !result.isError ? (
            <fieldset className="space-y-1">
              <legend className="sr-only">Choose one record</legend>
              {rows.map((row, index) => (
                <label key={row.id} className={cn("flex items-center gap-3 rounded-xl border border-transparent px-2 py-2.5 sm:px-3",
                  row.edit ? "cursor-pointer" : "opacity-60",
                  row.id === selectedId
                    ? "border-[#f6c9bf] bg-[#fff3f0] dark:border-red-800 dark:bg-red-950/50"
                    : row.edit && "hover:bg-muted/60")}>
                  <input type="radio" name={radioGroup} value={row.id} checked={row.id === selectedId}
                    onChange={() => select(row.id)} disabled={!row.edit} className="size-4 shrink-0 accent-[#cf321e]" />
                  <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold sm:size-10", avatarColors[index % avatarColors.length])}>
                    {row.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-semibold">{row.name}</span>
                    {row.unavailable || row.details ? <span className="block break-words text-xs text-muted-foreground">{row.unavailable ?? row.details}</span> : null}
                  </span>
                  {row.identifier ? <span className="max-w-[38%] break-all rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{row.identifier}</span> : null}
                </label>
              ))}
            </fieldset>
          ) : null}
        </div>
        {page > 1 || nextPage ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t px-4 py-1.5">
            <Button size="sm" variant="ghost" disabled={page === 1 || refreshing} onClick={() => goToPage(page - 1)}>Previous</Button>
            <span className="text-xs text-muted-foreground">Page {page}</span>
            <Button size="sm" variant="ghost" disabled={!nextPage || refreshing} onClick={() => goToPage(page + 1)}>Next</Button>
          </div>
        ) : null}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/40 px-4 py-3 sm:px-6 [@media(max-height:420px)]:px-3 [@media(max-height:420px)]:py-2">
          <div className="mr-auto flex w-full min-w-0 flex-wrap items-center gap-2 text-sm sm:w-auto sm:flex-1 [@media(max-height:420px)]:w-auto" aria-live="polite">
            <span className="whitespace-nowrap rounded-full bg-[#fbe5df] px-2 py-1 text-xs font-semibold text-[#ac2916]">{selected ? 1 : 0} selected</span>
            {selected ? <span className="min-w-0 font-medium [overflow-wrap:anywhere] [@media(max-height:420px)]:sr-only">{selected.name}{selected.identifier ? ` · ${selected.identifier}` : ""}</span> : null}
          </div>
          <Button variant="outline" className="[@media(max-height:420px)]:h-9 [@media(max-height:420px)]:px-2" onClick={() => close()}>cancel</Button>
          <Button disabled={!selected?.edit || refreshing || result.isError} onClick={() => {
            if (!selected?.edit || refreshing || result.isError) return;
            close(false);
            if (typeof selected.edit === "string") router.push(selected.edit);
            else selected.edit();
          }} className="bg-gradient-to-b from-[#df402a] to-[#be2714] text-white hover:brightness-95 [@media(max-height:420px)]:h-9 [@media(max-height:420px)]:px-2">
            <Pencil className="size-4" aria-hidden /> edit selected
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
