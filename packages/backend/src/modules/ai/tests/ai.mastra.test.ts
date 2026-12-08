import { execFileSync } from "node:child_process";
import { join } from "node:path";

it("returns a native result with a single attributed provider request", () => {
  execFileSync(
    process.execPath,
    ["--import", "tsx", join(__dirname, "../../../test/native-ai-agent.fixture.ts")],
    {
      timeout: 30000,
    }
  );
});

it("attributes native streamed recall, observation and reflection across overlapping users", () => {
  execFileSync(
    process.execPath,
    ["--import", "tsx", join(__dirname, "../../../test/native-ai-memory.fixture.ts")],
    { timeout: 30000 }
  );
});
