import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import {
  detectResources,
  envDetector,
  processDetector,
  type Resource,
  resourceFromAttributes,
} from "@opentelemetry/resources";
import { BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { ConsoleSpanExporter } from "@opentelemetry/sdk-trace-base";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { applyTrpcAttributesOnHttpSpan } from "../utils/telemetry";

export interface TelemetryInitOptions {
  serviceName: string;
  /** Deployment environment (`APP_ENV`); console span export only when `local` or unset. */
  env?: string;
}

let sdk: NodeSDK | undefined;

function resolveTraceExporter(env: string | undefined) {
  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    return new OTLPTraceExporter();
  }

  if (!env || env === "local") {
    return new ConsoleSpanExporter();
  }

  return undefined;
}

function createResource(serviceName: string): Resource {
  const detected = detectResources({
    detectors: [envDetector, processDetector],
  });

  return detected.merge(
    resourceFromAttributes({
      [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME ?? serviceName,
    })
  );
}

export function initTelemetry({
  serviceName,
  env = process.env.APP_ENV,
}: TelemetryInitOptions): void {
  if (sdk || process.env.OTEL_SDK_DISABLED === "true") return;

  // NodeSDK selects the exporter from the trace-specific endpoint and protocol.
  const hasTraceEndpoint = Boolean(process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT);
  const traceExporter = hasTraceEndpoint ? undefined : resolveTraceExporter(env);
  const hasOtlp = Boolean(process.env.OTEL_EXPORTER_OTLP_ENDPOINT);
  // Metrics-specific endpoint takes precedence over the shared OTLP base URL.
  const metricsEndpoint =
    process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT ||
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
    undefined;
  const hasMetrics = Boolean(metricsEndpoint);

  // Metrics-only OTLP (no traces) must still start the SDK.
  if (!traceExporter && !hasTraceEndpoint && !hasMetrics) return;

  const otlpEndpoint =
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ??
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ??
    "default";

  sdk = new NodeSDK({
    resource: createResource(serviceName),
    ...(traceExporter ? { traceExporter } : {}),
    ...(hasOtlp
      ? { logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })] }
      : { logRecordProcessors: [] }),
    ...(hasMetrics
      ? {
          metricReader: new PeriodicExportingMetricReader({
            // Prefer an explicit metrics URL; otherwise the exporter falls back to
            // OTEL_EXPORTER_OTLP_ENDPOINT (+ /v1/metrics) via its own env handling.
            exporter: new OTLPMetricExporter(
              process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
                ? { url: process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT }
                : undefined
            ),
          }),
        }
      : {}),
    instrumentations: [
      new HttpInstrumentation({
        // Runs after HTTP instrumentation renames from http.route; restore a
        // procedure-aware label for tRPC so traces browse as trpc.router.procedure.
        applyCustomAttributesOnSpan: (span, request) => {
          applyTrpcAttributesOnHttpSpan(span, request);
        },
      }),
      new ExpressInstrumentation(),
      new PinoInstrumentation({
        // Correlation and OTLP export are handled in utils/logger.ts so they work
        // under ESM/tsx; instrumentation-pino only patches CJS require() loads.
        disableLogCorrelation: true,
        disableLogSending: true,
      }),
    ],
  });

  sdk.start();
  const traceExporterKind =
    !traceExporter && !hasTraceEndpoint
      ? "off"
      : traceExporter instanceof ConsoleSpanExporter
        ? "console"
        : `otlp (${otlpEndpoint})`;
  const logsExporterKind = hasOtlp ? `otlp (${otlpEndpoint})` : "correlation-only";
  const metricsExporterKind = hasMetrics ? `otlp (${metricsEndpoint})` : "off";
  console.info(
    `[otel] tracing enabled: ${traceExporterKind}; logs: ${logsExporterKind}; metrics: ${metricsExporterKind}`
  );
}

export async function shutdownTelemetry(): Promise<void> {
  if (!sdk) return;
  await sdk.shutdown();
  sdk = undefined;
}
