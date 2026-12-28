import { defineConfig, devices } from "@playwright/test";
import { BASE_URLS, playwrightDefaults, serverWebServer, webappWebServer } from "./servers";

export default defineConfig({
  ...playwrightDefaults,
  webServer: [
    serverWebServer("standard"),
    webappWebServer("standard"),
    serverWebServer("waitlist"),
    webappWebServer("waitlist"),
  ],
  projects: [
    {
      name: "standard",
      // exact filenames — a broad regex would also match the expo-*.spec files
      testMatch: [
        "standard.spec.ts",
        "email.spec.ts",
        // m5k:ai:start
        "conversation.spec.ts",
        // m5k:ai:end
        // m5k:files:start
        "files.spec.ts",
        // m5k:files:end
        // m5k:workflows:start
        "workflow.spec.ts",
        // m5k:workflows:end
        // m5k:mcp:start
        "mcp.spec.ts",
        // m5k:mcp:end
      ],
      use: {
        ...devices["Desktop Chrome"],
        baseURL: BASE_URLS.standard,
      },
    },
    {
      name: "waitlist",
      testMatch: ["waitlist.spec.ts", "email.spec.ts"],
      use: {
        ...devices["Desktop Chrome"],
        baseURL: BASE_URLS.waitlist,
      },
    },
  ],
});
