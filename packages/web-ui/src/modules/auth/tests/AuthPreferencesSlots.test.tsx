import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { AuthOrganizationPreferences } from "../components/AuthOrganizationPreferences";
import { AuthUserPreferences } from "../components/AuthUserPreferences";

jest.mock("@m5kdev/frontend/modules/app/hooks/useAppTrpc", () => ({
  useAppTRPC: () => ({
    auth: {
      getPreferences: { queryOptions: () => ({}) },
      setPreferences: { mutationOptions: () => ({}) },
      getOrganizationPreferences: { queryOptions: () => ({}) },
      setOrganizationPreferences: { mutationOptions: () => ({}) },
    },
  }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: {} }),
  useMutation: () => ({ mutate: jest.fn() }),
  useQueryClient: () => ({}),
}));
jest.mock("@m5kdev/frontend/modules/auth/hooks/useSession", () => ({
  useSession: () => ({ data: { session: { activeOrganizationId: "org" } } }),
}));
jest.mock("@heroui/react", () => ({ toast: { danger: jest.fn() } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../components/AuthUtilityPreferencesEditor", () => ({
  AuthUtilityPreferencesEditor: () => <form>Preferences</form>,
}));
jest.mock("../components/AuthUserProfileEditor", () => ({
  AuthUserProfileEditor: () => <p>Profile</p>,
}));
jest.mock("../components/AuthOrganizationProfile", () => ({
  AuthOrganizationProfile: () => <p>Organization</p>,
}));
jest.mock("../components/AuthUtilityLocalePicker", () => ({ AuthUtilityLocalePicker: () => null }));
jest.mock("../components/AuthUtilityThemePicker", () => ({ AuthUtilityThemePicker: () => null }));
jest.mock("../components/AuthCloseUserDangerZone", () => ({
  AuthCloseUserDangerZone: () => <p>Close User</p>,
}));
jest.mock("../components/AuthCloseOrganizationDangerZone", () => ({
  AuthCloseOrganizationDangerZone: () => <p>Close Organization</p>,
}));

it.each(["user", "organization"])(
  "inserts app sections before the %s danger zone and can hide preferences",
  (scope) => {
    const children: ReactNode = <aside>App section</aside>;
    const props = { schema: z.object({}), controls: {}, showPreferences: false, children };
    const html = renderToStaticMarkup(
      scope === "user" ? (
        <AuthUserPreferences {...props} />
      ) : (
        <AuthOrganizationPreferences {...props} />
      )
    );
    expect(html).toContain("App section");
    expect(html).not.toContain("<form>");
    expect(html.indexOf("App section")).toBeLessThan(
      html.indexOf(scope === "user" ? "Close User" : "Close Organization")
    );
  }
);

it.each(["user", "organization"])("keeps the existing %s preferences form by default", (scope) => {
  const props = { schema: z.object({}), controls: {} };
  const html = renderToStaticMarkup(
    scope === "user" ? (
      <AuthUserPreferences {...props} />
    ) : (
      <AuthOrganizationPreferences {...props} />
    )
  );
  expect(html).toContain("<form>Preferences</form>");
});
