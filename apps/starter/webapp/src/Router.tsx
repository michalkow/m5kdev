// biome-ignore-all assist/source/organizeImports: feature-gated route imports stay in marker blocks
// m5k:support:start
import { Headset } from "lucide-react";
import { SupportAdminRouter } from "@m5kdev/web-ui/modules/support/components/SupportAdminRouter";
// m5k:support:end
import { syncI18nLocale } from "@m5kdev/frontend/modules/app/utils/locale";
import { AuthAdminRouter } from "@m5kdev/web-ui/modules/auth/components/AuthAdminRouter";
import { AuthOrganizationRouter } from "@m5kdev/web-ui/modules/auth/components/AuthOrganizationRouter";
import { AuthPublicRouter } from "@m5kdev/web-ui/modules/auth/components/AuthPublicRouter";
import { AuthUserRouter } from "@m5kdev/web-ui/modules/auth/components/AuthUserRouter";
import { AuthUtilityProtectedRoutes as ProtectedRoutes } from "@m5kdev/web-ui/modules/auth/components/AuthUtilityProtectedRoutes";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useTranslation } from "react-i18next";
import { Route, Routes } from "react-router";
import { z } from "zod";
import { PostsRoute } from "@/modules/posts/PostsRoute";
// m5k:ai:start
import { ConversationRoute } from "@/modules/conversation/ConversationRoute";
// m5k:ai:end
// m5k:files:start
import { FilesRoute } from "@/modules/files/FilesRoute";
// m5k:files:end
// m5k:workflows:start
import { WorkflowsRoute } from "@/modules/workflows/WorkflowsRoute";
// m5k:workflows:end
// m5k:notifications:start
import { NotificationPreferencesRoute } from "@/modules/notification/NotificationPreferencesRoute";
// m5k:notifications:end
import { Layout } from "./Layout";

const preferenceSchema = z.object({
  compactMode: z.boolean().optional(),
  postsPerPage: z.number().min(1).max(20).optional(),
});

const preferenceControls = {
  compactMode: {
    label: "Compact mode",
    element: "switch",
  },
  postsPerPage: {
    label: "Posts per page",
    element: "number",
    min: 1,
    max: 20,
    step: 1,
  },
} as const;

function AuthHeader() {
  const { appName, experience } = useAppConfig();
  const { t } = useTranslation("starter-app");

  return (
    <div className="text-center">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-default-500">
        {t("auth.header.eyebrow")}
      </p>
      <h1 className="mt-3 font-editorial text-4xl text-ink">{appName}</h1>
      <p className="mt-3 text-sm text-default-600">
        {experience?.brand.tagline ?? t("auth.header.tagline")}
      </p>
    </div>
  );
}

export function Router() {
  // m5k:support:start
  const { t } = useTranslation("web-ui");
  // m5k:support:end
  const isWaitlist = import.meta.env.VITE_ENABLE_WAITLIST === "true";

  return (
    <Routes>
      {/* Built-in routers register as function calls so their <Route> elements
          land directly in this tree. */}
      {AuthPublicRouter({
        header: <AuthHeader />,
        waitlist: isWaitlist,
        onLocaleChange: syncI18nLocale,
      })}

      <Route
        element={
          <ProtectedRoutes>
            <Layout />
          </ProtectedRoutes>
        }
      >
        <Route index element={<PostsRoute />} />
        {[
          // m5k:ai:start
          <Route key="conversation" path="conversation" element={<ConversationRoute />} />,
          // m5k:ai:end
          // m5k:files:start
          <Route key="files" path="files" element={<FilesRoute />} />,
          // m5k:files:end
          // m5k:workflows:start
          <Route key="workflows" path="workflows" element={<WorkflowsRoute />} />,
          // m5k:workflows:end
          // m5k:notifications:start
          <Route
            key="notifications"
            path="notifications"
            element={<NotificationPreferencesRoute />}
          />,
          // m5k:notifications:end
        ]}

        {AuthUserRouter({
          schema: preferenceSchema,
          controls: preferenceControls,
          onLocaleChange: syncI18nLocale,
        })}
        {AuthOrganizationRouter({
          schema: preferenceSchema,
          controls: preferenceControls,
        })}
        {AuthAdminRouter({
          enableWaitlist: true,
          // m5k:support:start
          extraLinks: [{ to: "/admin/support", label: t("support.desk"), icon: <Headset /> }],
          extraRoutes: SupportAdminRouter(),
          // m5k:support:end
          enableAccountClaimActions: true,
        })}
      </Route>
    </Routes>
  );
}
