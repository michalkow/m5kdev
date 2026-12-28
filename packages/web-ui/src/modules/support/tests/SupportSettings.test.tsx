/** @jest-environment jsdom */

import { supportSaveSettingsSchema } from "@m5kdev/commons/modules/support/support.schema";
import { fromPartial } from "@total-typescript/shoehorn";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SupportCalendarSettings } from "../components/SupportCalendarSettings";
import { SupportSettings } from "../components/SupportSettings";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  // jsdom omits CSS.escape, which React Aria uses when opening a real popover.
  CSS: {
    escape: (value: string) =>
      Array.from(value, (character) => `\\${character.codePointAt(0)?.toString(16)} `).join(""),
  },
});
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

async function mount(
  enabled = false,
  savedBudget?: typeof budget,
  workingLocale = "en",
  standalone = false
) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const setWorkingLocale = jest.fn();
  const saveSettings = jest.fn(async (input: unknown) => {
    const parsed = supportSaveSettingsSchema.parse(input);
    return {
      ...parsed,
      version: parsed.expectedVersion + 1,
      locales: workingLocale === "en" ? ["en"] : ["en", workingLocale],
      workingLocale: "en",
    };
  });
  const refreshSettings = jest.fn(async () => ({
    version: 5,
    locales: ["en"],
    nativeLocales: ["en"],
    fallbackLocale: "en",
    workingLocale: "en",
    translation: { enabled: false },
    ai: { enabled: false },
    inactivityDays: 20,
    csatEnabled: false,
    calendar,
    replyExpectation: "A newer saved promise",
    aiHandoffMessages: {},
  }));
  const SettingsView = standalone ? SupportCalendarSettings : SupportSettings;
  const render = async (version: number, currentWorkingLocale = workingLocale) =>
    act(async () => {
      root.render(
        <SettingsView
          state={fromPartial({
            settings: {
              version,
              locales: workingLocale === "en" ? ["en"] : ["en", workingLocale],
              nativeLocales: ["en"],
              fallbackLocale: "en",
              workingLocale: currentWorkingLocale,
              translation: { enabled, budget: savedBudget },
              ai: { enabled, budget: savedBudget },
              inactivityDays: 12,
              csatEnabled: false,
              calendar,
              replyExpectation: "We reply within one working day.",
              aiHandoffMessages: {},
            },
            saveSettings,
            setWorkingLocale,
            refreshSettings,
          })}
        />
      );
    });
  await render(0);
  const input = (name: string) => {
    const element = host.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!element) throw new Error(`Missing ${name}`);
    return element;
  };
  return {
    get form() {
      const form = host.querySelector("form");
      if (!form) throw new Error("Settings form missing");
      return form;
    },
    host,
    input,
    saveSettings,
    setWorkingLocale,
    pauseNextSave() {
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const normalSave = saveSettings.getMockImplementation();
      if (!normalSave) throw new Error("Save implementation missing");
      saveSettings.mockImplementationOnce(async (input) => {
        await pending;
        return normalSave(input);
      });
      return release;
    },
    refreshSettings,
    refresh: render,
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
      inactivityDays: 12,
      replyExpectation: "We reply within one working day.",
    });
  } finally {
    await view.dispose();
  }
});

it("saves a separate AI handoff message for every app locale, including regional locales", async () => {
  const view = await mount(false, undefined, "en-GB");
  try {
    const message = (locale: string) => {
      const field = view.host.querySelector<HTMLTextAreaElement>(
        `textarea[name="aiHandoffMessages.${locale}"]`
      );
      if (!field) throw new Error(`Missing handoff message for ${locale}`);
      return field;
    };
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(message("en"), "I cannot help. A person will contact you.");
      setter?.call(
        message("en-GB"),
        "I cannot answer. Our team will be in touch.\nPlease wait here."
      );
      message("en-GB").dispatchEvent(new Event("input", { bubbles: true }));
      view.form.requestSubmit();
    });
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({
      aiHandoffMessages: {
        en: "I cannot help. A person will contact you.",
        "en-GB": "I cannot answer. Our team will be in touch.\nPlease wait here.",
      },
    });
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      aiHandoffMessages: {
        "en-GB": "I cannot answer. Our team will be in touch.\nPlease wait here.",
      },
    });
  } finally {
    await view.dispose();
  }
});

