import assert from "node:assert/strict";
import { test } from "node:test";
import { TestHarnessModule } from "./test-harness.module";

function routes(environment: string, profile?: string) {
  const paths: string[] = [];
  const register = (method: string) => (path: string) => paths.push(`${method} ${path}`);
  const harness = new TestHarnessModule();
  harness.express({
    appConfig: { environment },
    env: { AUTH_E2E_PROFILE: profile },
    infra: { express: { get: register("GET"), post: register("POST") } },
  } as unknown as Parameters<TestHarnessModule["express"]>[0]);
  return paths.sort();
}

test("ordinary local and deployed servers omit the test harness", () => {
  assert.deepEqual(routes("local"), []);
  assert.deepEqual(routes("local", "unknown"), []);
  for (const environment of ["development", "staging", "canary", "production"]) {
    assert.deepEqual(routes(environment, "standard"), []);
  }
});

test("both local Playwright profiles mount the harness", () => {
  for (const profile of ["standard", "waitlist"]) {
    assert.deepEqual(routes("local", profile), [
      "GET /__auth-e2e/user.json",
      "POST /__auth-e2e/organizations",
      "POST /__auth-e2e/provisioned-claim-user",
    ]);
  }
});
