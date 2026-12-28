export function singleParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}
