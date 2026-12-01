import { experienceBootstrapSchema } from "@m5kdev/commons/modules/app/experience.bootstrap";
import { EXPERIENCE_BOOTSTRAP_ELEMENT } from "@m5kdev/commons/modules/app/experience.constants";
import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import { publicExperienceSchema } from "@m5kdev/commons/modules/app/experience.schema";

/** Bootstrap runs before auth/query providers; it exposes presentation only. */
export async function loadExperience(options: { url?: string; signal?: AbortSignal } = {}) {
  const response = await fetch(options.url ?? "/app/experience", {
    signal: options.signal,
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Experience bootstrap failed (${response.status})`);
  return publicExperienceSchema.parse(await response.json());
}

/** Load public configuration before composing auth/query providers. App parsing stays app-owned. */
export async function loadExperienceBootstrap<Application>(options: {
  parseApplication: (value: unknown) => Application;
  serialized?: string | null;
  url?: string;
  signal?: AbortSignal;
  expectedExperienceId?: string;
}): Promise<{ experience: PublicExperience; application: Application }> {
  const serialized =
    options.serialized === undefined
      ? typeof document === "undefined"
        ? null
        : (document.getElementById(EXPERIENCE_BOOTSTRAP_ELEMENT)?.textContent ?? null)
      : options.serialized;
  const raw: unknown =
    serialized === null
      ? await fetch(options.url ?? "/app/bootstrap", {
          signal: options.signal,
          credentials: "include",
          cache: "no-store",
        }).then(async (response) => {
          if (!response.ok) throw new Error(`Experience bootstrap failed (${response.status})`);
          return response.json();
        })
      : JSON.parse(serialized);
  const bootstrap = experienceBootstrapSchema.parse(raw);
  if (
    options.expectedExperienceId !== undefined &&
    bootstrap.experience.id !== options.expectedExperienceId
  )
    throw new Error("Experience bootstrap does not match the expected identity");
  return {
    experience: bootstrap.experience,
    application: options.parseApplication(bootstrap.application),
  };
}
