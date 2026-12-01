import { z } from "zod";
import { publicExperienceSchema } from "./experience.schema";

export const experienceBootstrapSchema = z
  .object({
    experience: publicExperienceSchema,
    application: z.json().default(null),
  })
  .strict();
export type ExperienceBootstrap = z.infer<typeof experienceBootstrapSchema>;
export type PublicApplication = ExperienceBootstrap["application"];
