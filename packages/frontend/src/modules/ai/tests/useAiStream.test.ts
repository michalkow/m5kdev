import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

it("settles successful, aborted and prematurely closed replies through the native SDK client", () => {
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    resolve(__dirname, "../../../../test/ai-stream.fixture.ts"),
  ]);
});
