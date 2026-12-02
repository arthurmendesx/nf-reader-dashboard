import { readFileSync } from "node:fs";

import { z } from "zod";

import { paths } from "../config.js";

const groundTruthSchema = z.array(
  z.object({
    accessKey: z.string(),
    code: z.string(),
    description: z.string(),

    brand: z.string().nullable(),
    category: z.string(),

    difficulty: z.enum(["clear", "abbreviated", "no_brand"]),
    note: z.string().nullable(),
  }),
);

export type GroundTruth = z.infer<typeof groundTruthSchema>;

export const loadGroundTruth = (file = paths.groundTruth): GroundTruth =>
  groundTruthSchema.parse(JSON.parse(readFileSync(file, "utf8")));

// The closed run uses the labelled categories, so the list exists once: in the file.
export const getGroundTruthCategories = (groundTruth: GroundTruth) =>
  [...new Set(groundTruth.map(({ category }) => category))].sort();
