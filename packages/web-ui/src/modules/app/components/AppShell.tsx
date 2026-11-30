import { createContext, type ReactNode, useState } from "react";
import { Outlet } from "react-router";
import { SidebarInset, SidebarProvider } from "../../../components/Sidebar";
import { AppSidebar, type AppSidebarProps } from "./AppSidebar";

export type AppShellProps = {
  header?: ReactNode;
  sidebar: AppSidebarProps;
  fitViewport?: boolean;
};

export type AppShellNavigation = {
  content: ReactNode;
  beforeFooter: ReactNode;
};

// A nested layout route can supply navigation while the app keeps its brand and profile.
export const AppShellNavigationContext = createContext<
  ((navigation: AppShellNavigation | null) => void) | null
>(null);

export function AppShell({ header, sidebar, fitViewport = false }: AppShellProps) {
  const [navigation, setNavigation] = useState<AppShellNavigation | null>(null);
  const bounded = fitViewport || navigation !== null;
  return (
    <SidebarProvider inlineMobileTrigger={bounded}>
      <AppSidebar
        {...sidebar}
        content={navigation ? navigation.content : sidebar.content}
        footer={
          <>
            {navigation?.beforeFooter}
            {sidebar.footer}
          </>
        }
      />
      <SidebarInset className={bounded ? "h-dvh min-h-0 min-w-0 overflow-auto" : undefined}>
        {header}
        <AppShellNavigationContext value={setNavigation}>
          <Outlet />
        </AppShellNavigationContext>
      </SidebarInset>
    </SidebarProvider>
  );
}
