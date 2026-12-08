import { flattenNestedGrants } from "../../base/base.grants";

export const aiUsageGrants = flattenNestedGrants({
  aiUsage: {
    user: { user: { read: "own" }, admin: { read: "all", write: "all" } },
    organization: { owner: { read: "org" } },
  },
});
