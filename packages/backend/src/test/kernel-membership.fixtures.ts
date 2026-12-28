import { err, ok } from "neverthrow";
import type { MembershipLookup } from "../base/base.actor";
import { ServerError } from "../utils/errors";

export function createMemberships(
  members: Record<string, { id: string; role: string; userId?: string | null }>
): MembershipLookup {
  return {
    findMemberByUserAndOrganization: async ({ userId, organizationId }) => {
      const member = members[organizationId];
      if (!member) {
        return err(
          new ServerError({
            code: "NOT_FOUND",
            layer: "repository",
            layerName: "MembershipFixture",
            message: "Member not found",
          })
        );
      }
      return ok({ userId, ...member });
    },
  };
}
