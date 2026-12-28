import { and, eq, type SQL, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { err, ok } from "neverthrow";
import type { ServerResultAsync } from "../base/base.dto";
import { BaseTableRepository } from "../base/base.repository";
import { WEBHOOK_STATUS_ENUM } from "./webhook.constants";
import { webhook } from "./webhook.db";

const schema = { webhook };
type Schema = typeof schema;
type Orm = NodePgDatabase<Schema>;

export class WebhookRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["webhook"]
> {
  completed(id: string, payload: unknown, tx?: Orm): ServerResultAsync<void> {
    return this.settle(id, { status: WEBHOOK_STATUS_ENUM.COMPLETED, payload }, tx);
  }

  timeout(id: string, tx?: Orm): ServerResultAsync<void> {
    return this.settle(
      id,
      {
        status: WEBHOOK_STATUS_ENUM.TIMEOUT,
        error: sql`'Timeout of ' || ${this.table.timeoutSec} || ' seconds reached'`,
      },
      tx
    );
  }

  registerError(
    id: string,
    status: "ERROR_CALLBACK" | "ERROR_DATA",
    error: string,
    tx?: Orm
  ): ServerResultAsync<void> {
    return this.settle(id, { status, error }, tx);
  }

  private async settle(
    id: string,
    change:
      | { status: "COMPLETED"; payload: unknown }
      | { status: "TIMEOUT" | "ERROR_CALLBACK" | "ERROR_DATA"; error: string | SQL },
    tx?: Orm
  ): ServerResultAsync<void> {
    const result = await this.throwableQuery(() =>
      (tx ?? this.orm)
        .update(this.table)
        .set({ ...change, updatedAt: new Date() })
        .where(and(eq(this.table.id, id), eq(this.table.status, WEBHOOK_STATUS_ENUM.WAITING)))
        .returning({ id: this.table.id })
    );
    if (result.isErr()) return err(result.error);
    if (result.value.length) return ok();

    const current = await this.findById(id, tx);
    if (current.isErr()) return err(current.error);
    return current.value
      ? this.error("CONFLICT", "Inbound callback is not waiting")
      : this.error("NOT_FOUND");
  }
}
