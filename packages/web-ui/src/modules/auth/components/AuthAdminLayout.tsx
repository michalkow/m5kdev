import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { ArrowLeft, Blocks, Building2, ListChecks, Users } from "lucide-react";
import { useContext, useLayoutEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useNavigate } from "react-router";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "../../../components/Sidebar";
import {
  AppShell,
  type AppShellNavigation,
  AppShellNavigationContext,
} from "../../app/components/AppShell";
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
        className="aria-[current=page]:bg-default-200 aria-[current=page]:font-medium"
      >
        <NavLink to={to} onClick={() => setOpenMobile(false)}>
          {icon ?? <Blocks />}
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function StandaloneAdminShell({ navigation }: { navigation: AppShellNavigation }) {
  const { appName, experience } = useAppConfig();
  const { data: session, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <AppShell
      insetClassName={navigation.insetClassName}
      sidebar={{
        header: (
          <AppSidebarHeader
            title={appName}
            logo={{ src: experience?.brand.logo ?? "/logo.svg", alt: appName }}
          />
        ),
        content: navigation.content,
        footer: (
          <>
            {navigation.beforeFooter}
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
  const navigation = useMemo(
    () => ({
      insetClassName: "h-dvh min-h-0 min-w-0 overflow-auto",
      content: (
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
      ),
      beforeFooter: (
        <SidebarMenu>
          <AdminLink to="/" icon={<ArrowLeft />} label={t("auth.admin.backToApp")} />
        </SidebarMenu>
      ),
    }),
    [enableWaitlist, extraLinks, t]
  );

  useLayoutEffect(() => {
    if (!setNavigation) return;
    setNavigation(navigation);
    return () => setNavigation(null);
  }, [navigation, setNavigation]);

  return setNavigation ? <Outlet /> : <StandaloneAdminShell navigation={navigation} />;
}
