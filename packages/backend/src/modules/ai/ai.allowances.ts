import { err, ok } from "neverthrow";
import type { AuthenticatedActor } from "../../base/base.actor";
import { BasePermissionService } from "../../base/base.service";
import { ServerError } from "../../utils/errors";
import { aiUsageGrants } from "./ai.grants";
import type { AiUsageRepository } from "./ai.repository";
import type { AIAttribution } from "./ai.runtime";

export type EntityAllowance = { kind: "user" | "organization"; id: string };
export type UsageSubject = EntityAllowance | { kind: "platform" };
export type AllowanceDefaults = Partial<Record<UsageSubject["kind"], number | null>>;

export class AIAllowanceExceededError extends ServerError {
  constructor(subject: UsageSubject["kind"]) {
    const name = { user: "User", organization: "Organization", platform: "Platform" }[subject];
    const message = name + " monthly AI allowance reached";
    super({
      code: "TOO_MANY_REQUESTS",
      layer: "service",
      layerName: "AIAllowanceService",
      message,
      clientMessage: message,
    });
  }
}

export class AIAllowanceService extends BasePermissionService<
  { usage: AiUsageRepository },
  Record<string, never>
> {
  constructor(
    usage: AiUsageRepository,
    private readonly defaults?: AllowanceDefaults
  ) {
    super({ usage }, {}, aiUsageGrants);
    for (const limit of Object.values(defaults ?? {})) {
      if (limit != null && (!Number.isFinite(limit) || limit < 0))
        throw new Error("Invalid monthly USD allowance");
    }
  }

  private async summary(subject: UsageSubject, month: Date) {
    const start = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
    const end = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
    const usage = await this.repository.usage.monthlyUsage(subject, start, end);
    if (usage.isErr()) throw usage.error;
    let override: number | null | undefined;
    if (subject.kind !== "platform") {
      const result = await this.repository.usage.allowanceOverride(subject);
      if (result.isErr()) throw result.error;
      override = result.value;
    }
    const limit = override === undefined ? (this.defaults?.[subject.kind] ?? null) : override;
    return {
      ...usage.value,
      start,
      end,
      limit,
      enforced: this.defaults !== undefined,
      source: override === undefined ? ("default" as const) : ("override" as const),
      reached: this.defaults !== undefined && limit !== null && usage.value.cost >= limit,
    };
  }

  async admit(attribution: AIAttribution) {
    if (this.defaults === undefined) return;
    const subjects: UsageSubject[] = [];
    if (attribution.kind === "platform") subjects.push({ kind: "platform" });
    if (attribution.kind === "user") subjects.push({ kind: "user", id: attribution.userId });
    if (attribution.kind !== "platform" && attribution.organizationId)
      subjects.push({ kind: "organization", id: attribution.organizationId });
    const month = new Date();
    for (const subject of subjects) {
      if ((await this.summary(subject, month)).reached)
        throw new AIAllowanceExceededError(subject.kind);
    }
  }

  async status(actor: AuthenticatedActor, subject: UsageSubject, month = new Date()) {
    const entity =
      subject.kind === "user"
        ? { userId: subject.id }
        : subject.kind === "organization"
          ? { organizationId: subject.id }
          : {};
    const access = this.accessGuard(actor, "read", entity);
    if (access.isErr()) return err(access.error);
    return this.throwablePromise(() => this.summary(subject, month));
  }

  async setOverride(
    actor: AuthenticatedActor,
    subject: EntityAllowance,
    limit: number | null | "inherit"
  ) {
    const access = this.accessGuard(actor, "write");
    if (access.isErr()) return err(access.error);
    if (typeof limit === "number" && (!Number.isFinite(limit) || limit < 0))
      return this.error("BAD_REQUEST", "Invalid monthly USD allowance");
    const result = await this.repository.usage.setAllowanceOverride(subject, limit);
    return result.isErr() ? err(result.error) : ok(true);
  }
}
