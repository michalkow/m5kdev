import { loadExperienceBootstrap } from "@m5kdev/frontend/modules/app/experience";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { z } from "zod";
import { initializeI18n } from "./i18n";
import { Providers } from "./Providers";
import { Router } from "./Router";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
void Promise.all([
  initializeI18n(),
  loadExperienceBootstrap({
    parseApplication: (value) => z.object({ home: z.literal("/") }).parse(value),
  }),
]).then(([, { experience }]) =>
  createRoot(root).render(
    <NuqsAdapter>
      <BrowserRouter>
        <Providers supplied={experience}>
          <Router />
        </Providers>
      </BrowserRouter>
    </NuqsAdapter>
  )
);