it("keeps edited handoff locales while loading another admin's untouched locales after conflict", async () => {
  const view = await mount(false, undefined, "en-GB");
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    const refreshed = await view.refreshSettings();
    view.refreshSettings.mockResolvedValue({
      ...refreshed,
      locales: ["en", "en-GB"],
      aiHandoffMessages: {
        en: "Another admin's English message",
        "en-GB": "Another British message",
      },
    });
    const field = view.host.querySelector<HTMLTextAreaElement>(
      'textarea[name="aiHandoffMessages.en-GB"]'
    );
    if (!field) throw new Error("Missing regional message");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
        field,
        "My British message"
      );
      field.dispatchEvent(new Event("input", { bubbles: true }));
      view.form.requestSubmit();
    });
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    expect(view.host.textContent).toContain("Another admin's English message");
    await act(async () => press(view.host, "support.settings.keepEdits"));
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      aiHandoffMessages: { en: "Another admin's English message", "en-GB": "My British message" },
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
    for (const [key, value] of Object.entries(budget)) {
      const input = view.input(`ai.${key}`);
      await act(async () => {
        setInput(input, String(value));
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

it("keeps one settings section after saving successive revisions", async () => {
  const view = await mount(true, budget);
  try {
    for (let version = 1; version <= 3; version++) {
      await act(async () => view.form.requestSubmit());
      expect(view.saveSettings).toHaveBeenCalledTimes(version);
      expect(view.saveSettings.mock.calls[version - 1][0]).toMatchObject({
        expectedVersion: version - 1,
        ai: { enabled: true, budget },
        calendar,
      });
      await view.refresh(version);
      expect(view.host.querySelectorAll('input[name="ai.enabled"]')).toHaveLength(1);
      expect(view.host.querySelectorAll('input[name="nativeLocales"]')).toHaveLength(1);
      expect(view.host.querySelectorAll('input[name="calendarEnabled"]')).toHaveLength(1);
      expect(view.host.querySelectorAll("form")).toHaveLength(3);
    }
  } finally {
    await view.dispose();
  }
});

it("retains an unsaved general draft after a calendar save and revision refresh", async () => {
  const view = await mount();
  try {
    const input = view.input("replyExpectation");
    setInput(input, "My unsaved reply promise");
    await act(async () => input.dispatchEvent(new Event("input", { bubbles: true })));
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    await view.refresh(1);
    expect(view.input("replyExpectation").value).toBe("My unsaved reply promise");
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({
      replyExpectation: "We reply within one working day.",
    });
  } finally {
    await view.dispose();
  }
});

it("uses the accepted calendar revision while retaining an unsaved calendar draft", async () => {
  const view = await mount();
  try {
    const calendarForm = view.host.querySelectorAll("form")[2];
    const zone = calendarForm.querySelector<HTMLInputElement>('input[name="timeZone"]');
    if (!zone) throw new Error("Missing time zone");
    await act(async () => {
      setInput(zone, "UTC");
      zone.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    await view.refresh(1);
    expect(calendarForm.querySelector<HTMLInputElement>('input[name="timeZone"]')?.value).toBe(
      "UTC"
    );
    await act(async () => calendarForm.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 1,
      calendar: { timeZone: "UTC" },
    });
  } finally {
    await view.dispose();
  }
});

it("retains entered values after a failed save and allows a retry", async () => {
  const view = await mount();
  try {
    view.saveSettings.mockRejectedValueOnce(new Error("Unavailable"));
    await act(async () => {
      const input = view.input("replyExpectation");
      setInput(input, "Keep me");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe("Unavailable");
    expect(view.input("replyExpectation").value).toBe("Keep me");
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 0,
      replyExpectation: "Keep me",
    });
  } finally {
    await view.dispose();
  }
});

it("retains drafts on conflict and requires explicit refresh and reconciliation before retry", async () => {
  const view = await mount();
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Changed elsewhere"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    expect(view.host.textContent).toContain("support.settings.loadCurrent");
    expect(view.host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
      true
    );
  } finally {
    await view.dispose();
  }
});

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error("Input value setter missing");
  setter.call(input, value);
}

function press(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!button) throw new Error(`Missing ${label}`);
  button.click();
}

it("loads current settings then explicitly keeps edits before saving the refreshed revision", async () => {
  const view = await mount();
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => {
      setInput(view.input("replyExpectation"), "My draft");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    expect(view.host.textContent).toContain("A newer saved promise");
    expect(view.input("replyExpectation").value).toBe("My draft");
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(view.input("inactivityDays").value).toBe("20");
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      replyExpectation: "My draft",
      inactivityDays: 20,
    });
  } finally {
    await view.dispose();
  }
});

it("retains drafts through a failed refresh then lets the admin discard them explicitly", async () => {
  const view = await mount();
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => {
      const field = view.input("replyExpectation");
      setInput(field, "Unsaved promise");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    view.refreshSettings.mockRejectedValueOnce(new Error("Cannot refresh"));
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe("Cannot refresh");
    expect(view.input("replyExpectation").value).toBe("Unsaved promise");
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.discardEdits"));
    expect(view.input("replyExpectation").value).toBe("A newer saved promise");
    expect(view.host.querySelectorAll('input[name="ai.enabled"]')).toHaveLength(1);
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      replyExpectation: "A newer saved promise",
      inactivityDays: 20,
    });
  } finally {
    await view.dispose();
  }
});

