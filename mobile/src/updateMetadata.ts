export const ANDROID_APK_ASSET_NAME = "ufuq-android-release.apk";
export const ANDROID_RELEASE_REPOSITORY = "mimr5445-dev/2_3d";

export interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
  digest?: string | null;
}

export interface GithubRelease {
  tag_name: string;
  name?: string | null;
  body?: string | null;
  html_url: string;
  assets: GithubReleaseAsset[];
}

export interface AppVersion {
  versionCode: number;
  versionName: string;
}

export type UpdateMetadataError =
  | "missing-apk"
  | "invalid-apk-url"
  | "missing-metadata"
  | "hash-conflict"
  | null;

export interface ReleaseUpdate {
  versionName: string;
  versionCode: number | null;
  apkUrl: string | null;
  sha256: string | null;
  updateAvailable: boolean;
  canInstall: boolean;
  metadataError: UpdateMetadataError;
}

export function normalizeSha256(value: string | null | undefined): string | null {
  const match = value?.trim().match(/^(?:sha256:)?([0-9a-fA-F]{64})$/);
  return match ? match[1].toLowerCase() : null;
}

export function parseReleaseMetadata(
  body: string | null | undefined,
  assetDigest?: string | null
): { versionCode: number | null; sha256: string | null; conflict: boolean } {
  let versionCode: number | null = null;
  let bodySha256: string | null = null;

  for (const line of (body ?? "").split(/\r?\n/)) {
    const codeMatch = line.match(/^\s*UFUQ-VERSION-CODE\s*:\s*(\d+)\s*$/i);
    if (codeMatch) {
      const parsed = Number(codeMatch[1]);
      if (Number.isSafeInteger(parsed) && parsed > 0) versionCode = parsed;
    }
    const hashMatch = line.match(/^\s*UFUQ-SHA256\s*:\s*([0-9a-fA-F]{64})\s*$/i);
    if (hashMatch) bodySha256 = hashMatch[1].toLowerCase();
  }

  const assetSha256 = normalizeSha256(assetDigest);
  const conflict = Boolean(
    bodySha256 && assetSha256 && bodySha256 !== assetSha256
  );
  return {
    versionCode,
    sha256: conflict ? null : assetSha256 ?? bodySha256,
    conflict,
  };
}

export function compareVersionNames(left: string, right: string): number {
  const parts = (value: string) =>
    value
      .trim()
      .replace(/^v/i, "")
      .split(/[-+]/, 1)[0]
      .split(".")
      .map((part) => Number.parseInt(part, 10));
  const a = parts(left);
  const b = parts(right);
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) {
    return left.localeCompare(right, undefined, { numeric: true });
  }
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

export function isAllowedApkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const prefix = `/${ANDROID_RELEASE_REPOSITORY}/releases/download/`;
    return (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith(prefix)
    );
  } catch {
    return false;
  }
}

export function getReleaseUpdate(
  release: GithubRelease,
  current: AppVersion,
  isNativeAndroid: boolean
): ReleaseUpdate {
  const asset = release.assets?.find(
    (candidate) => candidate.name === ANDROID_APK_ASSET_NAME
  );
  const metadata = parseReleaseMetadata(release.body, asset?.digest);
  const versionName = release.tag_name.replace(/^v/i, "") || release.name || "unknown";
  const apkUrl =
    asset && isAllowedApkUrl(asset.browser_download_url)
      ? asset.browser_download_url
      : null;
  const updateAvailable =
    metadata.versionCode !== null
      ? metadata.versionCode > current.versionCode
      : compareVersionNames(versionName, current.versionName) > 0;

  let metadataError: UpdateMetadataError = null;
  if (!asset) metadataError = "missing-apk";
  else if (!apkUrl) metadataError = "invalid-apk-url";
  else if (metadata.conflict) metadataError = "hash-conflict";
  else if (metadata.versionCode === null || !metadata.sha256) {
    metadataError = "missing-metadata";
  }

  return {
    versionName,
    versionCode: metadata.versionCode,
    apkUrl,
    sha256: metadata.sha256,
    updateAvailable,
    canInstall: Boolean(
      isNativeAndroid && updateAvailable && apkUrl && metadata.sha256 && metadata.versionCode !== null && !metadataError
    ),
    metadataError,
  };
}
