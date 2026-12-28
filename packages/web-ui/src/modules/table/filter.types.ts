import type { CalendarDate } from "@internationalized/date";
import type { ColumnDataType } from "@m5kdev/commons/modules/table/filter.types";

export type CalendarDay = Pick<CalendarDate, "year" | "month" | "day">;

export interface FilterColumn {
  id: string;
  label: string;
  type?: ColumnDataType | null;
  options?: { label: string; value: string }[] | null;
  endColumnId?: string | null;
  periodStartColumnId?: string | null;
  periodEndColumnId?: string | null;
}
