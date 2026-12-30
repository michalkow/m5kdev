import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { generateText } from "ai";
import { registerTestTracerProvider, shutdownTestTracerProvider } from "../../../test/stubs/otel";
import { annotateSpanWithError } from "../../../utils/errors";
import { withSpan } from "../../../utils/telemetry";
import { ManagedModels } from "../ai.runtime";
import { StrictOutputError } from "../ai.structured";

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
    await expect(
      runtime.operation({ kind: "platform" }, "generateObject", async () => {
        throw new StrictOutputError([]);
      })
    ).rejects.toThrow();
    const spans = exporter.getFinishedSpans();
    expect(
      spans.find((span) => span.name === "ai.generateObject")?.attributes["ai.failure.kind"]
    ).toBe("strict_validation");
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

it("retains a truncated stream's finish reason and failure signal", async () => {
  const exporter = new InMemorySpanExporter();
  const provider = registerTestTracerProvider(exporter);
  try {
    const parts = [
      {
        id: "g",
        model: "model",
        choices: [{ index: 0, delta: { content: "started" }, finish_reason: null }],
      },
      { id: "g", model: "model", choices: [{ index: 0, delta: {}, finish_reason: "length" }] },
    ];
    const runtime = new ManagedModels(
      createOpenRouter({
        apiKey: "fake",
        fetch: async () =>
          new Response(
            parts.map((part) => `data: ${JSON.stringify(part)}\n\n`).join("") + "data: [DONE]\n\n",
            { headers: { "content-type": "text/event-stream" } }
          ),
      }),
      { async start() {}, async finish() {} }
    );
    await expect(
      runtime.operation({ kind: "platform" }, "agentStream", async () => {
        const result = await runtime
          .language({ task: "chat", models: ["model"] })
          .doStream({ prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }] });
        const reader = result.stream.getReader();
        while (!(await reader.read()).done) {}
      })
    ).rejects.toThrow();
    expect(
      exporter.getFinishedSpans().find((s) => s.name === "ai.attempt")?.attributes
    ).toMatchObject({ "ai.finish_reason": "length", "ai.failure.kind": "output_truncated" });
  } finally {
    await shutdownTestTracerProvider(provider, exporter);
  }
});
