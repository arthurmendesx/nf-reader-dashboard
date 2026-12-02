import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";

import convert from "heic-convert";
import sharp from "sharp";

import { paths } from "../config.js";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif"]);

export const listImages = async (dir = paths.images) =>
  (await readdir(dir))
    .filter((name) => IMAGE_EXTENSIONS.has(extname(name).toLowerCase()))
    .sort();

export const hashFile = async (path: string) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");

export const imagePath = (name: string) => join(paths.images, name);

// JPEG 90, longest side up to 2400 px, EXIF orientation applied.
export const prepareImage = async (path: string, maxSide = 2400) => {
  let buffer: Buffer = await readFile(path);

  if (/\.(heic|heif)$/i.test(path)) {
    buffer = Buffer.from(
      await convert({
        buffer: new Uint8Array(buffer),
        format: "JPEG",
        quality: 0.95,
      }),
    );
  }

  return sharp(buffer, { failOn: "none" })
    .rotate()
    .resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
};
