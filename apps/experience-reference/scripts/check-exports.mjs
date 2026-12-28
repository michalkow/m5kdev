import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
for (const [module, name] of [
  ["@m5kdev/frontend/modules/app/experience", "loadExperience"],
  ["@m5kdev/frontend/modules/app/experience", "loadExperienceBootstrap"],
  ["@m5kdev/backend/spa", "mountSpa"],
  ["@m5kdev/web-ui/appearance", "createAppearanceScript"],
  ["@m5kdev/frontend/modules/file/uploadInventoriedFile", "uploadInventoriedFile"],
]) {
  assert.equal(typeof (await import(module))[name], "function");
  assert.equal(typeof require(module)[name], "function");
}
console.log("SPA, appearance, bootstrap and batch upload public exports load in ESM and CommonJS");
