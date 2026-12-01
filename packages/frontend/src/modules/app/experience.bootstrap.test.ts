import { loadExperienceBootstrap } from "./experience";

const envelope = {
  experience: {
    id: "one",
    product: "shared",
    brand: { name: "One" },
    webOrigin: "https://one.example",
    apiOrigin: "https://api.example",
  },
  application: { home: "/work" },
};
it("parses identical embedded and fetched public application data before rendering", async () => {
  const fetcher = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(envelope)));
  const parseApplication = (value: unknown): string => {
    if (!value || typeof value !== "object" || !("home" in value) || typeof value.home !== "string")
      throw new Error("Invalid app config");
    return value.home;
  };
  try {
    const embedded = await loadExperienceBootstrap({
      serialized: JSON.stringify(envelope),
      parseApplication,
      expectedExperienceId: "one",
    });
    expect(embedded.application).toBe("/work");
    expect(fetcher).not.toHaveBeenCalled();
    expect(await loadExperienceBootstrap({ serialized: null, parseApplication })).toEqual(embedded);
    expect(fetcher).toHaveBeenCalledWith(
      "/app/bootstrap",
      expect.objectContaining({ cache: "no-store", credentials: "include" })
    );
    await expect(
      loadExperienceBootstrap({
        serialized: JSON.stringify(envelope),
        parseApplication,
        expectedExperienceId: "two",
      })
    ).rejects.toThrow("does not match");
    await expect(
      loadExperienceBootstrap({
        serialized: JSON.stringify({ ...envelope, application: {} }),
        parseApplication,
      })
    ).rejects.toThrow("Invalid app config");
  } finally {
    fetcher.mockRestore();
  }
});
