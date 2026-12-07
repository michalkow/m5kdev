import { execFileSync } from "node:child_process";
import { join } from "node:path";

it("returns a native result with a single attributed provider request", () => {
  execFileSync(process.execPath, ["--import", "tsx", join(__dirname, "native-agent.fixture.ts")], {
    timeout: 30000,
  });
});
