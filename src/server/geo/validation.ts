export const BANGLADESH_BOUNDS = {
  minLat: 20.34,
  maxLat: 26.64,
  minLng: 88.01,
  maxLng: 92.68,
} as const;

export function isWithinBangladesh(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BANGLADESH_BOUNDS.minLat &&
    lat <= BANGLADESH_BOUNDS.maxLat &&
    lng >= BANGLADESH_BOUNDS.minLng &&
    lng <= BANGLADESH_BOUNDS.maxLng
  );
}

/**
 * Parses coordinate queries such as "23.8103, 90.4125" or "23.8103 90.4125".
 */
export function parseCoordinateQuery(
  raw: string
): { lat: number; lng: number } | null {
  const cleaned = raw.trim();
  const match = cleaned.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
  );
  if (!match) return null;

  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isWithinBangladesh(lat, lng)) return null;
  return { lat, lng };
}

/**
 * Deterministic privacy offset (~120m to 220m) so public markers show the
 * neighborhood without revealing a family's exact residential doorstep.
 */
export function computePublicPrivacyPoint(
  lat: number,
  lng: number,
  seedString: string
): { lat: number; lng: number } {
  let hash = 2166136261;
  for (let i = 0; i < seedString.length; i += 1) {
    hash ^= seedString.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const angle = ((hash >>> 0) % 360) * (Math.PI / 180);
  const meters = 120 + ((hash >>> 8) % 100);
  const dLat = (meters / 111_320) * Math.sin(angle);
  const dLng =
    (meters / (111_320 * Math.cos((lat * Math.PI) / 180))) * Math.cos(angle);

  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
}
