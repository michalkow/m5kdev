import type { DateValue } from "@react-types/calendar";
import type { RangeValue, Selection } from "@react-types/shared";

function firstSelectedKey(selection: Selection): string | undefined {
  if (selection == null || selection === "all") return undefined;
  const first = (selection as Set<unknown>).values().next().value;
  return first == null ? undefined : String(first);
}

import { CalendarDate, getLocalTimeZone, today } from "@internationalized/date";
import type { QueryFilter, QueryFilters } from "@m5kdev/commons/modules/schemas/query.schema";
import type { ColumnDataType, FilterMethod } from "@m5kdev/commons/modules/table/filter.types";
import { DateTime } from "luxon";
import type { CalendarDay, FilterColumn } from "./filter.types";

export type FilterValue =
  | string
  | number
  | string[]
  | DateValue
  | RangeValue<DateValue>
  | boolean
  | Selection
  | null;

export interface HeroUIFilter {
  columnId: string;
  type: ColumnDataType | null;
  value: FilterValue;
  method: FilterMethod | null;
  options?: { label: string; value: string }[] | null;
  endColumnId?: string | null;
  periodStartColumnId?: string | null;
  periodEndColumnId?: string | null;
}

/**
 * Convert CalendarDate to UTC ISO string at midnight UTC
 */
export const calendarDateToUTC = (date: CalendarDay): string => {
  return DateTime.utc(date.year, date.month, date.day).toISO() ?? "";
};

/**
 * Convert CalendarDate to end of day UTC ISO string
 */
export const calendarDateToEndOfDayUTC = (date: CalendarDay): string => {
  return DateTime.utc(date.year, date.month, date.day).endOf("day").toISO() ?? "";
};

/**
 * Parse UTC ISO string to CalendarDate (preserves UTC date, no timezone shift)
 */
const parseUTCToCalendarDate = (isoString: string): CalendarDate | null => {
  try {
    const dt = DateTime.fromISO(isoString, { zone: "utc" });
    if (!dt.isValid) return null;
    return new CalendarDate(dt.year, dt.month, dt.day);
  } catch {
    return null;
  }
};

/**
 * Convert any date filter method from URL to a RangeValue for DateRangePicker
 * Handles: on, before, after, between, intersect
 * Parses UTC ISO strings as UTC to avoid timezone shifts
 */
export const dateFilterToRangeValue = (
  filters: QueryFilters | undefined,
  columnId: string
): RangeValue<DateValue> | null => {
  if (!filters) return null;

  const filter = filters.find((f) => f.columnId === columnId);
  if (!filter || filter.type !== "date") return null;

  if (typeof filter.value !== "string" || !filter.value) return null;
  const day = parseUTCToCalendarDate(filter.value);
  if (!day) return null;

  switch (filter.method) {
    case "on":
      return { start: day, end: day };
    case "before":
      return { start: new CalendarDate(1970, 1, 1), end: day };
    case "after":
      return { start: day, end: today(getLocalTimeZone()) };
    case "between":
    case "intersect": {
      const end = filter.valueTo && parseUTCToCalendarDate(filter.valueTo);
      return end ? { start: day, end } : null;
    }
    default:
      return null;
  }
};

/**
 * Transform filters from backend format (QueryFilter[]) to HeroUI format (HeroUIFilter[])
 * Used when loading filters from URL/backend to populate HeroUI components
 */
