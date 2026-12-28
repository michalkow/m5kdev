import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useTranslation } from "react-i18next";
import { LocaleSelect } from "../internal/LocaleSelect";

export interface AuthLocaleSelectProps {
  value: string;
  onChange: (locale: string) => void;
  label?: string;
  description?: string;
}

export function AuthLocaleSelect({ value, onChange, label, description }: AuthLocaleSelectProps) {
  const { t } = useTranslation("web-ui");
  const { locales } = useAppConfig();

  if (!locales) return null;

  const resolvedLabel = label ?? t("web-ui:locale.label");

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{resolvedLabel}</p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <LocaleSelect
        locales={locales.locales}
        label={resolvedLabel}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}
