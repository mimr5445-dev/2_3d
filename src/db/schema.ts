import {
  pgTable,
  text,
  boolean,
  integer,
  real,
  doublePrecision,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type {
  AssetAnalysis,
  AssetCategory,
  BiomeType,
  UfuqSceneDocument,
} from "@/engine/types";

export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  thumbnailUrl: text("thumbnail_url")
    .notNull()
    .default("/images/scene-desert-ops.jpg"),
  biome: text("biome").$type<BiomeType>().notNull().default("desert"),
  locationName: text("location_name").notNull().default("وادي نيوم"),
  latitude: doublePrecision("latitude").notNull().default(28.2),
  longitude: doublePrecision("longitude").notNull().default(35.1),
  durationSec: real("duration_sec").notNull().default(24),
  fps: integer("fps").notNull().default(30),
  sceneData: jsonb("scene_data").$type<UfuqSceneDocument>().notNull(),
  isFeatured: boolean("is_featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const assets = pgTable("assets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  category: text("category").$type<AssetCategory>().notNull().default("prop"),
  modelUrl: text("model_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  fileSizeKb: integer("file_size_kb").notNull().default(0),
  isBuiltin: boolean("is_builtin").notNull().default(false),
  metadata: jsonb("metadata").$type<AssetAnalysis>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const geoRegions = pgTable("geo_regions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  country: text("country").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  elevationM: real("elevation_m").notNull().default(0),
  biome: text("biome").$type<BiomeType>().notNull().default("desert"),
  color: text("color").notNull().default("#f59e0b"),
  description: text("description").notNull().default(""),
  radiusKm: real("radius_km").notNull().default(40),
  isCustom: boolean("is_custom").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const renderJobs = pgTable("render_jobs", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  format: text("format").$type<"webm" | "json" | "png">().notNull(),
  resolution: text("resolution").notNull().default("1280x720"),
  durationSec: real("duration_sec").notNull().default(0),
  status: text("status")
    .$type<"completed" | "queued">()
    .notNull()
    .default("completed"),
  fileSizeKb: integer("file_size_kb").notNull().default(0),
  /**
   * Stored file name (e.g. `render-a1b2c3d4e5.webm`) once the bytes are uploaded. Null on rows
   * logged before artifact storage existed, and on rows whose file has since been evicted from
   * an ephemeral instance — the GET route reconciles that by probing the store.
   */
  objectKey: text("object_key"),
  mime: text("mime"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
