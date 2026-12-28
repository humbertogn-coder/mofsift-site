import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const docs = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string(),
    group: z.string(),
    maturity: z.enum(["Core", "Optional", "Experimental", "Not yet tested"]).optional(),
    order: z.number(),
    source: z.string(),
    onGithub: z.boolean(),
  }),
});

export const collections = { docs };
