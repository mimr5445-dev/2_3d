import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  getReleaseUpdate,
  type AppVersion,
  type GithubRelease,
  type ReleaseUpdate,
} from "./updateMetadata";

const LATEST_RELEASE_URL =
  "https://api.github.com/repos/mimr5445-dev/2_3d/releases/latest";

interface NativeUpdatePlugin {
  getInfo(): Promise<{
    versionCode: number;
    versionName: string;
    packageName: string;
  }>;
  installApk(options: {
    url: string;
    sha256: string;
    versionName: string;
    versionCode: number;
  }): Promise<{ started: boolean }>;
}

const nativeUpdate = registerPlugin<NativeUpdatePlugin>("UfuqUpdate");

export interface UpdateCheckResult {
  current: AppVersion;
  release: GithubRelease | null;
  update: ReleaseUpdate | null;
  isNativeAndroid: boolean;
}

export function isAndroidRuntime(): boolean {
  return Capacitor.getPlatform() === "android";
}

export async function getCurrentAppVersion(): Promise<AppVersion> {
  if (!isAndroidRuntime()) return { versionCode: 1, versionName: "1.0.0" };
  const info = await nativeUpdate.getInfo();
  return {
    versionCode: Number(info.versionCode),
    versionName: info.versionName,
  };
}

export async function checkForAndroidUpdate(): Promise<UpdateCheckResult> {
  const isNativeAndroid = isAndroidRuntime();
  const current = await getCurrentAppVersion();
  const response = await fetch(LATEST_RELEASE_URL, {
    headers: { Accept: "application/vnd.github+json" },
    cache: "no-store",
  });

  if (response.status === 404) return { current, release: null, update: null, isNativeAndroid };
  if (!response.ok) {
    throw new Error(`GitHub releases request failed (${response.status})`);
  }

  const release = (await response.json()) as GithubRelease;
  if (
    !release ||
    typeof release.tag_name !== "string" ||
    typeof release.html_url !== "string" ||
    !Array.isArray(release.assets)
  ) {
    throw new Error("GitHub returned an invalid release payload");
  }

  return {
    current,
    release,
    update: getReleaseUpdate(release, current, isNativeAndroid),
    isNativeAndroid,
  };
}

export async function installApkUpdate(update: ReleaseUpdate): Promise<void> {
  if (!isAndroidRuntime()) {
    throw new Error("APK installation is available only in the Android app");
  }
  if (
    !update.canInstall ||
    !update.apkUrl ||
    !update.sha256 ||
    update.versionCode === null
  ) {
    throw new Error("This release does not contain complete update metadata");
  }

  await nativeUpdate.installApk({
    url: update.apkUrl,
    sha256: update.sha256,
    versionName: update.versionName,
    versionCode: update.versionCode,
  });
}
