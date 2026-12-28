export async function issueBeforeCutover<T>(issue: () => Promise<T>): Promise<T> {
  jest.useFakeTimers({
    now: Date.now() - 10000,
    doNotFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "setImmediate",
      "clearImmediate",
      "nextTick",
      "queueMicrotask",
      "performance",
      "hrtime",
    ],
  });
  try {
    return await issue();
  } finally {
    jest.useRealTimers();
  }
}
