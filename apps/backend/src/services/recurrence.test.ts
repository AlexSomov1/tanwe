import { describe, it, expect } from "vitest";
import { expandOccurrences, validateRange, type RecurringEvent } from "./recurrence.js";
const event = (startsAt: string, recurrence: RecurringEvent["recurrence"], end: string | null = null): RecurringEvent => ({ id: "test", startsAt: new Date(startsAt), recurrence, recurrenceEnd: end ? new Date(end) : null });
const dates = (e: RecurringEvent, from: string, to: string) => expandOccurrences(e, new Date(from), new Date(to)).map(x => x.occurrenceAt.toISOString());
describe("calendar recurrence", () => {
  it("clamps the 31st without drifting in March", () => {
    expect(dates(event("2025-01-31T12:00:00Z", "MONTHLY"), "2025-01-01", "2025-03-31T23:00:00Z")).toEqual(["2025-01-31T12:00:00.000Z", "2025-02-28T12:00:00.000Z", "2025-03-31T12:00:00.000Z"]);
  });
  it("clamps leap day and restores it in the next leap year", () => {
    const e = event("2024-02-29T12:00:00Z", "YEARLY");
    expect(dates(e, "2025-01-01", "2025-12-31")).toEqual(["2025-02-28T12:00:00.000Z"]);
    expect(dates(e, "2028-01-01", "2028-12-31")).toEqual(["2028-02-29T12:00:00.000Z"]);
  });
  it("includes both range boundaries", () => {
    expect(dates(event("2026-01-01T12:00:00Z", "WEEKLY"), "2026-01-01T12:00:00Z", "2026-01-08T12:00:00Z")).toHaveLength(2);
  });
  it("includes recurrenceEnd but stops afterwards", () => {
    expect(dates(event("2026-01-01T12:00:00Z", "WEEKLY", "2026-01-08T12:00:00Z"), "2026-01-01", "2026-02-01")).toHaveLength(2);
  });
  it("does not emit before the start or repeat NONE", () => {
    expect(dates(event("2026-02-01T12:00:00Z", "MONTHLY"), "2026-01-01", "2026-01-31")).toEqual([]);
    expect(dates(event("2026-01-01T12:00:00Z", "NONE"), "2026-01-02", "2026-02-01")).toEqual([]);
  });
  it("uses Moscow day for all-day events near UTC midnight", () => {
    expect(dates(event("2025-01-30T21:00:00Z", "MONTHLY"), "2025-02-01", "2025-03-31")).toEqual(["2025-02-27T21:00:00.000Z", "2025-03-30T21:00:00.000Z"]);
  });
  it("jumps to a distant requested year", () => {
    expect(dates(event("2000-09-15T16:00:00Z", "YEARLY"), "2040-01-01", "2040-12-31")).toEqual(["2040-09-15T16:00:00.000Z"]);
  });
  it("rejects inverted and excessive ranges", () => {
    expect(() => validateRange(new Date("2026-01-02"), new Date("2026-01-01"))).toThrow();
    expect(() => validateRange(new Date("2026-01-01"), new Date("2028-01-02"))).toThrow();
  });
});
