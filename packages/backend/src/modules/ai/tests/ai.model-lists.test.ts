import { defaultTaskModels, resolveTaskModels } from "../ai.models";

describe("reviewed AI model lists", () => {
  it("uses prompt overrides before app defaults and retains declared order", () => {
    const defaults = { chat: ["app/primary", "app/fallback"] };
    expect(resolveTaskModels({ task: "chat" }, defaults)).toEqual(["app/primary", "app/fallback"]);
    expect(resolveTaskModels({ task: "chat", models: ["prompt/custom"] }, defaults)).toEqual([
      "prompt/custom",
    ]);
    expect(resolveTaskModels({ task: "research" }, defaults)).toEqual(defaultTaskModels.research);
  });
});
