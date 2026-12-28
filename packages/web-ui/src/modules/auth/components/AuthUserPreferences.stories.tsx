import type { Meta, StoryObj } from "@storybook/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { AuthUtilityPreferencesEditor, type ControlsFor } from "./AuthUtilityPreferencesEditor";

const preferencesSchema = z.object({
  emailNotifications: z.boolean(),
  theme: z.enum(["light", "dark", "system"]),
  itemsPerPage: z.number().min(5).max(100),
});

type PreferencesValues = z.infer<typeof preferencesSchema>;

const preferencesControls: ControlsFor<PreferencesValues> = {
  emailNotifications: {
    label: "Email notifications",
    element: "switch",
  },
  theme: {
    label: "Theme",
    element: "select",
    options: [
      { label: "Light", value: "light" },
      { label: "Dark", value: "dark" },
      { label: "System", value: "system" },
    ],
  },
  itemsPerPage: {
    label: "Items per page",
    element: "number",
    min: 5,
    max: 100,
    step: 5,
  },
};

function AuthUserPreferencesStory({
  isLoading,
  isPending,
  initialPreferences,
}: {
  isLoading: boolean;
  isPending: boolean;
  initialPreferences: PreferencesValues;
}): ReactElement {
  const { t } = useTranslation("web-ui");
  return (
    <div className="bg-background text-foreground">
      <AuthUtilityPreferencesEditor
        schema={preferencesSchema}
        controls={preferencesControls}
        values={initialPreferences}
        isLoading={isLoading}
        isPending={isPending}
        labels={{
          title: t("web-ui:preferences.title"),
          submit: t("web-ui:preferences.submit"),
          updated: t("web-ui:preferences.updated"),
          updateError: t("web-ui:preferences.updateError"),
          loading: t("web-ui:preferences.loading"),
        }}
        updateValues={(_, options) => options.onSuccess?.()}
      />
    </div>
  );
}

const meta = {
  title: "modules/auth/AuthUserPreferences",
  component: AuthUserPreferencesStory,
  tags: ["autodocs"],
  args: {
    isLoading: false,
    isPending: false,
    initialPreferences: {
      emailNotifications: true,
      theme: "system",
      itemsPerPage: 25,
    } satisfies PreferencesValues,
  },
} satisfies Meta<typeof AuthUserPreferencesStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = {
  args: {
    isLoading: true,
  },
};

export const SubmitPending: Story = {
  args: {
    isPending: true,
  },
};
