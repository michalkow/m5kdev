import type { Pool } from "pg";
import { prepareTestSchema } from "./postgresql";

export async function prepareWorkflowSchema(client: Pool): Promise<string> {
  const namespace = await prepareTestSchema(client);
  await client.query(`
      CREATE TABLE "${namespace}".workflows (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT,
        environment TEXT NOT NULL DEFAULT 'production',
        job_id TEXT NOT NULL UNIQUE,
        job_name TEXT NOT NULL,
        queue_name TEXT NOT NULL,
        timeout INTEGER,
        tags TEXT[] DEFAULT '{}',
        input JSONB,
        output JSONB,
        status TEXT NOT NULL,
        error TEXT,
        retries INTEGER NOT NULL DEFAULT 0,
        finished_at TIMESTAMPTZ,
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        CONSTRAINT workflows_environment_queue_job_unique UNIQUE (environment, queue_name, job_id)
      );
    `);
  return namespace;
}
