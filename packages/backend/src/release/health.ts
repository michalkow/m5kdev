import { setTimeout as sleep } from "node:timers/promises";
import { command, ReleaseError, retry } from "./commands";
import type { Target } from "./target";

interface Machine {
  id: string;
  state: string;
  image_ref?: { tag?: string; digest?: string };
  config?: { image?: string };
  checks?: { status: string }[] | null;
}

export function inspectMachines(
  machines: Machine[],
  target: Pick<Target, "checks" | "min" | "mayStop">,
  label: string
) {
  const digests = new Set<string>();
  let reported = 0;
  let updated = 0;
  let started = 0;
  let passing = 0;
  const pending: string[] = [];
  for (const machine of machines) {
    const digest = machine.image_ref?.digest ?? machine.config?.image?.split("@")[1];
    if (digest && /^sha256:[a-f0-9]{64}$/.test(digest)) {
      digests.add(digest);
      reported++;
    }
    const checks = machine.checks ?? [];
    const image = machine.config?.image?.split("@")[0];
    if (machine.image_ref?.tag === label || image?.endsWith(`:${label}`)) updated++;
    else pending.push(`${machine.id} has a different image`);
    if (target.mayStop && ["stopped", "suspended"].includes(machine.state)) continue;
    if (machine.state !== "started") {
      pending.push(`${machine.id} is ${machine.state}`);
      continue;
    }
    started++;
    const count = checks.filter((check) => check.status === "passing").length;
    passing += count;
    if (count !== checks.length || count < target.checks)
      pending.push(
        `${machine.id} has ${count}/${Math.max(checks.length, target.checks)} passing checks`
      );
  }
  if (!machines.length || started < target.min) pending.push("Insufficient machines");
  if (digests.size > 1) pending.push("Machines report different image digests");
  const digest = digests.size === 1 && reported === machines.length ? [...digests][0] : undefined;
  return { updated, started, passing, total: machines.length, pending, digest };
}

export async function inspect(root: string, target: Target, label: string) {
  const output = await retry(() =>
    command(root, "fly", ["machine", "list", "-a", target.app, "--json"])
  );
  return inspectMachines(JSON.parse(output) ?? [], target, label);
}

export async function readiness(
  target: Pick<Target, "healthUrl" | "environment">,
  request = fetch
) {
  let response: Response;
  try {
    response = await request(target.healthUrl, {
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
      headers: { "cache-control": "no-cache" },
    });
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code;
    if (
      (error as Error).name === "TimeoutError" ||
      [
        "ECONNREFUSED",
        "ECONNRESET",
        "ETIMEDOUT",
        "EAI_AGAIN",
        "UND_ERR_CONNECT_TIMEOUT",
        "UND_ERR_SOCKET",
      ].includes(code ?? "")
    )
      return false;
    throw new ReleaseError("Readiness request failed. Check HTTPS and VITE_SERVER_URL.");
  }
  if (!response.ok) {
    await response.body?.cancel();
    if ([502, 503, 504].includes(response.status)) return false;
    throw new ReleaseError(`Unexpected /healthz response: HTTP ${response.status}.`);
  }
  const body = (await response.json().catch(() => null)) as {
    environment?: string;
    status?: string;
  } | null;
  if (body?.environment !== target.environment || body.status !== "ok")
    throw new ReleaseError("Readiness did not confirm the expected environment and status.");
  return true;
}

export async function verify(root: string, target: Target, label: string) {
  const deadline = Date.now() + 300_000;
  let reason = "";
  do {
    const { pending, started, passing, total, digest } = await inspect(root, target, label);
    // A request to an auto-stopped app would start it.
    if (!pending.length && (!started || (await readiness(target))))
      return { started, passing, total, digest };
    reason = pending.join(", ") || "Waiting for /healthz";
    console.error(reason);
    await sleep(10_000);
  } while (Date.now() < deadline);
  throw new ReleaseError(`${reason}. Inspect fly logs -a ${target.app} --no-tail before resuming.`);
}