it("blocks duplicate and other-section saves while a save is pending", async () => {
  const view = await mount();
  try {
    const release = view.pauseNextSave();
    const saves = ["replyExpectation", "timeZone"].map((field) => {
      const submit = view.input(field).form?.querySelector('button[type="submit"]');
      if (!submit) throw new Error(`Save button missing for ${field}`);
      return submit;
    });
    await act(async () => view.form.requestSubmit());
    await act(async () => {
      view.form.requestSubmit();
      view.host.querySelectorAll("form")[2].requestSubmit();
    });
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    for (const submit of saves) {
      expect(submit.isConnected).toBe(true);
      expect(submit.getAttribute("aria-disabled")).toBe("true");
    }
    await act(async () => release());
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({ expectedVersion: 1 });
  } finally {
    await view.dispose();
  }
});

it("preserves another admin's general settings when retrying calendar and rejects a later conflict", async () => {
  const view = await mount();
  try {
    const conflict = Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } });
    view.saveSettings.mockRejectedValueOnce(conflict);
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    view.saveSettings.mockRejectedValueOnce(conflict);
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      inactivityDays: 20,
      replyExpectation: "A newer saved promise",
    });
    expect(view.host.textContent).toContain("support.settings.loadCurrent");
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    expect(view.saveSettings).toHaveBeenCalledTimes(2);
  } finally {
    await view.dispose();
  }
});

it("keeps the admin working language separate from the fallback locale after saves", async () => {
  const view = await mount(false, undefined, "pl");
  try {
    const selectedLocale = () =>
      view.host.querySelector<HTMLSelectElement>('select[name="locale"]')?.value;
    expect(selectedLocale()).toBe("pl");
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[0][0]).toMatchObject({ fallbackLocale: "en" });
    await view.refresh(1);
    expect(selectedLocale()).toBe("pl");
  } finally {
    await view.dispose();
  }
});

it.each(["general-first", "calendar-first"])(
  "rebases untouched calendar fields and clean general fields (%s)",
  async (order) => {
    const view = await mount();
    try {
      const latest = await view.refreshSettings();
      view.refreshSettings.mockResolvedValue({
        ...latest,
        calendar: { ...calendar, holidays: ["2026-12-31"] },
      });
      await act(async () => {
        setInput(view.input("replyExpectation"), "My draft");
        view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
        setInput(view.input("timeZone"), "UTC");
        view.input("timeZone").dispatchEvent(new Event("input", { bubbles: true }));
      });
      view.saveSettings.mockRejectedValueOnce(
        Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
      );
      await act(async () => view.form.requestSubmit());
      await act(async () => press(view.host, "support.settings.loadCurrent"));
      await act(async () => press(view.host, "support.settings.keepEdits"));
      expect(view.input("inactivityDays").value).toBe("20");
      expect(view.input("timeZone").value).toBe("UTC");
      expect(view.host.querySelector<HTMLTextAreaElement>('textarea[name="holidays"]')?.value).toBe(
        "2026-12-31"
      );
      const saveGeneral = () => view.form.requestSubmit();
      const saveCalendar = () => view.host.querySelectorAll("form")[2].requestSubmit();
      await act(async () => (order === "general-first" ? saveGeneral() : saveCalendar()));
      await act(async () => (order === "general-first" ? saveCalendar() : saveGeneral()));
      expect(view.saveSettings.mock.calls[2][0]).toMatchObject({
        expectedVersion: 6,
        inactivityDays: 20,
        replyExpectation: "My draft",
        calendar: { timeZone: "UTC", holidays: ["2026-12-31"] },
      });
    } finally {
      await view.dispose();
    }
  }
);

it("updates a clean calendar after reconciling a general draft", async () => {
  const view = await mount();
  try {
    const latest = await view.refreshSettings();
    view.refreshSettings.mockResolvedValue({
      ...latest,
      calendar: { ...calendar, timeZone: "UTC" },
    });
    await act(async () => {
      setInput(view.input("replyExpectation"), "My draft");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
    });
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(view.input("timeZone").value).toBe("UTC");
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      replyExpectation: "A newer saved promise",
      calendar: { timeZone: "UTC" },
    });
  } finally {
    await view.dispose();
  }
});

