import { EXPERIENCE_BOOTSTRAP_ELEMENT } from "@m5kdev/commons/modules/app/experience.constants";

export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export interface AppearanceOptions {
  storageKey?: string;
  defaultTheme?: Theme;
  themeKey?: string;
  variables?: Readonly<Record<`--${string}`, string>>;
}
export interface AppearanceStore {
  getTheme: () => Theme;
  getResolvedTheme: () => ResolvedTheme;
  setTheme: (theme: Theme) => void;
  subscribe: (listener: () => void) => () => void;
  configure: (options: AppearanceOptions) => void;
  dispose: () => void;
}

/** Read existing document state without initializing listeners, storage or the DOM. */
export function getAppearanceStore(): AppearanceStore | undefined {
  return typeof window === "undefined"
    ? undefined
    : (window as Window & { __m5kdevAppearance?: AppearanceStore }).__m5kdevAppearance;
}

/** Self-contained so its built function body can also run as a blocking head script. */
export function initializeAppearance(options: AppearanceOptions = {}): AppearanceStore {
  const browser = window as Window & { __m5kdevAppearance?: AppearanceStore };
  if (browser.__m5kdevAppearance) {
    browser.__m5kdevAppearance.configure(options);
    return browser.__m5kdevAppearance;
  }
  let configuration = { storageKey: "theme", defaultTheme: "system" as Theme, ...options };
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const listeners = new Set<() => void>();
  const valid = (value: string | null): value is Theme =>
    value === "light" || value === "dark" || value === "system";
  const read = (): Theme => {
    try {
      const current = localStorage.getItem(configuration.storageKey);
      if (valid(current)) return current;
      if (configuration.storageKey === "theme") {
        const legacy = localStorage.getItem("vite-ui-theme");
        if (valid(legacy)) {
          try {
            localStorage.setItem("theme", legacy);
          } catch {
            /* A readable preference still applies. */
          }
          return legacy;
        }
      }
    } catch {
      /* Browser storage is optional. */
    }
    return configuration.defaultTheme;
  };
  let theme = read();
  const resolved = (): ResolvedTheme =>
    theme === "system" ? (media.matches ? "dark" : "light") : theme;
  const apply = (): void => {
    const root = document.documentElement;
    const mode = resolved();
    root.classList.remove("light", "dark");
    root.classList.add(mode);
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    if (configuration.themeKey) root.dataset.brand = configuration.themeKey;
    for (const [key, value] of Object.entries(configuration.variables ?? {}))
      root.style.setProperty(key, value);
  };
  const notify = (): void => {
    apply();
    for (const listener of listeners) listener();
  };
  const systemChanged = (): void => {
    if (theme === "system") notify();
  };
  const storageChanged = (event: StorageEvent): void => {
    if (event.key === null || event.key === configuration.storageKey) {
      theme = read();
      notify();
    }
  };
  const store: AppearanceStore = {
    getTheme: () => theme,
    getResolvedTheme: resolved,
    setTheme: (next) => {
      theme = next;
      try {
        localStorage.setItem(configuration.storageKey, next);
      } catch {
        /* Keep the document-local selection. */
      }
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    configure: (next) => {
      if (
        Object.entries(next).every(
          ([key, value]) => configuration[key as keyof AppearanceOptions] === value
        )
      )
        return;
      const previous = configuration;
      configuration = { ...configuration, ...next };
      if (
        previous.storageKey !== configuration.storageKey ||
        previous.defaultTheme !== configuration.defaultTheme
      )
        theme = read();
      notify();
    },
    dispose: () => {
      media.removeEventListener("change", systemChanged);
      window.removeEventListener("storage", storageChanged);
      listeners.clear();
      delete browser.__m5kdevAppearance;
    },
  };
  browser.__m5kdevAppearance = store;
  media.addEventListener("change", systemChanged);
  window.addEventListener("storage", storageChanged);
  apply();
  return store;
}

/** Place the result in a blocking head script; honor the application's CSP nonce policy. */
export function createAppearanceScript(options: AppearanceOptions = {}): string {
  const serialized = JSON.stringify(options).replaceAll("<", "\\u003c");
  return `;(() => { const options = ${serialized}; const raw = document.getElementById(${JSON.stringify(EXPERIENCE_BOOTSTRAP_ELEMENT)})?.textContent; if (raw) { const bootstrap = JSON.parse(raw); const key = bootstrap.experience?.brand?.themeKey; if (options.themeKey === undefined && typeof key === "string") options.themeKey = key; } (${initializeAppearance.toString()})(options); })();`;
}
