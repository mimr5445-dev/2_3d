import { z } from "zod";
import type { BiomeType } from "@/engine/types";

/** Shared input guards for the project/asset routes. */

export const BIOME_VALUES = ["desert", "coastal", "alpine", "urban"] as const;
export const biomeSchema = z.enum(BIOME_VALUES satisfies readonly BiomeType[]);

/**
 * Thumbnails end up in an <img src>, so restrict the scheme: site-relative paths, http(s),
 * or inline images. Blocks `javascript:`/`file:`/protocol-relative (`//host`) values.
 */
export const safeThumbnailUrl = z
  .string()
  .trim()
  .max(600)
  .regex(
    /^(\/(?!\/)|https?:\/\/|data:image\/)/i,
    "الرابط يجب أن يبدأ بـ / أو http(s):// أو data:image/",
  );

/**
 * `%` and `_` are LIKE operators, not literal characters. Without escaping, searching for
 * "50%" matched every row, and a lone "%" dumped the whole table.
 * PostgreSQL's LIKE already treats backslash as the escape character.
 */
export function toLikePattern(raw: string, maxLen = 120): string {
  const trimmed = raw.slice(0, maxLen);
  return `%${trimmed.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Partial validator for the scene document sent by the studio.
 *
 * It used to be `z.custom<UfuqSceneDocument>()`, i.e. no validation at all: the handler then
 * dereferenced `sceneData.environment.biome` / `.geo.*` / `.timeline.*` and threw a TypeError,
 * answering 500 to what is really a malformed request. These are exactly the paths the handler
 * reads, so validating them turns the crash into a 400 with field details.
 *
 * Loose on purpose: unknown keys must survive untouched, or saving a scene would silently drop
 * engine fields the server does not model.
 */
export const sceneDocumentSchema = z.looseObject({
  environment: z.looseObject({ biome: biomeSchema }),
  geo: z.looseObject({
    locationName: z.string().trim().max(120),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  timeline: z.looseObject({
    durationSec: z.number().min(0).max(3600),
    fps: z.number().int().min(1).max(120),
  }),
  entities: z.array(z.looseObject({ id: z.string().min(1) })).max(5000).optional(),
  cameras: z.array(z.looseObject({ id: z.string().min(1) })).max(2000).optional(),
});
