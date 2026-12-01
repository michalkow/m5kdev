import { useCallback, useContext, useLayoutEffect, useSyncExternalStore } from "react";
import {
  getAppearanceStore,
  initializeAppearance,
  type ResolvedTheme,
  type Theme,
} from "../appearance";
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
  const { defaultTheme = "system" } = options;
  useLayoutEffect(() => {
    initializeAppearance(options);
  }, [options]);
  const subscribe = useCallback(
    (listener: () => void) => initializeAppearance().subscribe(listener),
    []
  );
  const readTheme = useCallback(
    (): Theme => getAppearanceStore()?.getTheme() ?? defaultTheme,
    [defaultTheme]
  );
  const readResolvedTheme = useCallback((): ResolvedTheme => {
    const store = getAppearanceStore();
    if (store) return store.getResolvedTheme();
    if (defaultTheme !== "system") return defaultTheme;
    return typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }, [defaultTheme]);
  const updateTheme = useCallback(
    (next: Theme): void => {
      initializeAppearance(options).setTheme(next);
    },
    [options]
  );
  const theme = useSyncExternalStore(subscribe, readTheme, () => defaultTheme);
  const resolvedTheme = useSyncExternalStore(
    subscribe,
    readResolvedTheme,
    (): ResolvedTheme => "light"
  );
  return { theme, resolvedTheme, setTheme: updateTheme };
}
