const start = jest.fn();
const shutdown = jest.fn().mockResolvedValue(undefined);
const nodeSdk = jest.fn().mockImplementation(() => ({ start, shutdown }));

jest.mock("@opentelemetry/sdk-node", () => ({ NodeSDK: nodeSdk }));

describe("initTelemetry trace-only OTLP", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    nodeSdk.mockClear();
    start.mockClear();
    process.env = { ...originalEnv, APP_ENV: "development" };
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("OTEL_")) delete process.env[key];
    }
  });

  afterEach(async () => {
    await jest.requireActual<typeof import("./otel")>("./otel").shutdownTelemetry();
    process.env = originalEnv;
  });

  it("starts with only a trace endpoint and delegates protocol selection to NodeSDK", async () => {
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = "http://127.0.0.1:4318/i/v1/traces";
    process.env.OTEL_EXPORTER_OTLP_TRACES_PROTOCOL = "http/protobuf";
    const { initTelemetry } = jest.requireActual<typeof import("./otel")>("./otel");
    initTelemetry({ serviceName: "test" });
    expect(start).toHaveBeenCalledTimes(1);
    const options = nodeSdk.mock.calls[0][0];
    expect(options.traceExporter).toBeUndefined();
    expect(options.logRecordProcessors).toEqual([]);
    expect(options.metricReader).toBeUndefined();
  });

  it("does not start outside local without any endpoint", async () => {
    const { initTelemetry } = jest.requireActual<typeof import("./otel")>("./otel");
    initTelemetry({ serviceName: "test" });
    expect(nodeSdk).not.toHaveBeenCalled();
  });

  it("keeps local console export", async () => {
    const { initTelemetry } = jest.requireActual<typeof import("./otel")>("./otel");
    initTelemetry({ serviceName: "test", env: "local" });
    expect(nodeSdk.mock.calls[0][0].traceExporter.constructor.name).toBe("ConsoleSpanExporter");
  });

  it("keeps the shared endpoint's exporters", async () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:4318";
    const { initTelemetry } = jest.requireActual<typeof import("./otel")>("./otel");
    initTelemetry({ serviceName: "test" });
    const options = nodeSdk.mock.calls[0][0];
    expect(options.traceExporter).toBeDefined();
    expect(options.logRecordProcessors).toHaveLength(1);
    expect(options.metricReader).toBeDefined();
  });

  it("respects SDK disabling even with a trace endpoint", async () => {
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = "http://127.0.0.1:4318/i/v1/traces";
    process.env.OTEL_SDK_DISABLED = "true";
    const { initTelemetry } = jest.requireActual<typeof import("./otel")>("./otel");
    initTelemetry({ serviceName: "test" });
    expect(nodeSdk).not.toHaveBeenCalled();
  });
});
