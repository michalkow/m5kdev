import type IORedis from "ioredis";
import { ok } from "neverthrow";
import type { WorkflowRepository } from "../modules/workflow/workflow.repository";

/** Workflow rows are not under test here; every lifecycle write succeeds. */
export const stubRepository = new Proxy(
  {},
  { get: () => async () => ok(undefined) }
) as unknown as WorkflowRepository;

/**
 * BullMQ leaves connections it was handed open on close, so track every
 * duplicate the service makes and disconnect them when the suite ends.
 */
export function trackDuplicates(connection: IORedis, created: IORedis[]): IORedis {
  const duplicate = connection.duplicate.bind(connection);
  connection.duplicate = ((...args: Parameters<IORedis["duplicate"]>) =>
    trackDuplicates(duplicate(...args), created)) as IORedis["duplicate"];
  created.push(connection);
  return connection;
}
