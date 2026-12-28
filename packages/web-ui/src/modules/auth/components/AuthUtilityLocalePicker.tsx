import { toast } from "@heroui/react";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useAuthLocale } from "@m5kdev/frontend/modules/auth/hooks/useAuthLocale";
import { useTranslation } from "react-i18next";
import { LocaleSelect } from "../internal/LocaleSelect";

export interface AuthUtilityLocalePickerProps {
  onLocaleChange?: (locale: string) => void | Promise<void>;
}

export function AuthUtilityLocalePicker({ onLocaleChange }: AuthUtilityLocalePickerProps) {
  const { t } = useTranslation("web-ui");
  const { locales } = useAppConfig();
  const { locale, isLoading, setLocale, isSettingLocale } = useAuthLocale();

  if (!locales) return null;

  const selectedLocale = locale ?? locales.defaultLocale;

  const handleSelectionChange = (next: string): void => {
    if (next === selectedLocale) return;
    setLocale(
      { locale: next },
      {
        onSuccess: async (nextLocale) => {
          await onLocaleChange?.(nextLocale);
          toast.success(t("web-ui:locale.updated"));
        },
        onError: (error: unknown) => {
          toast.danger(t("web-ui:locale.updateError"), {
            description: error instanceof Error ? error.message : String(error),
          });
        },
      }
    );
  };

  return (
    <div>
      <div className="flex flex-col gap-1 mb-4">
        <p className="text-xl font-semibold">{t("web-ui:locale.title")}</p>
        <p className="text-sm text-muted">{t("web-ui:locale.description")}</p>
      </div>
      <LocaleSelect
        locales={locales.locales}
        label={t("web-ui:locale.label")}
        value={selectedLocale}
        onChange={handleSelectionChange}
        isDisabled={isLoading || isSettingLocale}
      />
    </div>
  );
}
