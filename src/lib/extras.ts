/* Small shared definitions for the optional extras: fabric & care icons, gift options and custom stitching. Pure (no database). */

export interface CareIconDef { key: string; label: string; group: "fabric" | "care" }

/** The icons the owner can tick on a product (Dashboard → Clothing → edit product). The key is what is saved. */
export const CARE_ICONS: CareIconDef[] = [
  { key: "cotton", label: "100% Cotton", group: "fabric" },
  { key: "silk", label: "Silk", group: "fabric" },
  { key: "linen", label: "Linen", group: "fabric" },
  { key: "georgette", label: "Georgette", group: "fabric" },
  { key: "rayon", label: "Rayon", group: "fabric" },
  { key: "handwash", label: "Hand wash", group: "care" },
  { key: "machinewash", label: "Machine wash gentle", group: "care" },
  { key: "coldwash", label: "Cold water wash", group: "care" },
  { key: "nobleach", label: "No bleach", group: "care" },
  { key: "notumble", label: "Do not tumble dry", group: "care" },
  { key: "shadedry", label: "Dry in shade", group: "care" },
  { key: "lowiron", label: "Iron on low heat", group: "care" },
  { key: "dryclean", label: "Dry clean only", group: "care" },
  { key: "washseparately", label: "Wash separately", group: "care" },
];

export const careIconLabel = (key: string) => CARE_ICONS.find((c) => c.key === key)?.label;
export const validCareIcons = (keys: unknown): string[] =>
  Array.isArray(keys) ? Array.from(new Set(keys.filter((k): k is string => typeof k === "string" && CARE_ICONS.some((c) => c.key === k)))) : [];

/** Gift options the customer chose at checkout. */
export interface GiftInfo { wrap: boolean; message?: string; from?: string; hidePrices: boolean }

/** Measurements (inches) the customer entered for one custom-stitched line. */
export interface StitchInfo { measurements: Record<string, string>; note?: string }

export const stitchKey = (productId: string, size?: string, color?: string) => `${productId}|${size ?? ""}|${color ?? ""}`;

/** Keeps only sensible measurement values: positive numbers like "34" or "34.5", up to 8 fields. */
export function cleanMeasurements(input: unknown, allowed?: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const key = k.trim().slice(0, 30);
    const val = String(v ?? "").trim().replace(",", ".");
    if (!key || !val) continue;
    if (allowed && !allowed.includes(key)) continue;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(val) || Number(val) <= 0) continue;
    out[key] = val;
    if (Object.keys(out).length >= 14) break;
  }
  return out;
}