import type { Meta, StoryObj } from "@storybook/react";
import type { ReactElement, ReactNode } from "react";
import { Route } from "react-router";
import { PublicAuthStory } from "../../../../.storybook/PublicAuthStory";
import { AuthPublicResetPasswordRoute } from "./AuthPublicResetPasswordRoute";

interface AuthPublicResetPasswordRouteStoryProps {
  readonly header?: ReactNode;
}

function AuthPublicResetPasswordRouteStory({
  header,
}: AuthPublicResetPasswordRouteStoryProps): ReactElement {
  return (
    <PublicAuthStory header={header} entry="/reset-password?token=storybook">
      <Route path="/reset-password" element={<AuthPublicResetPasswordRoute />} />
      <Route path="/login" element={<div>Login</div>} />
    </PublicAuthStory>
  );
}

const meta = {
  title: "modules/auth/AuthPublicResetPasswordRoute",
  component: AuthPublicResetPasswordRouteStory,
  tags: ["autodocs"],
} satisfies Meta<typeof AuthPublicResetPasswordRouteStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
