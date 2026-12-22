import { ReleaseError, retry } from "./commands";
import { inspectMachines, readiness } from "./health";

const target = { checks: 1, mayStop: true, min: 0 };
const machine = {
  id: "a",
  state: "started",
  checks: [{ status: "passing" }],
  image_ref: { tag: "new" },
};
const stopped = { ...machine, id: "b", state: "stopped", checks: [{ status: "warning" }] };

it("accepts only the intended image and checks the configured machine policy", () => {
  expect(inspectMachines([machine, stopped], target, "new").pending).toEqual([]);
  expect(inspectMachines([stopped], target, "new").pending).toEqual([]);
  expect(
    inspectMachines([machine, stopped], { ...target, mayStop: false, min: 1 }, "new").pending
  ).toHaveLength(1);
  for (const list of [
    [],
    [{ ...machine, state: "failed" }],
    [{ ...machine, checks: null }],
    [{ ...machine, checks: [{ status: "critical" }] }],
  ]) {
    expect(inspectMachines(list, target, "new").pending.length).toBeGreaterThan(0);
  }
  expect(inspectMachines([machine], target, "old").updated).toBe(0);
  expect(
    inspectMachines([{ ...machine, checks: null }], { ...target, checks: 0 }, "new").pending
  ).toEqual([]);
});
it("distinguishes startup delay from an invalid readiness response", async () => {
  const probe = {
    healthUrl: new URL("https://fixture.invalid/healthz"),
    environment: "development",
  };
  const request = jest
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(Response.json({ status: "ok", environment: "development" }))
    .mockResolvedValueOnce(Response.json({ status: "ok", environment: "production" }));
  expect(await readiness(probe, request)).toBe(false);
  expect(await readiness(probe, request)).toBe(true);
  await expect(readiness(probe, request)).rejects.toThrow("expected environment");
});
it("bounds transient retries and leaves permanent failures alone", async () => {
  const wait = jest.fn().mockResolvedValue(undefined);
  for (const transient of [true, false]) {
    const attempt = jest.fn(() => {
      throw new ReleaseError("failed", transient);
    });
    await expect(retry(attempt, wait)).rejects.toThrow("failed");
    expect(attempt).toHaveBeenCalledTimes(transient ? 3 : 1);
  }
});

it("records the deployed digest and waits for every machine to agree", () => {
  const withDigest = (digit: string) => ({
    ...machine,
    image_ref: { tag: "new", digest: `sha256:${digit.repeat(64)}` },
  });
  const a = withDigest("a");
  expect(inspectMachines([a, machine], target, "new").digest).toBeUndefined();
  expect(inspectMachines([a, a], target, "new")).toMatchObject({
    digest: a.image_ref.digest,
    pending: [],
  });
  expect(inspectMachines([a, withDigest("b")], target, "new").pending).toContain(
    "Machines report different image digests"
  );
});
