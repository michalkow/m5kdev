// Local-only diagnosis against the framework release used by this app.
// Usage: node scripts/verify-organizationless-session.mjs <m5kdev-repo> <installed-app-repo>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const framework = resolve(process.argv[2] ?? "../m5kdev");
const installedApp = resolve(process.argv[3] ?? ".");
const dependencies = createRequire(resolve(installedApp, "apps/server/package.json"));
const ts = dependencies("typescript");
const { PGlite } = dependencies("@electric-sql/pglite");
const { drizzle } = dependencies("drizzle-orm/pglite");
const operators = dependencies("drizzle-orm");
const { pgSchema, text, timestamp } = dependencies("drizzle-orm/pg-core");

function releaseSource(packageName, file) {
  return execFileSync("git", ["-C", framework, "show", `@m5kdev/${packageName}@0.49.0:${file}`], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
}

function loadModule(source, resolveImport) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function("require", "exports", outputText)(resolveImport, exports);
  return exports;
}

const authSource = releaseSource("backend", "packages/backend/src/modules/auth/auth.utils.ts");
const start = authSource.indexOf("export async function getActiveOrganization");
const end = authSource.indexOf("export function resolveOrganizationCurrency", start);
assert.ok(start >= 0 && end > start);
const { getActiveOrganization } = loadModule(
  `import { and, desc, eq, isNull } from 'drizzle-orm';\n${authSource.slice(start, end)}`,
  (name) => {
    assert.equal(name, "drizzle-orm");
    return operators;
  }
);

const schema = pgSchema("app");
const sessions = schema.table("sessions", {
  userId: text("user_id"),
  createdAt: timestamp("created_at"),
  activeOrganizationId: text("active_organization_id"),
  activeOrganizationMemberId: text("active_organization_member_id"),
  activeOrganizationRole: text("active_organization_role"),
  activeOrganizationType: text("active_organization_type"),
});
const organizations = schema.table("organizations", {
  id: text("id"), type: text("type"), closedAt: timestamp("closed_at"),
});
const members = schema.table("members", {
  id: text("id"), organizationId: text("organization_id"), userId: text("user_id"),
  role: text("role"), createdAt: timestamp("created_at"), deletedAt: timestamp("deleted_at"),
});

let currentSession;
let visibleOrganizations = [];
const jsx = (type, props) => ({ type, props });
const { BillingProvider } = loadModule(
  releaseSource("frontend", "packages/frontend/src/modules/billing/components/BillingProvider.tsx"),
  (name) => {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name === "react") return { createContext: () => ({ Provider: "BILLING_READY" }) };
    if (name === "i18next") return { t: () => "ERROR" };
    if (name === "@tanstack/react-query") {
      return { useQuery: () => ({ isPending: true, isError: false }) };
    }
    if (name.endsWith("/useSession")) return { useSession: () => ({ data: currentSession }) };
    if (name.endsWith("/useUserOrganizations")) {
      return { useUserOrganizations: () => ({ data: visibleOrganizations, isPending: false, isError: false }) };
    }
    if (name.endsWith("/useAppTrpc")) {
      return { useAppTRPC: () => ({ billing: { getActiveSubscription: { queryOptions: () => ({}) } } }) };
    }
    throw new Error(`Unexpected release import: ${name}`);
  }
);

const database = new PGlite();
try {
  await database.exec(`
    CREATE SCHEMA app;
    CREATE TABLE app.sessions (user_id text, created_at timestamp, active_organization_id text,
      active_organization_member_id text, active_organization_role text, active_organization_type text);
    CREATE TABLE app.organizations (id text, type text, closed_at timestamp);
    CREATE TABLE app.members (id text, organization_id text, user_id text, role text,
      created_at timestamp, deleted_at timestamp);
    INSERT INTO app.organizations VALUES ('invited-workplace', 'organization', NULL);
    INSERT INTO app.members VALUES ('existing-seat', 'invited-workplace', NULL, 'supervisor', now(), NULL);
    INSERT INTO app.sessions VALUES ('existing-user', now(), NULL, NULL, NULL, NULL);
  `);
  const orm = drizzle(database);
  const tables = { sessions, organizations, members };
  const before = await getActiveOrganization(orm, tables, "existing-user");
  assert.equal(before.organizationId, undefined);
  currentSession = { session: { activeOrganizationId: before.organizationId } };
  const props = { children: "APPLICATION", loader: "LOADER", planPage: "PAYWALL" };
  assert.equal(BillingProvider(props), "LOADER");
  console.log("REPRODUCED: unlinked invited seat -> no active organization -> settled organization query still renders LOADER.");

  await database.exec("UPDATE app.members SET user_id = 'existing-user' WHERE id = 'existing-seat'");
  const after = await getActiveOrganization(orm, tables, "existing-user");
  assert.deepEqual(after, {
    organizationId: "invited-workplace", organizationRole: "supervisor",
    organizationType: "organization", organizationMemberId: "existing-seat",
  });
  currentSession = { session: { activeOrganizationId: after.organizationId } };
  visibleOrganizations = [{ id: after.organizationId, billingExempt: true }];
  assert.equal(BillingProvider(props).props.children, "APPLICATION");
  console.log("VERIFIED: attaching existing seat restores organization selection and renders APPLICATION with the existing exemption.");
} finally {
  await database.close();
}
