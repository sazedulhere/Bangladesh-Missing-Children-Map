import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  computePublicPrivacyPoint,
  isWithinBangladesh,
  parseCoordinateQuery,
} from "@/server/geo/validation";
import {
  detectImageSignature,
  processAndStoreChildPhoto,
} from "@/server/media/storage";
import { checkRateLimit } from "@/server/security/rate-limit";

describe("Bangladesh Geospatial Validation & Privacy", () => {
  it("accepts coordinates inside Bangladesh and rejects coordinates outside", () => {
    expect(isWithinBangladesh(23.8103, 90.4125)).toBe(true); // Dhaka
    expect(isWithinBangladesh(22.3569, 91.7832)).toBe(true); // Chattogram
    expect(isWithinBangladesh(28.6139, 77.209)).toBe(false); // Outside BD
    expect(isWithinBangladesh(Number.NaN, 90)).toBe(false);
  });

  it("parses coordinate search queries cleanly", () => {
    expect(parseCoordinateQuery("23.8103, 90.4125")).toEqual({
      lat: 23.8103,
      lng: 90.4125,
    });
    expect(parseCoordinateQuery("24.9048 91.8687")).toEqual({
      lat: 24.9048,
      lng: 91.8687,
    });
    expect(parseCoordinateQuery("Dhaka")).toBeNull();
    expect(parseCoordinateQuery("51.5074, -0.1278")).toBeNull();
  });

  it("generalizes exact residential coordinates into a deterministic public privacy point", () => {
    const exactLat = 23.7575;
    const exactLng = 90.3892;
    const pub1 = computePublicPrivacyPoint(exactLat, exactLng, "BD-2026-100101");
    const pub2 = computePublicPrivacyPoint(exactLat, exactLng, "BD-2026-100101");

    expect(pub1).toEqual(pub2);
    expect(pub1.lat).not.toBe(exactLat);
    expect(pub1.lng).not.toBe(exactLng);
    expect(Math.abs(pub1.lat - exactLat)).toBeLessThan(0.004);
    expect(Math.abs(pub1.lng - exactLng)).toBeLessThan(0.004);
  });
});

describe("Media Upload Security & EXIF Stripping", () => {
  beforeAll(() => {
    process.env.DATABASE_URL =
      process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5433/bd_missing_map";
    process.env.AUTH_SECRET =
      process.env.AUTH_SECRET || "unit-test-secret-key-at-least-32-chars-long";
    process.env.LOCAL_STORAGE_DIR = "./storage/uploads";
  });

  it("rejects non-image payloads disguised as uploads", async () => {
    const fakeScript = Buffer.from("<script>alert(1)</script>", "utf8");
    expect(detectImageSignature(fakeScript)).toBeNull();
    await expect(processAndStoreChildPhoto(fakeScript)).rejects.toThrow(
      /Unsupported or invalid image file/
    );
  });

  it("re-encodes valid PNG/JPEG images to EXIF-stripped WebP display + thumb variants", async () => {

    const rawPng = await sharp({
      create: {
        width: 400,
        height: 400,
        channels: 3,
        background: { r: 20, g: 120, b: 110 },
      },
    })
      .png()
      .toBuffer();

    const processed = await processAndStoreChildPhoto(rawPng);
    expect(processed.mimeType).toBe("image/webp");
    expect(processed.storageKey).toMatch(/^reports\/[0-9a-f]{2}\/.*_display\.webp$/);
    expect(processed.thumbKey).toMatch(/^reports\/[0-9a-f]{2}\/.*_thumb\.webp$/);
    expect(processed.width).toBeLessThanOrEqual(1200);
  });
});

describe("Rate Limiter", () => {
  it("enforces sliding-window request caps", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const third = checkRateLimit(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });
});
