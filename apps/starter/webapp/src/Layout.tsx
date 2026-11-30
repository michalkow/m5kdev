// biome-ignore-all assist/source/organizeImports: feature-gated lucide icons stay in marker blocks
// m5k:support:start
import { useMatch } from "react-router";
import { SupportWidget } from "@m5kdev/web-ui/modules/support/components/SupportWidget";
// m5k:support:end
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { AppShell } from "@m5kdev/web-ui/modules/app/components/AppShell";
import { AppSidebarContent } from "@m5kdev/web-ui/modules/app/components/AppSidebarContent";
import { AppSidebarHeader } from "@m5kdev/web-ui/modules/app/components/AppSidebarHeader";
import { AppSidebarUser } from "@m5kdev/web-ui/modules/app/components/AppSidebarUser";
import { AuthOrganizationSelect } from "@m5kdev/web-ui/modules/auth/components/AuthOrganizationSelect";
import { AuthUtilityImpersonationBanner } from "@m5kdev/web-ui/modules/auth/components/AuthUtilityImpersonationBanner";
// m5k:notifications:start
import { NotificationSidebarInbox } from "@m5kdev/web-ui/modules/notification/components/NotificationSidebarInbox";
import { BellIcon } from "lucide-react";
// m5k:notifications:end
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { CircleHelpIcon, FileIcon, UsersIcon } from "lucide-react";
// m5k:ai:start
import { SparklesIcon } from "lucide-react";
// m5k:ai:end
// m5k:files:start
import { ImageIcon } from "lucide-react";
// m5k:files:end
// m5k:workflows:start
import { WorkflowIcon } from "lucide-react";
// m5k:workflows:end
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
// m5k:notifications:start
import { StarterWebPush } from "./modules/notification/StarterWebPush";
// m5k:notifications:end

import { getDocumentationUrl } from "../../documentation";

export function Layout() {
  const { appName, experience, serverUrl } = useAppConfig();
  const { data: session, signOut } = useSession();
  const { t, i18n } = useTranslation("starter-app");
  const navigate = useNavigate();
  // m5k:support:start
  const supportDesk = useMatch("/admin/support");
  // m5k:support:end

  // ephemeral UI state: which collapsible sidebar groups are open
  const [navigationState, setNavigationState] = useState<Record<string, boolean>>({});

  const onSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <>
      <AppShell
        header={<AuthUtilityImpersonationBanner />}
        sidebar={{
          header: (
            <AppSidebarHeader
              logo={{ src: experience?.brand.logo ?? "/logo.svg", alt: appName }}
              title={appName}
            />
          ),
          content: (
            <>
              {/* m5k:notifications:start */}
              <NotificationSidebarInbox enablePush={<StarterWebPush />} />
              {/* m5k:notifications:end */}
              <div className="px-2 group-data-[collapsible=icon]:hidden">
                <AuthOrganizationSelect />
              </div>
              <AppSidebarContent
                navigationItems={[
                  {
                    label: t("layout.navigation.posts"),
                    icon: <FileIcon />,
                    link: "/",
                  },
                  // m5k:ai:start
                  {
                    label: t("layout.navigation.conversation"),
                    icon: <SparklesIcon />,
                    link: "/conversation",
                  },
                  // m5k:ai:end
                  // m5k:files:start
                  {
                    label: t("layout.navigation.files"),
                    icon: <ImageIcon />,
                    link: "/files",
                  },
                  // m5k:files:end
                  // m5k:workflows:start
                  {
                    label: t("layout.navigation.workflows"),
                    icon: <WorkflowIcon />,
                    link: "/workflows",
                  },
                  // m5k:workflows:end
                  // m5k:notifications:start
                  {
                    label: t("layout.navigation.notifications"),
                    icon: <BellIcon />,
                    link: "/notifications",
                  },
                  // m5k:notifications:end
                  {
                    label: t("layout.navigation.members"),
                    icon: <UsersIcon />,
                    link: "/organization/members",
                  },
                  {
                    label: t("layout.navigation.help"),
                    icon: <CircleHelpIcon />,
                    link:
                      experience?.brand.helpUrl ??
                      getDocumentationUrl({
                        url: import.meta.env.VITE_DOCS_URL,
                        serverUrl,
                        development: import.meta.env.DEV,
                        locale: i18n.language,
                      }),
                  },
                ]}
                navigationState={navigationState}
                onNavigationStateChange={setNavigationState}
              />
            </>
          ),
          footer: (
            // data-testid so e2e (and app tests) can assert on the signed-in user
            <div data-testid="session-email" className="contents">
              <AppSidebarUser user={session?.user} onSignOut={onSignOut} />
            </div>
          ),
        }}
      />
      {/* m5k:support:start */}
      <SupportWidget hidden={!!supportDesk} />
      {/* m5k:support:end */}
    </>
  );
}
