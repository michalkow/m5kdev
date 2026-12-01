import { AppConfigProvider } from "@m5kdev/frontend/modules/app/components/AppConfigProvider";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useAuthPublicSignIn } from "../hooks/useAuthPublicSignIn";

const mockSocial = jest.fn().mockResolvedValue({});
jest.mock("@heroui/react", () => ({ toast: { danger: jest.fn() } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@m5kdev/frontend/modules/auth/hooks/useAuthClient", () => ({
  useAuthClient: () => ({ signIn: { social: mockSocial } }),
}));
jest.mock("@m5kdev/frontend/modules/auth/hooks/useSession", () => ({
  useSession: () => ({ data: null, hasSignInHandler: false }),
}));

it("cancels social signup or sends app metadata while retaining the signed continuation", async () => {
  const beforeSignUp = jest.fn().mockResolvedValue(false);
  let submit: ReturnType<typeof useAuthPublicSignIn> = async () => {
    throw new Error("Probe did not render");
  };
  function Probe(): ReactElement {
    submit = useAuthPublicSignIn({
      returnTo: "/",
      requestSignUp: true,
      additionalData: { experienceFlow: "original" },
      beforeSignUp,
    });
    return <span>Signup</span>;
  }
  renderToStaticMarkup(
    <AppConfigProvider
      config={{ appName: "One", appUrl: "https://one.example", serverUrl: "https://one.example" }}
    >
      <Probe />
    </AppConfigProvider>
  );
  await submit("google");
  expect(mockSocial).not.toHaveBeenCalled();
  beforeSignUp.mockResolvedValue({
    headers: { "X-App-Terms": "accepted" },
    additionalData: { terms: "accepted", experienceFlow: "replace" },
  });
  await submit("google");
  expect(mockSocial).toHaveBeenCalledWith(
    expect.objectContaining({
      requestSignUp: true,
      additionalData: { terms: "accepted", experienceFlow: "original" },
    }),
    { headers: { "X-App-Terms": "accepted" } }
  );
});
