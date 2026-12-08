import { z } from "zod";
import { handleTRPCResult, type TRPCMethods } from "../../utils/trpc";
import type { AIAllowanceService } from "./ai.allowances";

const entity = z.object({ kind: z.enum(["user", "organization"]), id: z.string().min(1) });
const month = z.iso.date().optional();
function period(value?: string) {
  return value === undefined ? new Date() : new Date(value);
}
export function createAITRPC(
  { router, userProcedure, organizationProcedure, adminProcedure }: TRPCMethods,
  allowances: AIAllowanceService
) {
  return router({
    myUsage: userProcedure
      .input(z.object({ month }).optional())
      .query(async ({ ctx, input }) =>
        handleTRPCResult(
          await allowances.status(
            ctx.actor,
            { kind: "user", id: ctx.actor.userId },
            period(input?.month)
          )
        )
      ),
    organizationUsage: organizationProcedure
      .input(z.object({ month }).optional())
      .query(async ({ ctx, input }) =>
        handleTRPCResult(
          await allowances.status(
            ctx.actor,
            { kind: "organization", id: ctx.actor.organizationId },
            period(input?.month)
          )
        )
      ),
    usage: adminProcedure
      .input(
        z.object({ subject: z.union([entity, z.object({ kind: z.literal("platform") })]), month })
      )
      .query(async ({ ctx, input }) =>
        handleTRPCResult(await allowances.status(ctx.actor, input.subject, period(input.month)))
      ),
    setAllowance: adminProcedure
      .input(
        z.object({
          subject: entity,
          limit: z.union([z.number().nonnegative(), z.null(), z.literal("inherit")]),
        })
      )
      .mutation(async ({ ctx, input }) =>
        handleTRPCResult(await allowances.setOverride(ctx.actor, input.subject, input.limit))
      ),
  });
}
