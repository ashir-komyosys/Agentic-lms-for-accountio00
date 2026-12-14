import { describe, expect, it } from "vitest";
import { calendarDateKeys, karachiDateKey, shiftCalendarMonth } from "@/lib/schedule/calendar";

describe("Karachi academic calendar", () => {
  it("uses Karachi local dates when a UTC timestamp crosses midnight", () => {
    expect(karachiDateKey("2026-12-11T20:30:00.000Z")).toBe("2026-12-12");
  });

  it("builds Monday-first weekly dates containing the selected Sunday", () => {
    expect(calendarDateKeys("2026-12-13", "WEEK")).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
  });

  it("builds a complete Monday-first month grid across year boundaries", () => {
    const days = calendarDateKeys("2026-12-12", "MONTH");
    expect(days).toHaveLength(35);
    expect(days[0]).toBe("2026-11-30");
    expect(days.at(-1)).toBe("2027-01-03");
    expect(days.filter((day) => day.startsWith("2026-12"))).toHaveLength(31);
  });

  it("keeps month navigation on a valid day when the next month is shorter", () => {
    expect(shiftCalendarMonth("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftCalendarMonth("2026-03-31", -1)).toBe("2026-02-28");
  });
});
