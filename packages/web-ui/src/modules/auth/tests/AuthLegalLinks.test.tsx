import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { AuthPublicLoginRoute } from "../components/AuthPublicLoginRoute";

jest.mock("@heroui/react", () => {
  const Block = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Card: Object.assign(Block, { Header: Block, Content: Block }) };
});
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../components/AuthPublicLoginForm", () => ({ AuthPublicLoginForm: () => <form /> }));

it("links the shared login screen to the app's legal documents", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <AuthPublicLoginRoute termsOfServiceUrl="/tos" privacyPolicyUrl="/privacy" />
    </MemoryRouter>
  );
  expect(html).toContain('href="/tos"');
  expect(html).toContain('href="/privacy"');
});
