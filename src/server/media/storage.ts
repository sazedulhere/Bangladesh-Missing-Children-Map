import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getEnv } from "@/server/config/env";

const ALLOWED_SIGNATURES: Array<{ mime: string; check: (buf: Buffer) => boolean }> = [
  {
    mime: "image/jpeg",
    check: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mime: "image/png",
    check: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47,
  },
  {
    mime: "image/webp",
    check: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP",
  },
];

export interface ProcessedPhoto {
  storageKey: string;
  thumbKey: string;
  mimeType: "image/webp";
  width: number;
  height: number;
  sizeBytes: number;
}

export function detectImageSignature(buffer: Buffer): string | null {
  for (const sig of ALLOWED_SIGNATURES) {
    if (sig.check(buffer)) return sig.mime;
  }
  return null;
}

function resolveSafeLocalPath(key: string): string {
  const baseDir = path.resolve(process.cwd(), getEnv().LOCAL_STORAGE_DIR);
  const cleaned = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!/^[a-zA-Z0-9/_-]+\.webp$/.test(cleaned) || cleaned.includes("..")) {
    throw new Error("Invalid storage key.");
  }
  const fullPath = path.resolve(baseDir, cleaned);
  if (!fullPath.startsWith(baseDir)) {
    throw new Error("Path traversal detected.");
  }
  return fullPath;
}

/**
 * Validates raw file bytes, strips all EXIF/GPS metadata via Sharp re-encoding,
 * and saves display (max 1200px) and thumbnail (360px) WebP variants.
 */
export async function processAndStoreChildPhoto(
  rawBuffer: Buffer
): Promise<ProcessedPhoto> {
  const env = getEnv();
  if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > env.MAX_UPLOAD_BYTES) {
    throw new Error(
      `Image size must be between 1 byte and ${Math.round(env.MAX_UPLOAD_BYTES / 1024 / 1024)}MB.`
    );
  }

  const detectedMime = detectImageSignature(rawBuffer);
  if (!detectedMime) {
    throw new Error("Unsupported or invalid image file. Allowed: JPEG, PNG, WebP.");
  }

  const displayImage = sharp(rawBuffer, { failOn: "error" }).rotate();
  const metadata = await displayImage.metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error("Unable to read image dimensions.");
  }

  // Re-encode without metadata (strips EXIF, IPTC, XMP, GPS tags)
  const displayResult = await displayImage
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });

  const thumbBuffer = await sharp(rawBuffer, { failOn: "error" })
    .rotate()
    .resize({ width: 360, height: 360, fit: "cover", position: "attention" })
    .webp({ quality: 78 })
    .toBuffer();

  const fileId = crypto.randomUUID();
  const shard = fileId.slice(0, 2);
  const storageKey = `reports/${shard}/${fileId}_display.webp`;
  const thumbKey = `reports/${shard}/${fileId}_thumb.webp`;

  const displayPath = resolveSafeLocalPath(storageKey);
  const thumbPath = resolveSafeLocalPath(thumbKey);

  await fs.mkdir(path.dirname(displayPath), { recursive: true });
  await Promise.all([
    fs.writeFile(displayPath, displayResult.data),
    fs.writeFile(thumbPath, thumbBuffer),
  ]);

  return {
    storageKey,
    thumbKey,
    mimeType: "image/webp",
    width: displayResult.info.width,
    height: displayResult.info.height,
    sizeBytes: displayResult.data.byteLength,
  };
}

export async function readStoredMedia(storageKey: string): Promise<Buffer | null> {
  try {
    const filePath = resolveSafeLocalPath(storageKey);
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}
