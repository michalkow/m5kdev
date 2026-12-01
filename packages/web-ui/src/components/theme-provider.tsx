import type { ReactElement, ReactNode } from "react";
import type { Theme } from "../appearance";
import { useTheme as useStoredTheme } from "../hooks/useTheme";
import { ThemeOptionsContext } from "../theme.context";

function ThemeSubscription({ children }: { children: ReactNode }): ReactElement {
  useStoredTheme();
  return <>{children}</>;
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "theme",
}: {
  children: ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
}): ReactElement {
  return (
    <ThemeOptionsContext value={{ defaultTheme, storageKey }}>
      <ThemeSubscription>{children}</ThemeSubscription>
    </ThemeOptionsContext>
  );
}

/** Retained public entry point; both hooks now use the same appearance store. */
export function useTheme(): ReturnType<typeof useStoredTheme> {
  return useStoredTheme();
}