it("lets standalone SupportCalendarSettings recover from a conflict", async () => {
  const view = await mount(false, undefined, "en", true);
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => {
      setInput(view.input("timeZone"), "UTC");
      view.input("timeZone").dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe("Stale");
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(view.input("timeZone").value).toBe("UTC");
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      inactivityDays: 20,
      calendar: { timeZone: "UTC" },
    });
  } finally {
    await view.dispose();
  }
});

it("retains an edit made during a pending save through another section's later conflict", async () => {
  const view = await mount();
  try {
    const release = view.pauseNextSave();
    await act(async () => {
      setInput(view.input("replyExpectation"), "Submitted promise");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => view.form.requestSubmit());
    await act(async () => {
      setInput(view.input("replyExpectation"), "Still unsaved promise");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => release());
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.host.querySelectorAll("form")[2].requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(view.input("replyExpectation").value).toBe("Still unsaved promise");
    expect(view.input("inactivityDays").value).toBe("20");
  } finally {
    await view.dispose();
  }
});

it("freezes native drafts during review so stale input cannot replace rebased fields", async () => {
  const view = await mount();
  try {
    const latest = await view.refreshSettings();
    view.refreshSettings.mockResolvedValue({
      ...latest,
      calendar: { ...calendar, holidays: ["2026-12-31"] },
    });
    await act(async () => {
      setInput(view.input("replyExpectation"), "Before review");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
      setInput(view.input("timeZone"), "UTC");
      view.input("timeZone").dispatchEvent(new Event("input", { bubbles: true }));
    });
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    expect(view.input("replyExpectation").closest("fieldset")?.disabled).toBe(true);
    expect(view.input("timeZone").closest("fieldset")?.disabled).toBe(true);
    // Programmatic events can bypass native disabled controls; the hook must also reject them.
    await act(async () => {
      setInput(view.input("replyExpectation"), "During review");
      view.input("replyExpectation").dispatchEvent(new Event("input", { bubbles: true }));
      setInput(view.input("timeZone"), "America/New_York");
      view.input("timeZone").dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(view.input("replyExpectation").value).toBe("Before review");
    expect(view.input("inactivityDays").value).toBe("20");
    expect(view.input("timeZone").value).toBe("UTC");
    expect(view.host.querySelector<HTMLTextAreaElement>('textarea[name="holidays"]')?.value).toBe(
      "2026-12-31"
    );
  } finally {
    await view.dispose();
  }
});

it("pins the reviewed revision when a newer background snapshot arrives before keep", async () => {
  const view = await mount();
  try {
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await view.refresh(6);
    await act(async () => press(view.host, "support.settings.keepEdits"));
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Changed again"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({
      expectedVersion: 5,
      inactivityDays: 20,
    });
    expect(view.host.textContent).toContain("support.settings.loadCurrent");
  } finally {
    await view.dispose();
  }
});

it("retains a weekday selected through the visible dropdown across reconciliation", async () => {
  const view = await mount();
  try {
    const trigger = view.host.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
    if (!trigger) throw new Error("Weekday dropdown missing");
    await act(async () => trigger.click());
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
      item.textContent?.includes("support.day.2")
    );
    if (!option) throw new Error("Tuesday option missing");
    await act(async () => option.click());
    expect(new FormData(view.host.querySelectorAll("form")[2]).get("day.0")).toBe("2");
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    expect(new FormData(view.host.querySelectorAll("form")[2]).get("day.0")).toBe("2");
  } finally {
    await view.dispose();
  }
});

it("updates the personal working locale while keeping the reviewed configuration revision pinned", async () => {
  const view = await mount(false, undefined, "pl");
  try {
    const latest = await view.refreshSettings();
    view.refreshSettings.mockResolvedValue({
      ...latest,
      locales: ["en", "pl"],
      workingLocale: "pl",
    });
    view.saveSettings.mockRejectedValueOnce(
      Object.assign(new Error("Stale"), { data: { code: "CONFLICT" } })
    );
    await act(async () => view.form.requestSubmit());
    await act(async () => press(view.host, "support.settings.loadCurrent"));
    await act(async () => press(view.host, "support.settings.keepEdits"));
    const preference = () => view.host.querySelector<HTMLSelectElement>('select[name="locale"]');
    expect(preference()?.value).toBe("pl");
    await view.refresh(6, "en");
    const locale = preference();
    if (!locale?.form) throw new Error("Working locale form missing");
    expect(locale.value).toBe("en");
    await act(async () => locale.form?.requestSubmit());
    expect(view.setWorkingLocale).toHaveBeenCalledWith({ locale: "en" });
    expect(view.saveSettings).toHaveBeenCalledTimes(1);
    await act(async () => view.form.requestSubmit());
    expect(view.saveSettings.mock.calls[1][0]).toMatchObject({ expectedVersion: 5 });
  } finally {
    await view.dispose();
  }
});
