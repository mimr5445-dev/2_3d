import type { AssetCategory, BiomeType, WeatherType } from "@/engine/types";

export function formatTimecode(sec: number, fps = 30): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const whole = Math.floor(s % 60);
  const frame = Math.floor((s - Math.floor(s)) * fps);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}:${String(frame).padStart(2, "0")}`;
}

export function formatSeconds(sec: number): string {
  return `${sec.toFixed(1)}s`;
}

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatSizeKb(kb: number): string {
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

export const BIOME_LABELS: Record<BiomeType, string> = {
  desert: "صحراوي",
  coastal: "ساحلي",
  alpine: "جبلي ثلجي",
  urban: "حضري",
};

export const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: "صافٍ",
  dust_storm: "عاصفة غبار",
  rain: "مطر",
  snow: "ثلوج",
};

export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  character: "شخصيات",
  vehicle: "مركبات",
  aircraft: "طيران",
  robot: "روبوتات",
  prop: "مجسمات",
  environment: "بيئات",
};
