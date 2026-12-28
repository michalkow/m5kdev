import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { ModuleExpressContext } from "../../../base/base.module";
import { withServer } from "../../../test/http";
import { WorkflowModule } from "../workflow.module";
import type { WorkflowService } from "../workflow.service";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: {
    serialize: (value: unknown) => value,
    deserialize: (value: unknown) => value,
  },
}));

jest.mock("better-auth/node", () => ({
  toNodeHandler: () => (): void => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

function mountWorkflowBoard(boardPath?: string | null): Express {
  const app = express();
  const workflow = new WorkflowModule({
    queues: { default: {} },
    defaultQueue: "default",
    boardPath,
  });

  workflow.express({
    infra: { express: app },
    services: {
      workflow: {
        getBullMqQueues: (): ReturnType<WorkflowService["getBullMqQueues"]> => [],
      },
    },
    roleAuthMiddleware: (role: string) => (req: Request, res: Response, next: NextFunction) => {
      if (req.get("x-test-role") === role) return next();
      res.sendStatus(403);
    },
  } as ModuleExpressContext<{ auth: never }, { workflow: WorkflowService }>);

  return app;
}

describe("WorkflowModule Bull Board", () => {
  it.each([
    { boardPath: undefined, path: "/admin/queues" },
    { boardPath: "/ops/queues", path: "/ops/queues" },
  ])("requires the admin role at $path", async ({ boardPath, path }) => {
    await withServer(mountWorkflowBoard(boardPath), async (baseUrl) => {
      const url = baseUrl + path;
      const denied = await fetch(url, { headers: { "x-test-role": "user" } });
      expect(denied.status).toBe(403);
      const admin = { headers: { "x-test-role": "admin" } };
      const response = await fetch(url, admin);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(await response.text()).toContain('id="__UI_CONFIG__"');
      if (boardPath) {
        expect((await fetch(`${baseUrl}/admin/queues`, admin)).status).toBe(404);
      }
    });
  });

  it("skips the board when boardPath is null", async () => {
    await withServer(mountWorkflowBoard(null), async (baseUrl) => {
      expect((await fetch(`${baseUrl}/admin/queues`)).status).toBe(404);
    });
  });
});
