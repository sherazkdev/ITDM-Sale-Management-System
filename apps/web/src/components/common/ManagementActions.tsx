"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, UserPlus, UserRoundPen, Zap } from "lucide-react";
import { EditRecordPicker, type EditRecordSource } from "@/components/common/EditRecordPicker";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Action = string | (() => void);

type Props = {
  entity: string;
  create?: Action;
  editSource?: EditRecordSource;
  selectedCount?: number;
  editUnavailable?: string;
};

export function ManagementActions({ entity, create, editSource, selectedCount = 0, editUnavailable }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(true);
  function closePicker(restore = true) {
    restoreFocus.current = restore;
    setPickerOpen(false);
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          ref={trigger}
          className="group inline-flex h-10 items-center gap-2.5 rounded-[10px] border border-red-800/30
            bg-gradient-to-b from-[#df402a] to-[#be2714] px-4 text-sm font-semibold text-white
            shadow-[0_3px_8px_#ad261c40] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2
            focus-visible:ring-[#e56b5c] focus-visible:ring-offset-2 data-[state=open]:ring-2 data-[state=open]:ring-[#f5b9ae]"
        >
          <Zap className="size-4" aria-hidden />
          actions
          <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12}
          className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-[272px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[13px] border-slate-200 bg-white p-1.5
            text-slate-900 shadow-[0_13px_26px_#0f172a33] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <DropdownMenuLabel className="px-2.5 pb-1.5 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
            Quick actions
          </DropdownMenuLabel>
          {create ? (
            <DropdownMenuItem asChild={typeof create === "string"} onSelect={typeof create === "function" ? create : undefined}
              className="cursor-pointer gap-2.5 rounded-lg border border-[#f7cfc6] bg-[#fff3f0] p-2
                focus:bg-[#ffe7e1] focus:text-slate-900 dark:border-red-800 dark:bg-red-950/50 dark:focus:bg-red-950 dark:focus:text-slate-100"
            >
              <ActionContent href={typeof create === "string" ? create : undefined}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-b from-[#e43d27] to-[#c22b17] text-white shadow-sm">
                  <UserPlus className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">add new {entity}</span>
                  <span className="block text-[11px] text-slate-600 dark:text-slate-300">open the add {entity} form</span>
                </span>
                <ChevronRight className="size-3.5 shrink-0 text-[#ca321d] dark:text-red-300" aria-hidden />
              </ActionContent>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem disabled={!editSource} onSelect={() => setPickerOpen(true)}
            className="mt-1 gap-2.5 rounded-lg p-2 focus:bg-slate-100 focus:text-slate-900
              data-[disabled]:opacity-100 dark:focus:bg-slate-800 dark:focus:text-slate-100"
          >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <UserRoundPen className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center justify-between gap-x-1">
                  <span className="font-semibold">edit {entity}</span>
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {selectedCount} selected
                  </span>
                </span>
                <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                  {editSource ? `search and choose one ${entity}` : editUnavailable}
                </span>
              </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {pickerOpen && editSource ? (
        <EditRecordPicker source={editSource} entity={entity} close={closePicker} onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (restoreFocus.current) requestAnimationFrame(() => trigger.current?.focus());
        }} />
      ) : null}
    </>
  );
}

function ActionContent({ href, children, ...props }: React.ComponentPropsWithoutRef<"a">) {
  if (href) return <Link href={href} {...props}>{children}</Link>;
  return <span className="contents">{children}</span>;
}
