export const now = "2026-12-01T10:00:00.000Z";
export const record = {
  id: "case-one",
  userId: null,
  guestId: "guest-one",
  requesterName: "Sam",
  requesterEmail: "sam@example.test",
  experienceId: "nospoilers",
  subject: "",
  uiLocale: "en",
  supportLocale: null,
  detectedLocale: null,
  status: "open",
  handling: "human",
  waitingOn: "support",
  version: 1,
  cycle: 1,
  lastSequence: 1,
  unreadCount: 0,
  createdAt: now,
  updatedAt: now,
};
export const message = {
  id: "msg-one",
  caseId: "case-one",
  sequence: 1,
  authorKind: "user",
  body: "Inventory help",
  publishedBody: null,
  publishedAt: now,
  redactedAt: null,
  attachmentIds: [],
  citations: [],
  source: "mobile",
  acceptedAt: now,
};
export const transcript = {
  case: record,
  messages: [message],
  cursor: "cursor-one",
  hasOlder: false,
  feedback: { eligible: false, cycle: 1, score: null, handledBy: null },
};
export const session = { token: "private-token", expiresAt: "2099-12-01T10:00:00.000Z" };
