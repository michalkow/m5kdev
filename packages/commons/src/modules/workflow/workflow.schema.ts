import { z } from "zod";
import { scheduleManyOutputSchema, scheduleOutputSchema } from "../base/base.schema";
import { WORKFLOW_STATUSES } from "./workflow.constants";

export const workflowSelectSchema = z.object({
  id: z.uuid(),
  userId: z.string().nullable(),
  jobId: z.string(),
  jobName: z.string(),
  queueName: z.string(),
  tags: z.array(z.string()).nullable(),
  input: z.unknown(),
  output: z.unknown(),
  status: z.enum(WORKFLOW_STATUSES),
  error: z.string().nullable(),
  retries: z.number(),
  finishedAt: z.date().nullable(),
  processedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const workflowReadInputSchema = z.object({
  jobId: z.string(),
});

export const workflowListInputSchema = z.object({
  status: z.enum(WORKFLOW_STATUSES).array().optional(),
  jobName: z.string().optional(),
});

export const workflowTriggerOutputSchema = scheduleOutputSchema.clone();
export const workflowTriggerManyOutputSchema = scheduleManyOutputSchema.clone();

export const workflowReadOutputSchema = workflowSelectSchema;
export const workflowListOutputSchema = workflowSelectSchema.array();

export type WorkflowSelectSchema = z.infer<typeof workflowSelectSchema>;
export type WorkflowReadInputSchema = z.infer<typeof workflowReadInputSchema>;
export type WorkflowListInputSchema = z.infer<typeof workflowListInputSchema>;
export type WorkflowReadOutputSchema = z.infer<typeof workflowReadOutputSchema>;
export type WorkflowListOutputSchema = z.infer<typeof workflowListOutputSchema>;
export type WorkflowTriggerOutputSchema = z.infer<typeof workflowTriggerOutputSchema>;
export type WorkflowTriggerManyOutputSchema = z.infer<typeof workflowTriggerManyOutputSchema>;

export const workflowStatusesInputSchema = z.object({
  jobIds: z
    .array(z.string().min(1))
    .min(1)
    .max(50)
    .describe(
      "One to 50 exact job IDs returned by a workflow trigger. On subsequent checks include only queued or running IDs."
    ),
});
export const workflowStatusesOutputSchema = z.array(
  workflowSelectSchema.pick({ jobId: true, finishedAt: true }).extend({
    status: z.enum([...WORKFLOW_STATUSES, "unavailable"]),
  })
);
export type WorkflowStatusesInputSchema = z.infer<typeof workflowStatusesInputSchema>;
export type WorkflowStatusesOutputSchema = z.infer<typeof workflowStatusesOutputSchema>;
