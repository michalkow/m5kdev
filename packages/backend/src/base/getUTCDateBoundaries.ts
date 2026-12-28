import { DateTime } from "luxon";

export function getUTCDateBoundaries(isoString: string): { start: Date; end: Date } {
  const dateTime = DateTime.fromISO(isoString, { zone: "utc" });
  return {
    start: dateTime.startOf("day").toJSDate(),
    end: dateTime.endOf("day").toJSDate(),
  };
}
