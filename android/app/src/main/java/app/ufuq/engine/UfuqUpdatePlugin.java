package app.ufuq.engine;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Downloads a verified release APK and hands it to Android's user-confirmed installer. */
@CapacitorPlugin(name = "UfuqUpdate")
public class UfuqUpdatePlugin extends Plugin {
    private static final String RELEASE_PATH_PREFIX = "/mimr5445-dev/2_3d/releases/download/";
    private static final long MAX_APK_BYTES = 100L * 1024L * 1024L;
    private static final int CONNECT_TIMEOUT_MS = 30_000;
    private static final int READ_TIMEOUT_MS = 30_000;
    private static final char[] HEX = "0123456789abcdef".toCharArray();

    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            PackageManager packageManager = getContext().getPackageManager();
            PackageInfo info = packageManager.getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionCode", PackageInfoCompat.getLongVersionCode(info));
            result.put("versionName", info.versionName == null ? "1.0.0" : info.versionName);
            result.put("packageName", getContext().getPackageName());
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException exception) {
            call.reject("Unable to read the installed app version", exception);
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha256 = normalizeSha256(call.getString("sha256"));
        final String versionName = call.getString("versionName", "Android update");

        if (!isAllowedReleaseUrl(url)) {
            call.reject("The update URL is not an allowed GitHub release URL");
            return;
        }
        if (expectedSha256 == null) {
            call.reject("A valid SHA-256 digest is required");
            return;
        }

        downloadExecutor.execute(() -> {
            File apk = null;
            try {
                apk = downloadVerifiedApk(url, expectedSha256);
                launchInstaller(apk);
                JSObject result = new JSObject();
                result.put("started", true);
                result.put("versionName", versionName);
                call.resolve(result);
            } catch (Exception exception) {
                if (apk != null) apk.delete();
                call.reject("Unable to prepare the Android update", exception);
            }
        });
    }

    private File downloadVerifiedApk(String url, String expectedSha256) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        File output = null;
        boolean verified = false;
        try {
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("Accept", "application/vnd.android.package-archive");
            connection.setRequestProperty("User-Agent", "UFUQ-Android-Updater");

            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IOException("Release download returned HTTP " + status);
            }
            if (connection.getContentLengthLong() > MAX_APK_BYTES) {
                throw new IOException("Release APK exceeds the download size limit");
            }

            File directory = new File(getContext().getCacheDir(), "updates");
            if (!directory.exists() && !directory.mkdirs()) {
                throw new IOException("Unable to create the update cache directory");
            }
            output = File.createTempFile("ufuq-update-", ".apk", directory);

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long totalBytes = 0;
            try (
                InputStream input = new BufferedInputStream(connection.getInputStream());
                OutputStream fileOutput = new BufferedOutputStream(new FileOutputStream(output))
            ) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    totalBytes += count;
                    if (totalBytes > MAX_APK_BYTES) {
                        throw new IOException("Release APK exceeds the download size limit");
                    }
                    digest.update(buffer, 0, count);
                    fileOutput.write(buffer, 0, count);
                }
            }

            String actualSha256 = toHex(digest.digest());
            if (!actualSha256.equals(expectedSha256)) {
                throw new SecurityException("APK checksum does not match the release metadata");
            }
            verified = true;
            return output;
        } finally {
            connection.disconnect();
            if (!verified && output != null) output.delete();
        }
    }

    private void launchInstaller(File apk) {
        Uri uri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            apk
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.setClipData(ClipData.newRawUri("UFUQ update", uri));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(intent);
    }

    private boolean isAllowedReleaseUrl(String value) {
        if (value == null) return false;
        try {
            URI uri = URI.create(value);
            return "https".equals(uri.getScheme())
                && "github.com".equals(uri.getHost())
                && uri.getUserInfo() == null
                && uri.getPath() != null
                && uri.getPath().startsWith(RELEASE_PATH_PREFIX);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private String normalizeSha256(String value) {
        if (value == null) return null;
        String normalized = value.trim().toLowerCase(Locale.ROOT);
        if (normalized.startsWith("sha256:")) normalized = normalized.substring(7);
        return normalized.matches("[0-9a-f]{64}") ? normalized : null;
    }

    private String toHex(byte[] bytes) {
        char[] result = new char[bytes.length * 2];
        for (int index = 0; index < bytes.length; index++) {
            int value = bytes[index] & 0xff;
            result[index * 2] = HEX[value >>> 4];
            result[index * 2 + 1] = HEX[value & 0x0f];
        }
        return new String(result);
    }

    @Override
    protected void handleOnDestroy() {
        downloadExecutor.shutdownNow();
        super.handleOnDestroy();
    }
}
