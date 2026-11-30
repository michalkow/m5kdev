import { Button, Input, TextField } from "@heroui/react";
import { useListUsers } from "@m5kdev/frontend/modules/auth/hooks/useAuthAdmin";
import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";

export function SupportPersonPicker({
  staff = false,
  onChoose,
  initial,
}: {
  staff?: boolean;
  onChoose: (id: string, label?: string) => void;
  initial?: string;
}) {
  const { t } = useTranslation("web-ui");
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState(initial ?? "");
  const search = useDeferredValue(term.trim());
  const people = useListUsers({
    query: {
      limit: 12,
      sortBy: "name",
      sortDirection: "asc",
      ...(search
        ? ({
            searchField: search.includes("@") ? "email" : "name",
            searchValue: search,
            searchOperator: "contains",
          } as const)
        : {}),
      ...(staff
        ? ({ filterField: "role", filterValue: "admin", filterOperator: "eq" } as const)
        : {}),
    },
  });
  if (chosen)
    return (
      <div className="flex items-center gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{chosen}</span>
        <Button
          variant="tertiary"
          size="sm"
          onPress={() => {
            setChosen("");
            onChoose("");
          }}
        >
          {t("support.chat.change")}
        </Button>
      </div>
    );
  return (
    <div className="grid gap-1">
      <TextField aria-label={t("support.chat.personSearch")} value={term} onChange={setTerm}>
        <Input placeholder={t("support.chat.personSearch")} />
      </TextField>
      <div className="max-h-32 overflow-y-auto rounded-lg border border-border">
        {people.data?.users.map((person) => (
          <Button
            key={person.id}
            variant="tertiary"
            size="sm"
            className="flex w-full justify-start"
            onPress={() => {
              setChosen(person.name || person.email);
              onChoose(person.id, person.name || person.email);
            }}
          >
            <span className="truncate">
              {person.name} <span className="font-normal text-muted">{person.email}</span>
            </span>
          </Button>
        ))}
        {!people.data?.users.length && (
          <p className="p-2 text-xs text-muted">
            {t(
              people.isLoading
                ? "support.loading"
                : people.isError
                  ? "support.failed"
                  : "support.chat.noPeople"
            )}
          </p>
        )}
      </div>
    </div>
  );
}
