"use client";

import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/** A failed query must never render an empty register or misleading zero totals. */
export function ListLoadBoundary({ isError, error, label, onRetry, children }: {
  isError: boolean;
  error: unknown;
  label: string;
  onRetry: () => unknown;
  children: ReactNode;
}) {
  if (!isError) return children;
  const apiError = error instanceof ApiClientError ? error : undefined;
  const message = apiError?.status === 401
    ? "Your session has expired. Sign in again to continue."
    : apiError?.status === 403
      ? "You do not have permission to view these records. Contact your administrator."
      : apiError?.status === 429
        ? "Too many requests. Wait a moment, then try again."
        : "Please try again. If the problem continues, contact your administrator.";
  return (
    <Card role="alert" className="p-4 text-sm text-destructive">
      <p>Unable to load {label}. {message}</p>
      {apiError?.requestId ? <p className="mt-1">Request reference: {apiError.requestId}</p> : null}
      <Button variant="link" className="h-auto p-0" onClick={() => onRetry()}>Retry</Button>
    </Card>
  );
}
