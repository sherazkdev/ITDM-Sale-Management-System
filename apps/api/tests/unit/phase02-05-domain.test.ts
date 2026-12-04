import { describe, expect, it } from "vitest";
import { classifyOrder } from "../../src/shared/domain/po-classification.js";
import { summarizeContractFinancials } from "../../src/shared/domain/contract-financials.js";
import {
  addCalendarMonthsClamped,
  daysUntil,
  isoDateOnly,
  scheduleDueDate,
  scheduleDueState,
  toDateOnlyUtc,
  todayInTimeZone,
} from "../../src/shared/domain/calendar-months.js";
import {
  canManuallyTransition,
  transitionRequiresReason,
} from "../../src/shared/domain/asset-status.js";
import { scheduledJobsEnabled } from "../../src/shared/jobs/scheduled-jobs.js";

describe("Phase 03 — LVO / PO classification", () => {
  it("USD 1,999.99 is an LVO and USD 2,000.00 is a standard PO (strictly below threshold)", () => {
    expect(classifyOrder({ totalAmount: "1999.99", currency: "USD" }).orderType).toBe("LVO");
    expect(classifyOrder({ totalAmount: "2000.00", currency: "USD" }).orderType).toBe("PO");
    expect(classifyOrder({ totalAmount: "2000.01", currency: "USD" }).orderType).toBe("PO");
  });

  it("never classifies an order with no saved lines (no $0 header classification)", () => {
    const r = classifyOrder({ totalAmount: 0, currency: "USD" });
    expect(r).toEqual({ orderType: null, usdEquivalentAmount: null, basis: "NO_LINES" });
  });

  it("PKR without a manual FX rate is left for review — no assumed rate", () => {
    const r = classifyOrder({ totalAmount: "500000", currency: "PKR" });
    expect(r.orderType).toBeNull();
    expect(r.basis).toBe("FX_REQUIRED");
  });

  it("PKR with a documented manual rate uses the USD equivalent", () => {
    // 1 PKR = 0.0036 USD → 500,000 PKR = 1,800 USD → LVO
    const lvo = classifyOrder({ totalAmount: "500000", currency: "PKR", fxRateToUsd: "0.0036" });
    expect(lvo.orderType).toBe("LVO");
    expect(lvo.usdEquivalentAmount?.toFixed(2)).toBe("1800.00");
    expect(lvo.basis).toBe("MANUAL_FX");
    const po = classifyOrder({ totalAmount: "600000", currency: "PKR", fxRateToUsd: "0.0036" });
    expect(po.orderType).toBe("PO");
  });

  it("rounds the USD equivalent half-up to cents before comparing", () => {
    // 1999.995 → 2000.00 → standard PO
    expect(classifyOrder({ totalAmount: "1999.995", currency: "EUR", fxRateToUsd: 1 }).orderType).toBe("PO");
    expect(classifyOrder({ totalAmount: "1999.994", currency: "EUR", fxRateToUsd: 1 }).orderType).toBe("LVO");
  });
});

describe("Phase 04 — contract financials", () => {
  it("worked example: $20,000 contract, $5,000 + $3,000 posted, $2,000 paid", () => {
    const s = summarizeContractFinancials({
      contractValue: "20000",
      contractCurrency: "USD",
      invoices: [
        { invoiceId: 1n, invoiceNumber: "A", currency: "USD", invoiceAmount: "5000", postedAt: new Date(), payments: [{ amount: "2000" }] },
        { invoiceId: 2n, invoiceNumber: "B", currency: "USD", invoiceAmount: "3000", postedAt: new Date(), payments: [] },
        { invoiceId: 3n, invoiceNumber: "C", currency: "USD", invoiceAmount: "9000", postedAt: null, payments: [] },
      ],
    });
    expect(s.postedInvoiced).toBe("8000.00");
    expect(s.remainingUninvoiced).toBe("12000.00");
    expect(s.paid).toBe("2000.00");
    expect(s.outstanding).toBe("6000.00");
    expect(s.draftInvoiced).toBe("9000.00");
    expect(s.overInvoiced).toBe(false);
  });

  it("a payment never reduces the remaining amount a second time", () => {
    const base = {
      contractValue: "1000",
      contractCurrency: "USD",
    };
    const unpaid = summarizeContractFinancials({
      ...base,
      invoices: [{ invoiceId: 1n, invoiceNumber: "A", currency: "USD", invoiceAmount: "400", postedAt: new Date(), payments: [] }],
    });
    const paid = summarizeContractFinancials({
      ...base,
      invoices: [{ invoiceId: 1n, invoiceNumber: "A", currency: "USD", invoiceAmount: "400", postedAt: new Date(), payments: [{ amount: "400" }] }],
    });
    expect(unpaid.remainingUninvoiced).toBe("600.00");
    expect(paid.remainingUninvoiced).toBe("600.00");
  });

  it("counts each invoice once even if joined rows repeat it", () => {
    const row = { invoiceId: 7n, invoiceNumber: "A", currency: "USD", invoiceAmount: "100", postedAt: new Date(), payments: [] };
    const s = summarizeContractFinancials({ contractValue: "500", contractCurrency: "USD", invoices: [row, row] });
    expect(s.postedInvoiced).toBe("100.00");
  });

  it("never sums different currencies into the contract remaining", () => {
    const s = summarizeContractFinancials({
      contractValue: "1000",
      contractCurrency: "USD",
      invoices: [{ invoiceId: 1n, invoiceNumber: "P", currency: "PKR", invoiceAmount: "50000", postedAt: new Date(), payments: [] }],
    });
    expect(s.remainingUninvoiced).toBe("1000.00");
    expect(s.otherCurrencies).toEqual(["PKR"]);
  });

  it("flags over-invoicing instead of hiding it", () => {
    const s = summarizeContractFinancials({
      contractValue: "100",
      contractCurrency: "USD",
      invoices: [{ invoiceId: 1n, invoiceNumber: "A", currency: "USD", invoiceAmount: "150", postedAt: new Date(), payments: [] }],
    });
    expect(s.overInvoiced).toBe(true);
    expect(s.remainingUninvoiced).toBe("-50.00");
  });
});

