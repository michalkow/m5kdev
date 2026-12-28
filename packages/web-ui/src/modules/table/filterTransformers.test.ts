import { CalendarDate } from "@internationalized/date";
import { dateFilterToRangeValue, transformFiltersFromHeroUI } from "./filterTransformers";

describe("transformFiltersFromHeroUI", () => {
  it.each(["between", "intersect"] as const)(
    "writes %s through the end of the selected UTC day",
    (method) => {
      const start = new CalendarDate(2026, 6, 1);
      const end = new CalendarDate(2026, 9, 1);
      const [filter] = transformFiltersFromHeroUI([
        {
          columnId: "startedAt",
          type: "date",
          value: { start, end },
          method: { value: method, label: method, component: "range" },
          endColumnId: "endedAt",
        },
      ]);

      expect(filter).toEqual({
        columnId: "startedAt",
        type: "date",
        method,
        value: "2026-06-01T00:00:00.000Z",
        valueTo: "2026-09-01T23:59:59.999Z",
        ...(method === "intersect" ? { endColumnId: "endedAt" } : {}),
      });
    }
  );
});

describe("dateFilterToRangeValue", () => {
  const filter = {
    columnId: "startedAt",
    type: "date",
    value: "2026-09-01T01:00:00+02:00",
  } as const;

  it("uses the UTC date for a single day and the epoch for a before range", () => {
    const day = new CalendarDate(2026, 8, 31);
    expect(dateFilterToRangeValue([{ ...filter, method: "on" }], "startedAt")).toEqual({
      start: day,
      end: day,
    });
    expect(dateFilterToRangeValue([{ ...filter, method: "before" }], "startedAt")).toEqual({
      start: new CalendarDate(1970, 1, 1),
      end: day,
    });
  });

  it.each(["between", "intersect"] as const)("requires two valid days for %s", (method) => {
    const range = { ...filter, method, valueTo: "2026-09-01T23:59:59.999Z" };
    expect(dateFilterToRangeValue([range], "startedAt")).toEqual({
      start: new CalendarDate(2026, 8, 31),
      end: new CalendarDate(2026, 9, 1),
    });
    expect(dateFilterToRangeValue([{ ...range, value: "invalid" }], "startedAt")).toBeNull();
    expect(dateFilterToRangeValue([{ ...range, valueTo: "invalid" }], "startedAt")).toBeNull();
    expect(dateFilterToRangeValue([{ ...filter, method }], "startedAt")).toBeNull();
  });
});