export const transformFiltersToHeroUI = (
  filtersToTransform: QueryFilters,
  columnsMap: Map<string, FilterColumn>,
  filterMethods: Record<ColumnDataType, FilterMethod[]>
): HeroUIFilter[] => {
  return filtersToTransform.map((filter) => {
    let value: FilterValue = null;
    let columnId = filter.columnId;

    // An intersect filter on two real columns can be edited as one Period column.
    if (filter.type === "date" && filter.method === "intersect" && filter.endColumnId) {
      const periodColumnId = `${filter.columnId}__period`;
      if (columnsMap.has(periodColumnId)) columnId = periodColumnId;
    }

    let method = filterMethods[filter.type]?.find((item) => item.value === filter.method) ?? null;
    if (!method && (filter.method === "isEmpty" || filter.method === "isNotEmpty")) {
      method = {
        value: filter.method,
        label: filter.method === "isEmpty" ? "Is Empty" : "Is Not Empty",
        component: null,
      };
    }

    switch (filter.type) {
      case "date":
        if (filter.method === "between" || filter.method === "intersect") {
          value = dateFilterToRangeValue([filter], filter.columnId);
        } else if (typeof filter.value === "string" && filter.value) {
          value = parseUTCToCalendarDate(filter.value);
        }
        break;
      case "enum":
        if (filter.method === "oneOf" && Array.isArray(filter.value)) {
          value = new Set(filter.value) as Selection;
        } else {
          // Single select: string to Selection with currentKey
          const selection = new Set([filter.value as string]) as Selection;
          Object.defineProperty(selection, "currentKey", {
            value: filter.value as string,
            writable: true,
            enumerable: false,
            configurable: true,
          });
          value = selection;
        }
        break;
      case "jsonArray":
        if (filter.method === "oneOf" && Array.isArray(filter.value)) {
          value = new Set(filter.value) as Selection;
        } else if (Array.isArray(filter.value) && filter.value.length > 0) {
          const first = filter.value[0] as string;
          const selection = new Set([first]) as Selection;
          Object.defineProperty(selection, "currentKey", {
            value: first,
            writable: true,
            enumerable: false,
            configurable: true,
          });
          value = selection;
        } else {
          value = filter.value;
        }
        break;
      default:
        value = filter.value;
    }

    const column = columnsMap.get(columnId);
    return {
      columnId,
      type: filter.type,
      value,
      method,
      options: column?.options ?? null,
      endColumnId: column?.endColumnId ?? null,
      periodStartColumnId: column?.periodStartColumnId ?? null,
      periodEndColumnId: column?.periodEndColumnId ?? null,
    };
  });
};

/**
 * Transform filters from HeroUI format (HeroUIFilter[]) to backend format (QueryFilter[])
 * Used when applying filters to send to backend/URL
 */
export const transformFiltersFromHeroUI = (filters: HeroUIFilter[]): QueryFilters => {
  const filtersToApply: QueryFilters = [];

  for (const filter of filters) {
    let value: FilterValue | undefined;
    let valueTo: FilterValue | undefined;

    // Handle isEmpty/isNotEmpty methods - they don't need a value
    if (filter.method?.value === "isEmpty" || filter.method?.value === "isNotEmpty") {
      if (filter.columnId === "") continue;

      const result: QueryFilter = {
        columnId: filter.columnId,
        type: filter.type as ColumnDataType,
        method: filter.method.value,
        value: "",
      };
      filtersToApply.push(result);
      continue;
    }

    // Handle Period pseudo-column: map to intersect on real columns
    const isPeriodColumn = filter.columnId.endsWith("__period");
    const actualColumnId =
      isPeriodColumn && filter.periodStartColumnId ? filter.periodStartColumnId : filter.columnId;
    const actualEndColumnId =
      isPeriodColumn && filter.periodEndColumnId ? filter.periodEndColumnId : filter.endColumnId;

    switch (filter.type) {
      case "date": {
        const date = filter.value;
        if (!date || typeof date !== "object") break;
        if (
          filter.method?.value === "between" ||
          filter.method?.value === "intersect" ||
          isPeriodColumn
        ) {
          if ("start" in date && date.start && date.end) {
            value = calendarDateToUTC(date.start);
            valueTo = calendarDateToEndOfDayUTC(date.end);
          }
        } else if ("year" in date && date.year) {
          value = calendarDateToUTC(date);
        }
        break;
      }
      case "enum": {
        const selection = filter.value as Selection;
        if (selection) {
          value =
            filter.method?.value === "oneOf"
              ? Array.from(selection).map(String)
              : String(firstSelectedKey(selection) ?? "");
        }
        break;
      }
      case "jsonArray": {
        const selection = filter.value as Selection;
        if (selection) {
          value =
            filter.method?.value === "oneOf"
              ? Array.from(selection).map(String)
              : [String(firstSelectedKey(selection) ?? "")];
        }
        break;
      }
      default:
        value = filter.value;
    }

    if (!value || value === "" || filter.columnId === "") continue;
    if (
      (filter.type === "enum" || filter.type === "jsonArray") &&
      Array.isArray(value) &&
      value.length === 0
    ) {
      continue;
    }

    // For Period columns, always use intersect method
    const actualMethod = isPeriodColumn ? "intersect" : (filter.method as FilterMethod).value;

    const result: QueryFilter = {
      columnId: actualColumnId,
      type: filter.type as ColumnDataType,
      method: actualMethod,
      value: value as string | number | boolean | string[],
      ...(valueTo && { valueTo: valueTo as string }),
      ...(actualMethod === "intersect" && actualEndColumnId
        ? { endColumnId: actualEndColumnId }
        : {}),
    };
    filtersToApply.push(result);
  }

  return filtersToApply;
};
