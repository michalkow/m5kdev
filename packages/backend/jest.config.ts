import type { Config } from "jest";

const config: Config = {
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.test.ts"],
  transform: {
    "^.+\\.mjs$": "<rootDir>/jest-esm-transform.cjs",
    "^.+\\.js$": "<rootDir>/jest-esm-transform.cjs",
    "^.+\\.(t|j)s$": ["ts-jest", { tsconfig: { allowJs: true } }],
  },
  transformIgnorePatterns: [],
  moduleNameMapper: {
    "^@m5kdev/backend/(.*)$": "<rootDir>/src/$1",
  },
  verbose: true,
  setupFilesAfterEnv: ["<rootDir>/src/test/postgresql.setup.ts"],
};

export default config;
