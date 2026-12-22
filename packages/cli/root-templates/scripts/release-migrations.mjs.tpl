import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const requireServer = createRequire(new URL("../apps/server/package.json", import.meta.url));
const { parse } = requireServer("dotenv");
const { Client } = requireServer("pg");
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });

export function compareHistory(entries, rows, read) {
  if (!entries.length && !rows.length) throw Error("Empty migration journal");
  if (rows.length > entries.length) throw Error("Database ahead of release");
  for (const [index, entry] of entries.entries()) {
    if (
      entry.idx !== index ||
      !Number.isSafeInteger(entry.when) ||
      entry.when <= (entries[index - 1]?.when ?? 0) ||
      !/^\d+_[\w-]+$/.test(entry.tag)
    )
      throw Error("Invalid migration journal");
    const sql = read(entry.tag).replaceAll("\r\n", "\n");
    if (!sql.trim()) throw Error("Empty migration");
    const row = rows[index];
    if (!row) continue;
    // Drizzle hashes the checked-out bytes, including Git's platform line endings.
    const matches = [sql, sql.replaceAll("\n", "\r\n")].some(
      (text) => createHash("sha256").update(text).digest("hex") === row.hash
    );
    if (!matches || Number(row.created_at) !== entry.when)
      throw Error(`Migration history mismatch at ${entry.tag}`);
  }
  return { applied: rows.length, pending: entries.slice(rows.length).map((entry) => entry.tag) };
}

function target(environment, slug, checkout) {
  const relative = `apps/shared/.env.${environment}`;
  const override = !checkout && process.env[`M5KDEV_ENV_${environment.toUpperCase()}`];
  const primary = git("worktree", "list", "--porcelain", "-z")
    .split("\0")[0]
    .slice("worktree ".length);
  const root = checkout ? process.cwd() : process.env.M5KDEV_RELEASE_ROOT || process.cwd();
  const base = checkout || existsSync(join(root, relative)) ? root : primary;
  const file = override ? resolve(root, override) : join(base, relative);
  if (!lstatSync(file).isFile()) throw Error("Expected a regular environment file");
  if (!override) git("-C", base, "check-ignore", "-q", relative);
  const env = parse(readFileSync(file));
  if (env.APP_ENV !== environment || env.APP_SLUG !== slug || !slug)
    throw Error("Wrong environment");
  return env;
}

function destination(env) {
  const direct = new URL(env.DATABASE_DIRECT_URL);
  const pooled = new URL(env.DATABASE_URL);
  if (
    [direct, pooled].some(
      (url) =>
        !["postgresql:", "postgres:"].includes(url.protocol) ||
        !!url.hash ||
        [...url.searchParams.keys()].some((k) => !["sslmode", "channel_binding"].includes(k))
    ) ||
    !direct.hostname ||
    !direct.username ||
    (!direct.password && !["127.0.0.1", "[::1]"].includes(direct.hostname)) ||
    direct.pathname.length < 2 ||
    direct.hostname.split(".")[0].endsWith("-pooler") ||
    pooled.hostname.replace(/-pooler\./, ".") !== direct.hostname ||
    pooled.pathname !== direct.pathname
  )
    throw Error("Check direct and pooled database destinations");
  return direct;
}

async function history(url, count) {
  const local = ["127.0.0.1", "[::1]"].includes(url.hostname);
  // pg also reads connection defaults from the shell. Use only the selected file.
  const client = new Client({
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: local ? false : { rejectUnauthorized: true },
    enableChannelBinding: true,
    statement_timeout: 5000,
    query_timeout: 10000,
    connectionTimeoutMillis: 10000,
    options: "-c default_transaction_read_only=on",
  });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const { rows } = await client.query(
      "SELECT to_regclass('drizzle.__drizzle_migrations') AS journal"
    );
    if (!rows[0].journal) return [];
    return (
      await client.query(
        "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at LIMIT $1",
        [count + 1]
      )
    ).rows;
  } finally {
    await client.end();
  }
}

export function databaseTargets(chain, load) {
  const seen = new Map();
  for (const name of chain) {
    const url = destination(load(name));
    const key = JSON.stringify([
      url.hostname,
      url.port || "5432",
      decodeURIComponent(url.pathname),
    ]);
    const shared = seen.get(key);
    if (shared) {
      if (shared.environments[0] !== "canary" || name !== "production")
        throw Error("Unexpected shared database");
      shared.environments.push(name);
      continue;
    }
    seen.set(key, { environments: [name], url });
  }
  if (chain.includes("canary") && ![...seen.values()].some((r) => r.environments.length === 2))
    throw Error("Canary must share Production");
  return [...seen.values()];
}

export async function checkMigrations(environment) {
  // A standalone report uses remote main. A runner hook uses its detached checkout.
  if (!environment)
    git("fetch", "--quiet", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main");
  const source = git("rev-parse", environment ? "HEAD" : "origin/main").trim();
  const read = (path) => git("show", `${source}:${path}`);
  const { template } = JSON.parse(read(".m5kdev.json"));
  const chain = [
    "development",
    ...["staging", "canary"].filter((name) => template.features.includes(`env-${name}`)),
    "production",
  ];
  if (environment && !chain.includes(environment)) throw Error("Unknown environment");
  const folder = "apps/server/drizzle-postgresql/";
  const { entries } = JSON.parse(read(`${folder}meta/_journal.json`));
  const sql = new Map(entries.map(({ tag }) => [tag, read(`${folder + tag}.sql`)]));
  compareHistory(entries, [], (tag) => sql.get(tag));
  // Check separation even in a single-target hook. Query only the staged database.
  const targets = databaseTargets(chain, (name) =>
    target(name, template.context.appSlug, name === environment)
  );
  const reports = [];
  for (const { environments, url } of targets) {
    if (environment && !environments.includes(environment)) continue;
    reports.push({
      environments,
      host: url.hostname,
      ...compareHistory(entries, await history(url, entries.length), (tag) => sql.get(tag)),
    });
  }
  return { source, databases: reports };
}

if (import.meta.main) {
  try {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("PG")) delete process.env[key];
    }
    if (!process.argv[2]) delete process.env.M5KDEV_RELEASE_ROOT;
    const report = await checkMigrations(process.argv[2]);
    console.log(JSON.stringify(report, null, 2));
    if (report.databases.some((db) => db.pending.length)) process.exitCode = 2;
  } catch (error) {
    // Driver, URL and Git errors can contain credentials.
    console.error(
      error.message.startsWith("Migration history mismatch at ")
        ? error.message
        : "Cannot verify release migration history. Check the branch, direct targets and committed journal."
    );
    process.exitCode = 1;
  }
}
