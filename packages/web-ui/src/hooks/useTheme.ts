import { useContext, useSyncExternalStore } from "react";
import { initializeAppearance, type ResolvedTheme, type Theme } from "../appearance";
import { ThemeOptionsContext } from "../theme.context";

export function setTheme(theme: Theme): void {
  if (typeof window !== "undefined") initializeAppearance().setTheme(theme);
}

export function useTheme(): {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
} {
  const options = useContext(ThemeOptionsContext);
  const store = typeof window === "undefined" ? undefined : initializeAppearance(options);
  const theme = useSyncExternalStore(
    store?.subscribe ?? (() => () => {}),
    store?.getTheme ?? (() => options.defaultTheme ?? "system"),
    () => options.defaultTheme ?? "system"
  );
  const resolvedTheme = useSyncExternalStore<ResolvedTheme>(
    store?.subscribe ?? (() => () => {}),
    store?.getResolvedTheme ?? (() => "light"),
    () => "light"
  );
  return { theme, resolvedTheme, setTheme: store?.setTheme ?? setTheme };
}
