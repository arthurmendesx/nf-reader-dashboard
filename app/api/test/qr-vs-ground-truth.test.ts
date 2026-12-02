import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { paths } from "../src/config.js";
import { imagePath, prepareImage } from "../src/steps/ingestion.js";
import { readQr } from "../src/steps/qr.js";

import { loadGroundTruth } from "./helpers.js";

const targets = Object.entries(loadGroundTruth()).filter(
  ([, reading]) => reading.qr_lido,
);

// Measures how many of the 112 ground truth QRs zxing-wasm reads. Reading fewer does not fail:
// the ground truth used zxing-cpp + OpenCV + WeChat. A key that is read must be the same one.
describe.skipIf(!existsSync(paths.images))("zxing-wasm x gabarito.json", () => {
  it("reads and compares", { timeout: 30 * 60_000 }, async () => {
    const readImages: string[] = [];
    const differentKeys: string[] = [];
    const missedImages: string[] = [];
    const countByMethodMap: Record<string, number> = {};

    for (const [image, reading] of targets) {
      const { accessKey, method } = await readQr(
        await prepareImage(imagePath(image)),
      );

      if (!accessKey) {
        missedImages.push(`${image} (ground truth: ${reading.metodo})`);

        continue;
      }

      readImages.push(image);

      countByMethodMap[method as string] =
        (countByMethodMap[method as string] ?? 0) + 1;

      if (accessKey !== reading.chave) differentKeys.push(image);
    }

    console.info(
      `zxing-wasm read ${readImages.length}/${targets.length} ground truth QRs; different key: ${differentKeys.length}; missed: ${missedImages.length}`,
    );

    console.info("winning methods:", JSON.stringify(countByMethodMap));
    expect(targets).toHaveLength(112);
    expect(differentKeys).toEqual([]);
  });
});
