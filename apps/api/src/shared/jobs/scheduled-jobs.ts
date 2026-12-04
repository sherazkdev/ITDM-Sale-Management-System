import type { PrismaClient } from "@prisma/client";
import type { Logger } from "pino";
import type { AppEnv } from "../config/env.js";

/**
 * Phase 05 (DEF-006) — in-process scheduler for reminder scans.
 *
 * - Runs once shortly after start-up, then every ITDMS_SCHEDULED_JOBS_INTERVAL_MINUTES.
 * - A PostgreSQL transaction-level advisory lock makes a run single-flight across processes
 *   (two API instances on the same database never scan concurrently).
 * - Scans are idempotent (dedupe keys), so a repeated or overlapping tick creates nothing new.
 * - Never runs under NODE_ENV=test; default on only in production.
 */
export const SCHEDULED_JOBS_LOCK_KEY = 72_150_001;

export type ScheduledJob = { name: string; run: (asOf: Date) => Promise<unknown> };

export function scheduledJobsEnabled(env: Pick<AppEnv, "NODE_ENV" | "ITDMS_SCHEDULED_JOBS">): boolean {
  if (env.NODE_ENV === "test") return false;
  if (env.ITDMS_SCHEDULED_JOBS === "1") return true;
  if (env.ITDMS_SCHEDULED_JOBS === "0") return false;
  return env.NODE_ENV === "production";
}

export async function runScheduledJobsOnce(
  prisma: PrismaClient,
  jobs: ScheduledJob[],
  logger: Pick<Logger, "info" | "error" | "warn">,
  asOf: Date = new Date(),
): Promise<{ ran: boolean; results: Record<string, unknown> }> {
  const results: Record<string, unknown> = {};
  const ran = await prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_try_advisory_xact_lock(${SCHEDULED_JOBS_LOCK_KEY}::bigint) AS locked`;
      if (!rows[0]?.locked) return false;
      for (const job of jobs) {
        try {
          results[job.name] = await job.run(asOf);
        } catch (err) {
          results[job.name] = { error: true };
          logger.error({ err, job: job.name }, "Scheduled job failed");
        }
      }
      return true;
    },
    { maxWait: 10_000, timeout: 15 * 60_000 },
  );
  if (ran) logger.info({ results }, "Scheduled jobs completed");
  else logger.info("Scheduled jobs skipped — another instance holds the lock");
  return { ran, results };
}

export function startScheduledJobs(deps: {
  prisma: PrismaClient;
  env: AppEnv;
  logger: Logger;
  jobs: ScheduledJob[];
}): { stop: () => void } {
  if (!scheduledJobsEnabled(deps.env)) {
    deps.logger.info("Scheduled jobs disabled (set ITDMS_SCHEDULED_JOBS=1 to enable outside production)");
    return { stop: () => undefined };
  }
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    runScheduledJobsOnce(deps.prisma, deps.jobs, deps.logger)
      .catch((err: unknown) => deps.logger.error({ err }, "Scheduled jobs tick failed"))
      .finally(() => {
        running = false;
      });
  };
  const intervalMs = deps.env.ITDMS_SCHEDULED_JOBS_INTERVAL_MINUTES * 60_000;
  const first = setTimeout(tick, 30_000);
  const timer = setInterval(tick, intervalMs);
  first.unref();
  timer.unref();
  deps.logger.info(
    { intervalMinutes: deps.env.ITDMS_SCHEDULED_JOBS_INTERVAL_MINUTES },
    "Scheduled jobs enabled (expiry + maintenance reminders)",
  );
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
}
