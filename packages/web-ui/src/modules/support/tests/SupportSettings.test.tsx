/** @jest-environment jsdom */

import { supportSaveSettingsSchema } from "@m5kdev/commons/modules/support/support.schema";
import { fromPartial } from "@total-typescript/shoehorn";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SupportSettings } from "../components/SupportSettings";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const budget = {
  monthlyCalls: 100,
  dailyUserCalls: 10,
  maxInputCharacters: 5000,
  maxOutputCharacters: 5000,
  concurrency: 2,
  attempts: 1,
  timeoutMs: 1000,
};
const calendar = {
  timeZone: "Europe/Warsaw",
  weekly: [{ day: 1, opens: "09:00", closes: "17:00" }],
  holidays: ["2026-12-25"],
};

async function mount(enabled = false, savedBudget?: typeof budget) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const saveSettings = jest.fn(async (input: unknown) => supportSaveSettingsSchema.parse(input));
  await act(async () => {
    root.render(
      <SupportSettings
        state={fromPartial({
          settings: {
            version: 0,
            locales: ["en"],
            nativeLocales: ["en"],
            fallbackLocale: "en",
            workingLocale: "en",
            translation: { enabled, budget: savedBudget },
            ai: { enabled, budget: savedBudget },
            csatEnabled: false,
            calendar,
            replyExpectation: "We reply within one working day.",
          },
          saveSettings,
        })}
      />
    );
  });
  const form = host.querySelector("form");
  if (!form) throw new Error("Settings form missing");
  const input = (name: string) => {
    const element = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!element) throw new Error(`Missing ${name}`);
    return element;
  };
  return {
    form,
    host,
    input,
    saveSettings,
    dispose: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

it.each(["translation", "ai"])(
  "blocks saving %s with blank usage limits before it reaches the server",
  async (kind) => {
    const view = await mount();
    try {
      await act(async () => view.input(`${kind}.enabled`).click());
      await act(async () => view.form.requestSubmit());
      expect(view.saveSettings).not.toHaveBeenCalled();
      expect(view.input(`${kind}.monthlyCalls`).validity.valueMissing).toBe(true);
    } finally {
      await view.dispose();
    }
  }
);

it("submits configured limits accepted by the server schema", async () => {
  const view = await mount(true, budget);
  try {
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    const payload = view.saveSettings.mock.calls[0][0];
    expect(supportSaveSettingsSchema.safeParse(payload).success).toBe(true);
    expect(payload).toMatchObject({
      translation: { enabled: true, budget },
      ai: { enabled: true, budget },
      replyExpectation: "We reply within one working day.",
    });
  } finally {
    await view.dispose();
  }
});

it("preserves saved hours, time zone and holidays when saving the calendar", async () => {
  const view = await mount();
  try {
    const form = view.host.querySelectorAll("form")[2];
    await act(async () => form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({ calendar });
    expect(supportSaveSettingsSchema.safeParse(view.saveSettings.mock.calls[0][0]).success).toBe(
      true
    );
  } finally {
    await view.dispose();
  }
});

it.each([
  ["monthlyCalls", 1000001],
  ["dailyUserCalls", 10001],
  ["maxInputCharacters", 100001],
  ["maxOutputCharacters", 100001],
  ["concurrency", 21],
  ["attempts", 4],
  ["timeoutMs", 99],
  ["timeoutMs", 60001],
  ["attempts", 1.5],
])("blocks out-of-range %s=%s", async (key, value) => {
  const view = await mount(true, { ...budget, [key]: value });
  try {
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).not.toHaveBeenCalled();
    expect(view.input(`ai.${key}`).validity.valid).toBe(false);
  } finally {
    await view.dispose();
  }
});

it("allows saving disabled automation with empty limits", async () => {
  const view = await mount();
  try {
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    expect(supportSaveSettingsSchema.safeParse(view.saveSettings.mock.calls[0][0]).success).toBe(
      true
    );
  } finally {
    await view.dispose();
  }
});

it("saves newly entered limits after enabling AI", async () => {
  const view = await mount();
  try {
    await act(async () => view.input("ai.enabled").click());
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setValue) throw new Error("Input value setter missing");
    for (const [key, value] of Object.entries(budget)) {
      const input = view.input(`ai.${key}`);
      await act(async () => {
        setValue.call(input, String(value));
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({
      ai: { enabled: true, budget },
      translation: { enabled: false },
    });
    expect(supportSaveSettingsSchema.safeParse(view.saveSettings.mock.calls[0][0]).success).toBe(
      true
    );
  } finally {
    await view.dispose();
  }
});

it("allows disabling automation even when its saved limits are invalid", async () => {
  const view = await mount(true, { ...budget, attempts: 4 });
  try {
    await act(async () => {
      view.input("ai.enabled").click();
      view.input("translation.enabled").click();
    });
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({
      ai: { enabled: false },
      translation: { enabled: false },
    });
    expect(supportSaveSettingsSchema.safeParse(view.saveSettings.mock.calls[0][0]).success).toBe(
      true
    );
  } finally {
    await view.dispose();
  }
});
