import { defineConfig, devices } from "@playwright/test";
import { EXPO_BASE_URLS, expoWebServer, playwrightDefaults, serverWebServer } from "./servers";

export default defineConfig({
  ...playwrightDefaults,
  webServer: [
    serverWebServer("standard", { expo: true }),
    expoWebServer("standard"),
    serverWebServer("waitlist", { expo: true }),
    expoWebServer("waitlist"),
  ],
  projects: [
    {
      name: "expo-standard",
      testMatch: /.*expo-standard\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: EXPO_BASE_URLS.standard,
      },
    },
    {
      name: "expo-waitlist",
      testMatch: /.*expo-waitlist\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: EXPO_BASE_URLS.waitlist,
      },
    },
  ],
});
