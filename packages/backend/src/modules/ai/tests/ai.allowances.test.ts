import { ok } from "neverthrow";
import { createServiceActor } from "../../../base/base.actor";
import { AIAllowanceService } from "../ai.allowances";
import { AiUsageRepository } from "../ai.repository";

it("checks global User and Organization spend and keeps platform work independent", async () => {
  const repo = Object.create(AiUsageRepository.prototype) as AiUsageRepository;
  repo.monthlyUsage = jest.fn(async (subject) =>
    ok({
      cost: subject.kind === "organization" ? 12 : 1,
      attempts: 2,
      missingCost: 1,
      inputTokens: 10,
      outputTokens: 20,
      totalTokens: 30,
    })
  );
  repo.allowanceOverride = jest.fn(async () => ok(undefined));
  const service = new AIAllowanceService(repo, { user: 10, organization: 12, platform: 2 });
  await expect(
    service.admit({ kind: "user", userId: "alice", organizationId: "acme" })
  ).rejects.toThrow("Organization");
  await expect(service.admit({ kind: "platform" })).resolves.toBeUndefined();
  await expect(service.admit({ kind: "user", userId: "alice" })).resolves.toBeUndefined();

  const limited = new AIAllowanceService(repo, { user: 1, platform: 1 });
  await expect(limited.admit({ kind: "user", userId: "alice" })).rejects.toThrow(
    "User monthly AI allowance reached"
  );
  await expect(limited.admit({ kind: "platform" })).rejects.toThrow(
    "Platform monthly AI allowance reached"
  );

  const owner = createServiceActor({
    userId: "alice",
    userRole: "user",
    organizationId: "acme",
    organizationRole: "owner",
  });
  expect((await service.status(owner, { kind: "organization", id: "acme" })).isOk()).toBe(true);
  expect((await service.status(owner, { kind: "user", id: "bob" })).isErr()).toBe(true);
  expect(
    (await service.setOverride(owner, { kind: "organization", id: "acme" }, null)).isErr()
  ).toBe(true);
});
