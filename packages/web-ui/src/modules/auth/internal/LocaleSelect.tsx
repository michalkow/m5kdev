import { Label, ListBox, Select } from "@heroui/react";
import type { AuthLocaleDefinition } from "@m5kdev/commons/modules/auth/auth.locale";
import { useTranslation } from "react-i18next";

interface LocaleSelectProps {
  locales: readonly AuthLocaleDefinition[];
  value: string;
  label: string;
  onChange: (locale: string) => void;
  className?: string;
  isDisabled?: boolean;
}

export function LocaleSelect({
  locales,
  value,
  label,
  onChange,
  className,
  isDisabled,
}: LocaleSelectProps) {
  const { t } = useTranslation("web-ui");
  return (
    <Select
      aria-label={label}
      selectedKey={value}
      onSelectionChange={(key) => {
        if (key !== null) onChange(String(key));
      }}
      className={className}
      isDisabled={isDisabled}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {locales.map((localeOption) => {
            const optionLabel = t(`web-ui:locale.name.${localeOption.code}`, {
              defaultValue: localeOption.displayName,
            });
            return (
              <ListBox.Item key={localeOption.code} id={localeOption.code} textValue={optionLabel}>
                <Label>{optionLabel}</Label>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            );
          })}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
