import { loadExperienceBootstrap } from "@m5kdev/frontend/modules/app/experience";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { z } from "zod";
import { initializeI18n, referenceMessage } from "./i18n";
import { Providers } from "./Providers";
import { Router } from "./Router";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("Missing root");
const root = createRoot(container);
root.render(<p role="status">{referenceMessage("bootstrap")}</p>);
void Promise.all([
  Promise.resolve().then(() => initializeI18n()),
  loadExperienceBootstrap({
    parseApplication: (value) => z.object({ home: z.literal("/") }).parse(value),
  }),
])
  .then(([, { experience }]) =>
    root.render(
      <NuqsAdapter>
        <BrowserRouter>
          <Providers supplied={experience}>
            <Router />
          </Providers>
        </BrowserRouter>
      </NuqsAdapter>
    )
  )
  .catch(() => root.render(<p role="alert">{referenceMessage("bootstrapError")}</p>));
