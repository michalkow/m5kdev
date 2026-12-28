import type { Meta, StoryObj } from "@storybook/react";
import type { ReactElement, ReactNode } from "react";
import { Route } from "react-router";
import { PublicAuthStory } from "../../../../.storybook/PublicAuthStory";
import { AuthPublicLoginRoute } from "./AuthPublicLoginRoute";

interface AuthPublicLoginRouteStoryProps {
  readonly providers?: string[];
  readonly header?: ReactNode;
}

function AuthPublicLoginRouteStory({
  providers,
  header,
}: AuthPublicLoginRouteStoryProps): ReactElement {
  return (
    <PublicAuthStory header={header} entry="/login">
      <Route path="/login" element={<AuthPublicLoginRoute providers={providers} />} />
    </PublicAuthStory>
  );
}

const meta = {
  title: "modules/auth/AuthPublicLoginRoute",
  component: AuthPublicLoginRouteStory,
  tags: ["autodocs"],
} satisfies Meta<typeof AuthPublicLoginRouteStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithSocialProviders: Story = {
  args: {
    providers: ["google", "linkedin", "microsoft"],
  },
};
