import { createContext, type ReactNode, useState } from "react";
import { Outlet } from "react-router";
import { SidebarInset, SidebarProvider } from "../../../components/Sidebar";
import { AppSidebar, type AppSidebarProps } from "./AppSidebar";

export type AppShellProps = {
  header?: ReactNode;
  sidebar: AppSidebarProps;
  insetClassName?: string;
};

export type AppShellNavigation = {
  content: ReactNode;
  beforeFooter: ReactNode;
  insetClassName: string;
};

// A nested layout route can supply navigation while the app keeps its brand and profile.
export const AppShellNavigationContext = createContext<
  ((navigation: AppShellNavigation | null) => void) | null
>(null);

export function AppShell({ header, sidebar, insetClassName }: AppShellProps) {
  const [navigation, setNavigation] = useState<AppShellNavigation | null>(null);
  return (
    <SidebarProvider>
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
      <SidebarInset className={navigation?.insetClassName ?? insetClassName}>
        {header}
        <AppShellNavigationContext value={setNavigation}>
          <Outlet />
        </AppShellNavigationContext>
      </SidebarInset>
    </SidebarProvider>
  );
}
