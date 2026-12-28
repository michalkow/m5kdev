import { TextDecoder, TextEncoder } from "node:util";

// React Router uses the browser encoding APIs, which jsdom does not provide.
Object.assign(globalThis, { TextDecoder, TextEncoder });

jest.mock("better-auth/react", () => ({ createAuthClient: () => ({}) }), { virtual: true });
jest.mock(
  "better-auth/client/plugins",
  () => ({
    adminClient: () => ({}),
    inferAdditionalFields: () => ({}),
    inferOrgAdditionalFields: () => ({}),
    lastLoginMethodClient: () => ({}),
    organizationClient: () => ({}),
  }),
  { virtual: true }
);
