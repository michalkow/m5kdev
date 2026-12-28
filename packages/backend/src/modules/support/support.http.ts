import type { Response } from "express";
import { z } from "zod";
import type { ServerResult } from "../../base/base.dto";

export function invalidSupportRequest(res: Response, error: z.ZodError): void {
  res.status(400).json({
    code: "BAD_REQUEST",
    message: "Invalid support request",
    issues: error.issues,
  });
}

export function sendSupportResult<T>(res: Response, result: ServerResult<T>): void {
  if (result.isErr()) {
    res.status(result.error.getHTTPStatusCode()).json({
      code: result.error.code,
      message: result.error.is5xxError()
        ? "Support is temporarily unavailable"
        : result.error.message,
    });
  } else res.json(result.value);
}

const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, {
    unrepresentable: "any",
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema._zod.def.type === "date")
        Object.assign(jsonSchema, { type: "string", format: "date-time" });
    },
  });

export function registerSupportOperation({
  paths,
  method,
  path,
  operationId,
  inputSchema,
  outputSchema,
  access,
}: {
  paths: Record<string, Record<string, unknown>>;
  method: "get" | "post";
  path: string;
  operationId: string;
  inputSchema: z.ZodType;
  outputSchema: z.ZodType;
  access: "session" | "guest" | "public";
}): void {
  // Keep the session contract's parsed defaults and the guest contract's input defaults.
  const guest = access !== "session";
  const inputJson = guest
    ? z.toJSONSchema(inputSchema, { io: "input", unrepresentable: "any" })
    : jsonSchema(inputSchema);
  const properties = { ...inputJson.properties };
  const required = (inputJson.required ?? []).filter(
    (key) => !path.includes(":id") || key !== "id"
  );
  if (path.includes(":id")) delete properties.id;
  const parameters: Record<string, unknown>[] = path.includes(":id")
    ? [{ name: "id", in: "path", required: true, schema: { type: "string" } }]
    : [];
  if (method === "get")
    for (const [name, schema] of Object.entries(properties))
      parameters.push({ name, in: "query", required: required.includes(name), schema });
  const wirePath = path.replace(":id", "{id}");
  paths[wirePath] ??= {};
  paths[wirePath][method] = {
    operationId,
    parameters,
    ...(guest ? { security: access === "public" ? [] : [{ guestToken: [] }] } : {}),
    ...(method === "post"
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: { ...inputJson, properties, required } } },
          },
        }
      : {}),
    responses: {
      "200": {
        description: "Successful operation",
        content: { "application/json": { schema: jsonSchema(outputSchema) } },
      },
      "400": { description: guest ? "Invalid input" : "Invalid request or cursor" },
      "401": {
        description: guest
          ? "Missing, expired or invalid token"
          : "Session missing, expired or revoked",
      },
      "403": { description: "Operation forbidden" },
      ...(guest ? { "404": { description: "Content unavailable" } } : {}),
      "409": {
        description: guest
          ? "Idempotency or version conflict"
          : "Conflicting revision or idempotency key",
      },
      "429": { description: guest ? "Allowance reached" : "Rate limit exceeded" },
    },
  };
}
