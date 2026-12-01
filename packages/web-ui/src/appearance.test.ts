/** @jest-environment jsdom */
import { createAppearanceScript, initializeAppearance } from "./appearance";

let dark = true;
const listeners = new Set<() => void>();
beforeEach(() => {
  localStorage.clear();
  dark = true;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, callback: () => void) => listeners.add(callback),
      removeEventListener: (_: string, callback: () => void) => listeners.delete(callback),
    }),
  });
});
afterEach(() => {
  initializeAppearance().dispose();
  document.documentElement.removeAttribute("style");
});
it("applies the legacy preference and app presentation through a standalone blocking script", () => {
  localStorage.setItem("vite-ui-theme", "light");
  Function(createAppearanceScript({ themeKey: "partner", variables: { "--accent": "#f00" } }))();
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(document.documentElement.dataset.brand).toBe("partner");
  expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#f00");
  expect(localStorage.getItem("theme")).toBe("light");
  const store = initializeAppearance();
  store.setTheme("system");
  expect(store.getResolvedTheme()).toBe("dark");
  dark = false;
  for (const listener of listeners) listener();
  expect(document.documentElement.dataset.theme).toBe("light");
});
it("keeps a readable legacy preference when storage writes are denied", () => {
  localStorage.setItem("vite-ui-theme", "light");
  const denied = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });
  try {
    const store = initializeAppearance();
    expect(store.getTheme()).toBe("light");
    store.setTheme("dark");
    expect(store.getTheme()).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  } finally {
    denied.mockRestore();
  }
});

it("uses system appearance without storage and reacts to another tab", () => {
  const denied = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
  const store = initializeAppearance();
  expect(store.getResolvedTheme()).toBe("dark");
  store.setTheme("light");
  expect(store.getResolvedTheme()).toBe("light");
  denied.mockRestore();
  localStorage.setItem("theme", "dark");
  window.dispatchEvent(new StorageEvent("storage", { key: "theme" }));
  expect(store.getResolvedTheme()).toBe("dark");
});
