import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { paths } from "../../config.js";

import {
  type IInfosimplesProvider,
  type InfosimplesQueryResult,
  responseSchema,
} from "./definition.js";
import { isEmptyAnswer } from "../../steps/normalize.js";

// Code outside the Infosimples range: the key was never queried, so there is nothing to replay.
export const NOT_REPLAYED_CODE = -2;

const readSaved = async (dir: string, accessKey: string) => {
  try {
    return responseSchema.parse(
      JSON.parse(await readFile(join(dir, `${accessKey}.json`), "utf8")),
    );
  } catch {
    return null;
  }
};

// Answers with a response saved by an earlier paid query (<dir>/<key>.json). Never calls the network.
export class InfosimplesReplayProvider implements IInfosimplesProvider {
  private saveDir;

  private readDirs;

  constructor({ saveDir = paths.raw, readDirs = [paths.raw] } = {}) {
    this.saveDir = saveDir;
    this.readDirs = readDirs;
  }

  async query(
    _service: string,
    _paramName: string,
    accessKey: string,
  ): Promise<InfosimplesQueryResult> {
    for (const dir of this.readDirs) {
      const saved = await readSaved(dir, accessKey);

      // A saved empty 200 is kept for the record, but a retry must query SEFAZ again.
      if (saved && !isEmptyAnswer(saved))
        return { response: saved, attempts: 0 };
    }

    return {
      response: {
        code: NOT_REPLAYED_CODE,
        code_message: "no saved response for this key",
      },
      attempts: 0,
    };
  }

  // Only billed answers are saved: an unbilled one (603, 609...) must be queried again later.
  async save(accessKey: string, response: unknown) {
    await mkdir(this.saveDir, { recursive: true });

    await writeFile(
      join(this.saveDir, `${accessKey}.json`),
      JSON.stringify(response, null, 1),
    );
  }
}
