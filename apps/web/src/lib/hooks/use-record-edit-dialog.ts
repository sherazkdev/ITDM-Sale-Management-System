"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Opens an existing edit dialog when navigating from the record list. */
export function useRecordEditDialog(canOpen: boolean) {
  const requested = useSearchParams().get("edit") === "1";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!requested || !canOpen) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
    setOpen(true);
  }, [requested, canOpen]);

  return [open && canOpen, setOpen] as const;
}
