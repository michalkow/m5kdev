import type { ServerResultAsync } from "@m5kdev/backend/base/base.dto";
import { BaseService } from "@m5kdev/backend/base/base.service";
import mammoth from "mammoth";
import { err, ok } from "neverthrow";
import TurndownService from "turndown";

export class DocxService extends BaseService<never, never> {
  async convertToMarkdown(buffer: Buffer): ServerResultAsync<string> {
    const turndown = new TurndownService();
    const htmlResult = await this.throwablePromise(() => mammoth.convertToHtml({ buffer }));
    if (htmlResult.isErr()) return err(htmlResult.error);
    const html = htmlResult.value.value;

    return this.throwable(() => ok(turndown.turndown(html)));
  }
}
