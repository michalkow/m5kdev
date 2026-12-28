import { AppConfigProvider } from "@m5kdev/frontend/modules/app/components/AppConfigProvider";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import type { ReactElement, ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { AuthPublicLayout } from "../src/modules/auth/components/AuthPublicLayout";

function StoryHeader(): ReactElement {
  return (
    <>
      <div className="flex size-8 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
        A
      </div>
      Acme Inc.
    </>
  );
}

export function PublicAuthStory({
  header = <StoryHeader />,
  entry,
  children,
}: {
  header?: ReactNode;
  entry: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="bg-background text-foreground">
      <AppConfigProvider
        config={{
          appUrl: "http://localhost:6006",
          serverUrl: "http://localhost:3000",
          appName: "Storybook",
        }}
      >
        <MemoryRouter initialEntries={[entry]}>
          <NuqsAdapter>
            <Routes>
              <Route element={<AuthPublicLayout header={header} />}>{children}</Route>
            </Routes>
          </NuqsAdapter>
        </MemoryRouter>
      </AppConfigProvider>
    </div>
  );
}
