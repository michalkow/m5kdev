// Build read-only project search arguments from a complete, verified membership inventory.
// Input is JSON on stdin. No provider credentials or network access are needed.
import { readFileSync } from "node:fs";

function scopedSearch({ search, org_id, memberships, complete }) {
  if (
    complete !== true ||
    typeof search !== "string" ||
    !search.trim() ||
    !Array.isArray(memberships) ||
    !memberships.every(
      ({ id, projects }) =>
        typeof id === "string" &&
        id.trim() &&
        Array.isArray(projects) &&
        projects.every((project) => typeof project === "string")
    )
  )
    throw new Error("Complete verified membership metadata is required.");
  const matches = memberships.filter(
    (org) => (org_id === undefined || org.id === org_id) && org.projects.includes(search)
  );
  if (matches.length !== 1) throw new Error("No unique owner. Confirm the organization.");
  return { search, org_id: matches[0].id };
}

try {
  console.log(JSON.stringify(scopedSearch(JSON.parse(readFileSync(0, "utf8")))));
} catch {
  console.error("Cannot verify a unique project owner. Confirm the organization and metadata.");
  process.exitCode = 1;
}
