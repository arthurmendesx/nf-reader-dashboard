import sharp, { type Sharp } from "sharp";
import { readBarcodes } from "zxing-wasm/reader";

import { parseAccessKey } from "./validateKey.js";

export type QrReading = { accessKey: string | null; method: string | null };

type RawImage = { data: Uint8ClampedArray; width: number; height: number };

const toRaw = async (image: Sharp): Promise<RawImage> => {
  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  };
};

const decode = async (raw: RawImage) => {
  const symbols = await readBarcodes(
    { ...raw, colorSpace: "srgb" } as unknown as ImageData,
    {
      formats: ["QRCode"],
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      maxNumberOfSymbols: 4,
    },
  );

  for (const symbol of symbols) {
    const accessKey = parseAccessKey(symbol.text);

    if (accessKey) return accessKey;
  }

  return null;
};

// [name, x, y, width, height] as fractions of the image
const CROPS: [string, number, number, number, number][] = [
  ["bottom", 0, 0.5, 1, 0.5],
  ["top", 0, 0, 1, 0.5],
  ["left", 0, 0, 0.6, 1],
  ["right", 0.4, 0, 0.6, 1],
  ["third1", 0, 0, 1, 0.4],
  ["third2", 0, 0.3, 1, 0.4],
  ["third3", 0, 0.6, 1, 0.4],
  ["top-left", 0, 0, 0.6, 0.6],
  ["top-right", 0.4, 0, 0.6, 0.6],
  ["bottom-left", 0, 0.4, 0.6, 0.6],
  ["bottom-right", 0.4, 0.4, 0.6, 0.6],
];

// Whole image first (original, grayscale, scales, contrast, binarized), then zoomed crops.
export async function* variants(
  jpeg: Buffer,
): AsyncGenerator<[string, RawImage]> {
  const base = sharp(jpeg);
  const { width = 0, height = 0 } = await base.metadata();

  yield ["original", await toRaw(base.clone())];
  yield ["grayscale", await toRaw(base.clone().grayscale())];

  for (const scale of [0.5, 1.5]) {
    yield [
      `scale${scale}`,
      await toRaw(
        base
          .clone()
          .grayscale()
          .resize(Math.round(width * scale), Math.round(height * scale)),
      ),
    ];
  }

  yield ["normalized", await toRaw(base.clone().grayscale().normalise())];

  for (const scale of [1, 2]) {
    const scaled = () =>
      base
        .clone()
        .grayscale()
        .resize(Math.round(width * scale), Math.round(height * scale));

    yield [
      `contrast-x${scale}`,
      await toRaw(scaled().normalise().linear(1.6, -60)),
    ];

    yield [
      `binary-x${scale}`,
      await toRaw(scaled().normalise().threshold(128)),
    ];

    yield [
      `sharp-binary-x${scale}`,
      await toRaw(scaled().sharpen().normalise().threshold(110)),
    ];
  }

  for (const [name, x, y, cropWidth, cropHeight] of CROPS) {
    const left = Math.round(x * width);
    const top = Math.round(y * height);

    const box = {
      left,
      top,
      width: Math.min(Math.round(cropWidth * width), width - left),
      height: Math.min(Math.round(cropHeight * height), height - top),
    };

    for (const scale of [1, 2, 3]) {
      yield [
        `crop-${name}-x${scale}`,
        await toRaw(
          base
            .clone()
            .extract(box)
            .grayscale()
            .resize(box.width * scale, box.height * scale),
        ),
      ];
    }
  }
}

export const readQr = async (jpeg: Buffer): Promise<QrReading> => {
  for await (const [method, raw] of variants(jpeg)) {
    try {
      const accessKey = await decode(raw);

      if (accessKey) return { accessKey, method };
    } catch {
      // invalid variant (crop outside the image etc.): try the next one
    }
  }

  return { accessKey: null, method: null };
};
