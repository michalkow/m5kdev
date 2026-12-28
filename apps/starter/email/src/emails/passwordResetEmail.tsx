/** @jsxRuntime automatic */

import { CtaButton } from "@m5kdev/email/components/CtaButton";
import { EmailLayout } from "@m5kdev/email/components/EmailLayout";
import type { PasswordResetTemplateProps } from "@m5kdev/email/types";
import { Heading, Text } from "@react-email/components";

import { resolveT } from "../translate";

export default function PasswordResetEmail({
  previewText,
  url,
  brand,
  t,
  htmlLang,
}: PasswordResetTemplateProps) {
  const translate = resolveT(t);

  return (
    <EmailLayout previewText={previewText} brand={brand} htmlLang={htmlLang}>
      <Heading className="mb-4 text-2xl font-bold text-black">
        {translate("passwordReset.title")}
      </Heading>
      <Text className="mb-6 text-base text-gray-700">{translate("passwordReset.body")}</Text>
      <CtaButton href={url}>{translate("passwordReset.action")}</CtaButton>
    </EmailLayout>
  );
}
