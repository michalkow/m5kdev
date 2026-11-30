import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { ArrowLeft, Blocks, Building2, ListChecks, Users } from "lucide-react";
import { type ReactNode, useContext, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useNavigate } from "react-router";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "../../../components/Sidebar";
import { AppShell, AppShellNavigationContext } from "../../app/components/AppShell";
import { AppSidebarHeader } from "../../app/components/AppSidebarHeader";
import { AppSidebarUser } from "../../app/components/AppSidebarUser";
import type { AuthAdminExtraLink } from "../types";

function AdminLink({ to, icon, label }: AuthAdminExtraLink) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        tooltip={label}
        className="aria-[current=page]:bg-accent/10 aria-[current=page]:font-medium aria-[current=page]:text-accent"
      >
        <NavLink to={to} onClick={() => setOpenMobile(false)}>
          {icon ?? <Blocks />}
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function BackToApp() {
  const { t } = useTranslation("web-ui");
  return (
    <SidebarMenu>
      <AdminLink to="/" icon={<ArrowLeft />} label={t("auth.admin.backToApp")} />
    </SidebarMenu>
  );
}

function StandaloneAdminShell({ content }: { content: ReactNode }) {
  const { appName, experience } = useAppConfig();
  const { data: session, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <AppShell
      fitViewport
      sidebar={{
        header: (
          <AppSidebarHeader
            title={appName}
            logo={{ src: experience?.brand.logo ?? "/logo.svg", alt: appName }}
          />
        ),
        content,
        footer: (
          <>
            <BackToApp />
            <AppSidebarUser
              user={session?.user}
              onSignOut={async () => {
                await signOut();
                navigate("/login");
              }}
            />
          </>
        ),
      }}
    />
  );
}

export function AuthAdminLayout({
  enableWaitlist,
  extraLinks,
}: {
  enableWaitlist: boolean;
  extraLinks?: readonly AuthAdminExtraLink[];
}) {
  const { t } = useTranslation("web-ui");
  const setNavigation = useContext(AppShellNavigationContext);
  const [sidebarContent, setSidebarContent] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!setNavigation) return;
    setNavigation({
      content: <div className="contents" ref={setSidebarContent} />,
      beforeFooter: <BackToApp />,
    });
    return () => setNavigation(null);
  }, [setNavigation]);

  const links = (
    <nav aria-label={t("auth.admin.tabs")}>
      <SidebarGroup>
        <SidebarMenu>
          <AdminLink to="/admin/users" icon={<Users />} label={t("auth.admin.users")} />
          <AdminLink
            to="/admin/organizations"
            icon={<Building2 />}
            label={t("auth.admin.organizations")}
          />
          {enableWaitlist && (
            <AdminLink
              to="/admin/waitlist"
              icon={<ListChecks />}
              label={t("auth.admin.waitlist")}
            />
          )}
          {extraLinks?.map((link) => (
            <AdminLink key={link.to} {...link} />
          ))}
        </SidebarMenu>
      </SidebarGroup>
    </nav>
  );

  if (!setNavigation) return <StandaloneAdminShell content={links} />;
  // Keep relative module links in the declaring route's context.
  return (
    <>
      {sidebarContent && createPortal(links, sidebarContent)}
      <Outlet />
    </>
  );
}
