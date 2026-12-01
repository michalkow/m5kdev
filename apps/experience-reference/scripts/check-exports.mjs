import assert from "node:assert/strict";
import { createRequire } from "node:module";

const esm = await import("@m5kdev/frontend/modules/app/experience");
const cjs = createRequire(import.meta.url)("@m5kdev/frontend/modules/app/experience");
assert.equal(typeof esm.loadExperience, "function");
assert.equal(typeof cjs.loadExperience, "function");
console.log("Experience bootstrap ESM and CommonJS consumer exports load");

assert.equal(typeof esm.loadExperienceBootstrap, "function");
assert.equal(typeof cjs.loadExperienceBootstrap, "function");
const require = createRequire(import.meta.url);
for (const [module, name] of [
  ["@m5kdev/backend/spa", "mountSpa"],
  ["@m5kdev/web-ui/appearance", "createAppearanceScript"],
  ["@m5kdev/frontend/modules/file/uploadInventoriedFile", "uploadInventoriedFile"],
]) {
  assert.equal(typeof (await import(module))[name], "function");
  assert.equal(typeof require(module)[name], "function");
}
console.log("SPA, appearance, bootstrap and batch upload public exports load in ESM and CommonJS");
