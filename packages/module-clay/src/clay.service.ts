import type { ServerResultAsync } from "@m5kdev/backend/base/base.dto";
import { BaseService } from "@m5kdev/backend/base/base.service";
import type { WebhookService } from "@m5kdev/backend/modules/webhook/webhook.service";
import type { z } from "zod";
import type { ClayTablesConfig } from "./clay.module";
import type { ClayRepository } from "./clay.repository";

export class ClayService<K extends string> extends BaseService<
  { clay: ClayRepository },
  { webhook: WebhookService }
> {
  constructor(
    repositories: { clay: ClayRepository },
    services: { webhook: WebhookService },
    private readonly tables: ClayTablesConfig<K>["tables"]
  ) {
    super(repositories, services);
  }

  async waitForResponse<T>(
    webhookUrl: string,
    row: Record<string, unknown>,
    timeoutInSeconds?: number
  ): ServerResultAsync<T> {
    return this.service.webhook.waitForRequest<T>(async (url) => {
      const delivery = await this.repository.clay.sendToWebhook(webhookUrl, row, url);
      if (delivery.isErr()) throw delivery.error;
    }, timeoutInSeconds);
  }

  async sendToTable(
    table: K,
    row: Record<string, unknown>,
    timeoutInSeconds?: number
  ): ServerResultAsync<
    z.infer<
      (typeof this.tables)[K]["schema"] extends z.ZodAny
        ? z.infer<(typeof this.tables)[K]["schema"]>
        : unknown
    >
  > {
    const tableData = this.tables[table];
    if (!tableData) return this.error("NOT_FOUND", `Table ${table} not found`);
    const response = await this.waitForResponse<z.infer<typeof tableData.schema>>(
      tableData.webhookUrl,
      row,
      tableData.timeoutInSeconds || timeoutInSeconds
    );

    return response;
  }
}