describe("Phase 05 — calendar-month schedules", () => {
  const d = (s: string) => toDateOnlyUtc(s);
  it("Jan 1 quarterly → Apr 1, Jul 1, Oct 1, Jan 1 (not +90 days)", () => {
    const due = [1, 2, 3, 4].map((n) => isoDateOnly(scheduleDueDate(d("2026-01-01"), 3, n)));
    expect(due).toEqual(["2026-04-01", "2026-07-01", "2026-10-01", "2027-01-01"]);
  });

  it("Jan 31 clamps to month end without drifting", () => {
    const due = [1, 2, 3, 4].map((n) => isoDateOnly(scheduleDueDate(d("2026-01-31"), 3, n)));
    expect(due).toEqual(["2026-04-30", "2026-07-31", "2026-10-31", "2027-01-31"]);
  });

  it("Nov 30 → Feb 28 / Feb 29 in a leap year → May 30", () => {
    expect(isoDateOnly(scheduleDueDate(d("2026-11-30"), 3, 1))).toBe("2027-02-28");
    expect(isoDateOnly(scheduleDueDate(d("2027-11-30"), 3, 1))).toBe("2028-02-29");
    expect(isoDateOnly(scheduleDueDate(d("2027-11-30"), 3, 2))).toBe("2028-05-30");
  });

  it("handles negative and multi-year offsets", () => {
    expect(isoDateOnly(addCalendarMonthsClamped(d("2026-03-31"), -1))).toBe("2026-02-28");
    expect(isoDateOnly(addCalendarMonthsClamped(d("2026-01-15"), 27))).toBe("2028-04-15");
  });

  it("due state: overdue, due soon within lead days, scheduled, inactive", () => {
    const asOf = d("2026-06-01");
    const base = { status: "ACTIVE", reminderLeadDays: 14, asOf };
    expect(scheduleDueState({ ...base, nextDueDate: d("2026-05-31") })).toBe("OVERDUE");
    expect(scheduleDueState({ ...base, nextDueDate: d("2026-06-01") })).toBe("DUE_SOON");
    expect(scheduleDueState({ ...base, nextDueDate: d("2026-06-15") })).toBe("DUE_SOON");
    expect(scheduleDueState({ ...base, nextDueDate: d("2026-06-16") })).toBe("SCHEDULED");
    expect(scheduleDueState({ ...base, status: "PAUSED", nextDueDate: d("2026-05-01") })).toBe("INACTIVE");
    expect(daysUntil(asOf, d("2026-05-29"))).toBe(-3);
  });

  it("today follows the organisation calendar, not UTC", () => {
    // 2026-06-01T20:00Z is already 2 June in Karachi (UTC+5)
    const now = new Date("2026-06-01T20:00:00.000Z");
    expect(isoDateOnly(todayInTimeZone("Asia/Karachi", now))).toBe("2026-06-02");
    expect(isoDateOnly(todayInTimeZone("UTC", now))).toBe("2026-06-01");
  });
});

describe("Phase 02 — asset status transitions", () => {
  it("allows only the documented manual transitions", () => {
    expect(canManuallyTransition("IN_STOCK", "UNDER_MAINTENANCE")).toBe(true);
    expect(canManuallyTransition("IN_STOCK", "DISPOSED")).toBe(true);
    expect(canManuallyTransition("UNDER_MAINTENANCE", "IN_STOCK")).toBe(true);
    expect(canManuallyTransition("ISSUED", "DISPOSED")).toBe(false);
    expect(canManuallyTransition("DISPOSED", "IN_STOCK")).toBe(false);
    expect(canManuallyTransition("WRITTEN_OFF", "IN_STOCK")).toBe(false);
    expect(canManuallyTransition("IN_STOCK", "ISSUED")).toBe(false);
  });

  it("requires a reason for dispose and write-off", () => {
    expect(transitionRequiresReason("DISPOSED")).toBe(true);
    expect(transitionRequiresReason("WRITTEN_OFF")).toBe(true);
    expect(transitionRequiresReason("UNDER_MAINTENANCE")).toBe(false);
  });
});

describe("Phase 05 — scheduler gate (DEF-006)", () => {
  it("never runs under test, defaults on only in production, explicit flag wins otherwise", () => {
    expect(scheduledJobsEnabled({ NODE_ENV: "test", ITDMS_SCHEDULED_JOBS: "1" })).toBe(false);
    expect(scheduledJobsEnabled({ NODE_ENV: "production", ITDMS_SCHEDULED_JOBS: undefined })).toBe(true);
    expect(scheduledJobsEnabled({ NODE_ENV: "production", ITDMS_SCHEDULED_JOBS: "0" })).toBe(false);
    expect(scheduledJobsEnabled({ NODE_ENV: "development", ITDMS_SCHEDULED_JOBS: undefined })).toBe(false);
    expect(scheduledJobsEnabled({ NODE_ENV: "development", ITDMS_SCHEDULED_JOBS: "1" })).toBe(true);
  });
});
