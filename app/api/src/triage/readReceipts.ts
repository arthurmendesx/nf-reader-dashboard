import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { inject } from "../injectors/index.js";
import { RECEIPT_TYPES } from "../providers/aiReceiptReader/index.js";
import { prepareImage } from "../steps/ingestion.js";
import { scoreReceiptReading } from "../steps/receiptConfidence.js";
import { mapWithLimit } from "../util.js";

type ReadReceiptsParams = { dir: string; images: string[]; outDir: string };

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

// Photos without a readable QR: one AI call says what the document is and, for a receipt,
// transcribes it; the confidence comes from checks on the transcription. One JSON per image,
// so a rerun only pays for what is missing.
export const readReceipts = async ({
  dir,
  images,
  outDir,
}: ReadReceiptsParams) => {
  const { AIReceiptReaderProvider } = inject.provide("AIReceiptReaderProvider");

  await mkdir(outDir, { recursive: true });

  const results = await mapWithLimit(images, 3, async (image) => {
    const file = join(outDir, `${image}.json`);

    if (await exists(file)) return { image, skipped: true, costUsd: 0 };

    try {
      const reading = await AIReceiptReaderProvider.readReceipt(
        await prepareImage(join(dir, image)),
      );

      const confidence = RECEIPT_TYPES.includes(reading.document_type)
        ? scoreReceiptReading(reading)
        : null;

      await writeFile(
        file,
        JSON.stringify({ image, reading, confidence }, null, 1),
      );

      return { image, skipped: false, costUsd: reading.costUsd };
    } catch (error) {
      return {
        image,
        skipped: false,
        costUsd: 0,
        error: String(error).slice(0, 200),
      };
    }
  });

  return {
    read: results.filter(({ skipped, error }) => !skipped && !error).length,
    skipped: results.filter(({ skipped }) => skipped).length,
    errors: results.flatMap(({ image, error }) =>
      error ? [{ image, error }] : [],
    ),
    costUsd:
      Math.round(
        results.reduce((sum, { costUsd }) => sum + costUsd, 0) * 1000,
      ) / 1000,
  };
};
