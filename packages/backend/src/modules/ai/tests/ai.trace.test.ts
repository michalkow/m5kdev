import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { generateText } from "ai";
import { registerTestTracerProvider, shutdownTestTracerProvider } from "../../../test/stubs/otel";
import { annotateSpanWithError } from "../../../utils/errors";
import { withSpan } from "../../../utils/telemetry";
import { ManagedModels } from "../ai.runtime";

it("connects paid attempts to a metadata-only stage and omits output and exceptions", async () => {
  const exporter = new InMemorySpanExporter();
  const provider = registerTestTracerProvider(exporter);
  try {
    const runtime = new ManagedModels(
      createOpenRouter({
        apiKey: "fake",
        fetch: async () =>
          Response.json({
            model: "actual",
            choices: [
              { message: { role: "assistant", content: "private answer" }, finish_reason: "stop" },
            ],
          }),
      }),
      { async start() {}, async finish() {} }
    );
    const options = { name: "stage", captureContent: false };
    await withSpan(options, () =>
      runtime.operation({ kind: "platform" }, "generateText", () =>
        generateText({
          model: runtime.language({ task: "research", models: ["planned"] }),
          prompt: "private input",
        })
      )
    );
    await expect(
      withSpan(options, (span) => {
        annotateSpanWithError(span, Error("private message"));
        throw Error("private failure");
      })
    ).rejects.toThrow("private failure");
    const spans = exporter.getFinishedSpans();
    expect(JSON.stringify(spans.map((s) => [s.attributes, s.status, s.events]))).not.toContain(
      "private"
    );
    const attempt = spans.find((s) => s.name === "ai.attempt");
    const operation = spans.find((s) => s.name === "ai.generateText");
    expect(attempt?.attributes).toMatchObject({
      "ai.request.model": "planned",
      "ai.response.model": "actual",
      "ai.finish_reason": "stop",
    });
    expect(attempt?.parentSpanContext?.spanId).toBe(operation?.spanContext().spanId);
    expect(operation?.parentSpanContext?.spanId).toBe(
      spans.find((s) => s.name === "stage")?.spanContext().spanId
    );
    expect(spans.at(-1)?.status.code).toBe(SpanStatusCode.ERROR);
  } finally {
    await shutdownTestTracerProvider(provider, exporter);
  }
});
