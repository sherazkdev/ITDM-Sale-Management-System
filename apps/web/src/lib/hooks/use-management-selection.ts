"use client";

import { useEffect, useState } from "react";

const EMPTY_SELECTION: ReadonlySet<string> = new Set();

export type ManagementSelection = {
  ids: ReadonlySet<string>;
  setChecked: (ids: string[], checked: boolean) => void;
};

export function useManagementSelection(rowIds: string[]): ManagementSelection {
  const scope = rowIds.join(",");
  const [selection, setSelection] = useState({ scope, ids: EMPTY_SELECTION });

  useEffect(() => {
    setSelection((current) => current.scope === scope ? current : { scope, ids: EMPTY_SELECTION });
  }, [scope]);

  return {
    ids: selection.scope === scope ? selection.ids : EMPTY_SELECTION,
    setChecked(ids, checked) {
      setSelection((current) => {
        const next = new Set(current.scope === scope ? current.ids : EMPTY_SELECTION);
        for (const id of ids) {
          if (checked) next.add(id);
          else next.delete(id);
        }
        return { scope, ids: next };
      });
    },
  };
}
