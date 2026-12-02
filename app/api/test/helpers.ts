import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { paths } from "../src/config.js";

export const loadFixtureFile = (name: string) =>
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, "fixtures", name), "utf8"),
  ) as { data: Record<string, unknown>[] };

export const loadFixtureData = (name: string) => loadFixtureFile(name).data[0];

type GroundTruth = Record<
  string,
  { qr_lido: boolean; chave: string | null; metodo: string | null }
>;

export const loadGroundTruth = () =>
  JSON.parse(
    readFileSync(resolve(paths.legacy, "gabarito.json"), "utf8"),
  ) as GroundTruth;
