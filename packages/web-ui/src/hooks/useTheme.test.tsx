/** @jest-environment jsdom */
import { act, type ReactElement, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { initializeAppearance } from "../appearance";
import { ThemeProvider, useTheme as useProviderTheme } from "../components/theme-provider";
import { useTheme } from "./useTheme";

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  });
});
afterEach(() => {
  initializeAppearance().dispose();
  document.body.replaceChildren();
});

it("does not change committed appearance when a different provider render suspends", async () => {
  const store = initializeAppearance({ storageKey: "committed", defaultTheme: "dark" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Pending(): ReactElement {
    throw new Promise<void>(() => {});
  }
  try {
    await act(async () => {
      root.render(
        <Suspense fallback={<p>pending</p>}>
          <ThemeProvider storageKey="discarded" defaultTheme="light">
            <Pending />
          </ThemeProvider>
        </Suspense>
      );
    });
    expect(container.textContent).toBe("pending");
    expect(store.getTheme()).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  } finally {
    await act(async () => root.unmount());
  }
});

it("commits custom-key preferences through both supported theme hooks", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Probe(): ReactElement {
    const shared = useTheme();
    const provider = useProviderTheme();
    return (
      <output>
        {shared.theme}:{provider.theme}:{shared.resolvedTheme}
      </output>
    );
  }
  try {
    await act(async () =>
      root.render(
        <ThemeProvider storageKey="custom-key" defaultTheme="light">
          <Probe />
        </ThemeProvider>
      )
    );
    expect(container.textContent).toBe("light:light:light");
    await act(async () => initializeAppearance().setTheme("dark"));
    expect(container.textContent).toBe("dark:dark:dark");
    expect(localStorage.getItem("custom-key")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  } finally {
    await act(async () => root.unmount());
  }
});
