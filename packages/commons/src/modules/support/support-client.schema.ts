import { z } from "zod";
import { supportCalendarSchema } from "./support.schema";

/** JSON wire contracts for framework-independent Support clients. Dates stay ISO strings. */
export const supportClientCaseSchema = z.object({
  id: z.string(),
  userId: z.string().nullable(),
  guestId: z.string().nullable(),
  requesterName: z.string().nullable(),
  requesterEmail: z.string().nullable(),
  experienceId: z.string().nullable(),
  guestProduct: z.string().nullable().default(null),
  subject: z.string(),
  uiLocale: z.string(),
  supportLocale: z.string().nullable(),
  detectedLocale: z.string().nullable(),
  status: z.enum(["open", "resolved"]),
  handling: z.enum(["human", "ai"]),
  waitingOn: z.enum(["support", "user", "external"]),
  version: z.number(),
  cycle: z.number(),
  lastSequence: z.number(),
  unreadCount: z.number(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const supportClientMessageSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  sequence: z.number(),
  authorKind: z.enum(["user", "admin", "ai", "system"]),
  body: z.string(),
  publishedBody: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  redactedAt: z.iso.datetime().nullable(),
  attachmentIds: z.array(z.string()),
  citations: z.array(z.string()),
  renditions: z
    .array(
      z.object({
        locale: z.string(),
        text: z.string(),
        provider: z.string(),
        sourceHash: z.string(),
        createdAt: z.iso.datetime(),
      })
    )
    .default([]),
  source: z.string(),
  acceptedAt: z.iso.datetime(),
});
export const supportClientFeedbackSchema = z.object({
  eligible: z.boolean(),
  cycle: z.number(),
  score: z.number().nullable(),
  handledBy: z.enum(["human", "ai"]).nullable(),
});
export const supportClientTranscriptSchema = z.object({
  case: supportClientCaseSchema,
  messages: z.array(supportClientMessageSchema),
  cursor: z.string(),
  hasOlder: z.boolean(),
  feedback: supportClientFeedbackSchema,
});
export const supportClientListSchema = z.object({
  items: z.array(
    supportClientCaseSchema.extend({ requesterName: z.string(), preview: z.string().nullable() })
  ),
  cursor: z.string().nullable(),
});
export const supportClientSyncSchema = z.object({
  case: supportClientCaseSchema,
  messages: z.array(supportClientMessageSchema),
  cursor: z.string(),
  hasMore: z.boolean(),
  changes: z.array(
    z.object({
      sequence: z.number(),
      type: z.string(),
      occurredAt: z.iso.datetime(),
      data: z.record(z.string(), z.unknown()),
    })
  ),
});
export const supportGuestSessionSchema = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
});
export const supportClientAvailabilitySchema = z.object({
  version: z.number(),
  replyExpectation: z.string(),
  calendar: supportCalendarSchema.nullable(),
  openNow: z.boolean().nullable(),
  csatEnabled: z.boolean(),
  languages: z.array(z.string()),
});
export type SupportClientCase = z.infer<typeof supportClientCaseSchema>;
export type SupportClientMessage = z.infer<typeof supportClientMessageSchema>;
export type SupportClientTranscript = z.infer<typeof supportClientTranscriptSchema>;
export type SupportClientList = z.infer<typeof supportClientListSchema>;
export type SupportClientSync = z.infer<typeof supportClientSyncSchema>;
export type SupportGuestSession = z.infer<typeof supportGuestSessionSchema>;
export type SupportClientAvailability = z.infer<typeof supportClientAvailabilitySchema>;
