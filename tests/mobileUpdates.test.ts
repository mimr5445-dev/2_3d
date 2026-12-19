import assert from "node:assert/strict";
import test from "node:test";
import {
  ANDROID_APK_ASSET_NAME,
  compareVersionNames,
  getReleaseUpdate,
  isAllowedApkUrl,
  parseReleaseMetadata,
  type GithubRelease,
} from "../mobile/src/updateMetadata";

const sha256 = "a".repeat(64);
const apkUrl = `https://github.com/mimr5445-dev/2_3d/releases/download/v1.1.0/${ANDROID_APK_ASSET_NAME}`;

function release(overrides: Partial<GithubRelease> = {}): GithubRelease {
  return {
    tag_name: "v1.1.0",
    html_url: "https://github.com/mimr5445-dev/2_3d/releases/tag/v1.1.0",
    body: `UFUQ-VERSION-CODE: 2\nUFUQ-SHA256: ${sha256}`,
    assets: [
      {
        name: ANDROID_APK_ASSET_NAME,
        browser_download_url: apkUrl,
        digest: `sha256:${sha256}`,
      },
    ],
    ...overrides,
  };
}

test("Android update metadata accepts matching version and SHA-256 values", () => {
  const metadata = parseReleaseMetadata(
    `UFUQ-VERSION-CODE: 2\nUFUQ-SHA256: ${"A".repeat(64)}`,
    `sha256:${sha256}`
  );
  assert.equal(metadata.versionCode, 2);
  assert.equal(metadata.sha256, sha256);
  assert.equal(metadata.conflict, false);
});

test("Android update rejects conflicting release hashes", () => {
  const metadata = parseReleaseMetadata(
    `UFUQ-VERSION-CODE: 2\nUFUQ-SHA256: ${sha256}`,
    `sha256:${"b".repeat(64)}`
  );
  assert.equal(metadata.conflict, true);
  assert.equal(metadata.sha256, null);

  const update = getReleaseUpdate(
    release({ body: `UFUQ-VERSION-CODE: 2\nUFUQ-SHA256: ${"b".repeat(64)}` }),
    { versionCode: 1, versionName: "1.0.0" },
    true
  );
  assert.equal(update.metadataError, "hash-conflict");
  assert.equal(update.canInstall, false);
});

test("Android update compares semantic versions and requires newer versionCode", () => {
  assert.equal(compareVersionNames("v1.10.0", "1.9.9"), 1);
  assert.equal(compareVersionNames("1.0.0", "v1.0.0"), 0);
  assert.equal(compareVersionNames("1.0.1", "1.0.0"), 1);

  const update = getReleaseUpdate(
    release(),
    { versionCode: 1, versionName: "1.0.0" },
    true
  );
  assert.equal(update.updateAvailable, true);
  assert.equal(update.canInstall, true);

  const older = getReleaseUpdate(
    release({ body: "UFUQ-VERSION-CODE: 1\nUFUQ-SHA256: " + sha256 }),
    { versionCode: 1, versionName: "1.0.0" },
    true
  );
  assert.equal(older.updateAvailable, false);
  assert.equal(older.canInstall, false);
});

test("Android update only allows the public repository HTTPS asset URL", () => {
  assert.equal(isAllowedApkUrl(apkUrl), true);
  assert.equal(isAllowedApkUrl(apkUrl.replace("https:", "http:")), false);
  assert.equal(
    isAllowedApkUrl("https://github.com/another/repo/releases/download/v1/a.apk"),
    false
  );
  assert.equal(isAllowedApkUrl("https://example.com/update.apk"), false);
});

test("Android update requires native runtime and complete metadata before install", () => {
  const current = { versionCode: 1, versionName: "1.0.0" };
  const webUpdate = getReleaseUpdate(release(), current, false);
  assert.equal(webUpdate.updateAvailable, true);
  assert.equal(webUpdate.canInstall, false);

  const incomplete = getReleaseUpdate(
    release({ body: "release notes only", assets: [] }),
    current,
    true
  );
  assert.equal(incomplete.metadataError, "missing-apk");
  assert.equal(incomplete.canInstall, false);
});
