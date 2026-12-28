import { toast } from "@heroui/react";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useTranslation } from "react-i18next";
import { LocaleSelect } from "../internal/LocaleSelect";

export interface AuthPublicLocaleSwitcherProps {
  value: string;
  onChange: (locale: string) => void | Promise<void>;
}

export function AuthPublicLocaleSwitcher({ value, onChange }: AuthPublicLocaleSwitcherProps) {
  const { t } = useTranslation("web-ui");
  const { locales } = useAppConfig();

  if (!locales || locales.locales.length <= 1) return null;

  const handleSelectionChange = (next: string): void => {
    if (next === value) return;

    void Promise.resolve(onChange(next))
      .then(() => {
        toast.success(t("web-ui:locale.updated"));
      })
      .catch((error: unknown) => {
        toast.danger(t("web-ui:locale.updateError"), {
          description: error instanceof Error ? error.message : String(error),
        });
      });
  };

  return (
    <LocaleSelect
      locales={locales.locales}
      label={t("web-ui:locale.label")}
      value={value}
      onChange={handleSelectionChange}
      className="min-w-36"
    />
  );
}
