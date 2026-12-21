import {
  workflowListInputSchema,
  workflowListOutputSchema,
  workflowReadInputSchema,
  workflowReadOutputSchema,
  workflowStatusesInputSchema,
  workflowStatusesOutputSchema,
} from "@m5kdev/commons/modules/workflow/workflow.schema";
import { handleTRPCResult, type TRPCMethods } from "../../utils/trpc";
import type { WorkflowService } from "./workflow.service";

export function createWorkflowTRPC(
  { router, privateProcedure, userProcedure }: TRPCMethods,
  workflowService: WorkflowService
) {
  return router({
    statuses: userProcedure
      .meta({
        mcp: {
          name: "workflow_get_status",
          description:
            "Check your background jobs in request order. Poll only queued or running jobs with a bounded wait. For completed jobs read the result with the originating product tool. Stop on failed or unavailable (unknown or inaccessible). Never trigger again to check progress.",
        },
      })
      .input(workflowStatusesInputSchema)
      .output(workflowStatusesOutputSchema)
      .query(async ({ ctx, input }) =>
        handleTRPCResult(await workflowService.statuses({ ...input, userId: ctx.actor.userId }))
      ),

    read: privateProcedure
      .input(workflowReadInputSchema)
      .output(workflowReadOutputSchema)
      .query(async ({ ctx, input }) =>
        handleTRPCResult(await workflowService.read({ ...input, userId: ctx.actor.userId }))
      ),

    list: privateProcedure
      .input(workflowListInputSchema)
      .output(workflowListOutputSchema)
      .query(async ({ ctx, input }) =>
        handleTRPCResult(await workflowService.list({ ...input, userId: ctx.actor.userId }))
      ),
  });
}
