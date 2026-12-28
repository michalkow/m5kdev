import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Outlet, Routes } from "react-router";
import { AuthPublicRouter } from "../components/AuthPublicRouter";

jest.mock("../components/AuthPublicLayout", () => ({ AuthPublicLayout: () => <Outlet /> }));
jest.mock("../components/AuthPublicLoginRoute", () => ({
  AuthPublicLoginRoute: () => <p>Default login</p>,
}));
jest.mock("../components/AuthPublicSignupRoute", () => ({
  AuthPublicSignupRoute: () => <p>Default signup</p>,
}));
jest.mock("../components/AuthPublicConsentRoute", () => ({
  AuthPublicConsentRoute: () => <p>Default consent</p>,
}));

it.each(["login", "signup", "consent"])(
  "replaces the shared %s screen without competing routes",
  (path) => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/${path}`]}>
        <Routes>
          {AuthPublicRouter({
            header: "One",
            loginElement: <p>Custom login</p>,
            signupElement: <p>Custom signup</p>,
            consentElement: <p>Custom consent</p>,
          })}
        </Routes>
      </MemoryRouter>
    );
    expect(html).toBe(`<p>Custom ${path}</p>`);
  }
);
it.each(["login", "consent"])(
  "keeps the default %s screen when no replacement is configured",
  (path) => {
    expect(
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[`/${path}`]}>
          <Routes>{AuthPublicRouter({ header: "One" })}</Routes>
        </MemoryRouter>
      )
    ).toBe(`<p>Default ${path}</p>`);
  }
);

jest.mock("../components/AuthOrganizationAcceptInvitationRoute", () => ({
  AuthOrganizationAcceptInvitationRoute: () => <p>Other route</p>,
}));
jest.mock("../components/AuthPublicClaimAccountRoute", () => ({
  AuthPublicClaimAccountRoute: () => <p>Other route</p>,
}));
jest.mock("../components/AuthPublicErrorRoute", () => ({
  AuthPublicErrorRoute: () => <p>Other route</p>,
}));
jest.mock("../components/AuthPublicForgotPasswordRoute", () => ({
  AuthPublicForgotPasswordRoute: () => <p>Other route</p>,
}));
jest.mock("../components/AuthPublicResetPasswordRoute", () => ({
  AuthPublicResetPasswordRoute: () => <p>Other route</p>,
}));
jest.mock("../components/AuthPublicSignInCallbackRoute", () => ({
  AuthPublicSignInCallbackRoute: () => <p>Other route</p>,
}));
