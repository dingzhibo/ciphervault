package io.github.dingzhibo.ciphervault;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * CipherVault 原生 Android 应用内后台下载与安装插件。
 * - 仅允许下载本仓库 GitHub Releases 的 APK 安装包（域名白名单校验）；
 * - 后台流式下载至应用私有缓存目录（免额外存储权限），通过 downloadProgress 事件实时上报进度；
 * - 校验 APK/ZIP 文件头完整性后，经 FileProvider 直接拉起系统安装界面原地覆盖升级。
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String ALLOWED_URL_PREFIX =
        "https://github.com/dingzhibo/ciphervault/releases/";
    private static final String UPDATES_SUBDIR = "updates";
    private static final long MIN_VALID_APK_BYTES = 512L * 1024L;
    private static final int MAX_REDIRECTS = 6;
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 30_000;

    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private volatile HttpURLConnection activeConnection = null;

    @Override
    protected void handleOnDestroy() {
        cancelRequested.set(true);
        HttpURLConnection conn = activeConnection;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
                // ignore
            }
        }
        downloadExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private File getUpdatesDir(Context context) {
        File dir = new File(context.getCacheDir(), UPDATES_SUBDIR);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeVersion(String rawVersion) {
        if (rawVersion == null || rawVersion.trim().isEmpty()) {
            return "latest";
        }
        String cleaned = rawVersion.trim().replaceAll("[^0-9A-Za-z._-]", "");
        if (cleaned.isEmpty()) {
            return "latest";
        }
        if (cleaned.length() > 32) {
            cleaned = cleaned.substring(0, 32);
        }
        return cleaned;
    }

    private boolean isAllowedApkUrl(String rawUrl) {
        if (rawUrl == null) return false;
        String trimmed = rawUrl.trim();
        if (!trimmed.startsWith(ALLOWED_URL_PREFIX)) {
            return false;
        }
        String pathOnly = trimmed.split("\\?", 2)[0].toLowerCase(Locale.ROOT);
        return pathOnly.endsWith(".apk");
    }

    private boolean isValidApkFile(File file) {
        if (file == null || !file.isFile() || file.length() < MIN_VALID_APK_BYTES) {
            return false;
        }
        byte[] header = new byte[4];
        try (FileInputStream fis = new FileInputStream(file)) {
            int read = fis.read(header);
            return (
                read == 4 &&
                header[0] == 0x50 && // 'P'
                header[1] == 0x4B && // 'K'
                header[2] == 0x03 &&
                header[3] == 0x04
            );
        } catch (Exception e) {
            return false;
        }
    }

    private void cleanupOldApks(File updatesDir, String keepFileName) {
        File[] files = updatesDir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile() && !f.getName().equals(keepFileName)) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private void emitProgress(String status, long downloadedBytes, long totalBytes, int percent) {
        JSObject data = new JSObject();
        data.put("status", status);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        data.put("percent", percent);
        notifyListeners("downloadProgress", data);
    }

    private HttpURLConnection openConnectionFollowingRedirects(String initialUrl) throws Exception {
        String currentUrl = initialUrl;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (cancelRequested.get()) {
                throw new InterruptedException("已取消下载");
            }
            URL parsed = new URL(currentUrl);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) {
                throw new SecurityException("仅允许通过 HTTPS 下载更新包");
            }
            HttpURLConnection conn = (HttpURLConnection) parsed.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "CipherVault-Android-Updater");
            conn.setRequestProperty("Accept", "application/octet-stream,*/*");
            activeConnection = conn;

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IllegalStateException("下载跳转地址为空");
                }
                currentUrl = new URL(parsed, location.trim()).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("下载重定向次数过多，请稍后重试");
    }

    private void launchInstaller(Context context, File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:" + context.getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        HttpURLConnection conn = activeConnection;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
                // ignore
            }
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url", "");
        String version = sanitizeVersion(call.getString("version", "latest"));

        if (!isAllowedApkUrl(url)) {
            call.reject("仅允许下载 CipherVault 官方 Releases APK 安装包");
            return;
        }

        if (!downloading.compareAndSet(false, true)) {
            call.reject("正在下载更新包，请稍候");
            return;
        }

        cancelRequested.set(false);
        Context context = getContext();

        downloadExecutor.execute(() -> {
            File updatesDir = getUpdatesDir(context);
            String targetName = "CipherVault-" + version + ".apk";
            File targetFile = new File(updatesDir, targetName);
            File partFile = new File(updatesDir, targetName + ".part");
            HttpURLConnection conn = null;

            try {
                cleanupOldApks(updatesDir, targetName);

                // 同版本完整 APK 已缓存在本地时直接复用，免重复下载
                if (isValidApkFile(targetFile)) {
                    long size = targetFile.length();
                    emitProgress("downloaded", size, size, 100);
                } else {
                    if (partFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        partFile.delete();
                    }

                    emitProgress("connecting", 0, -1, 0);
                    conn = openConnectionFollowingRedirects(url);
                    int statusCode = conn.getResponseCode();

                    if (statusCode == HttpURLConnection.HTTP_NOT_FOUND) {
                        call.reject("新版 APK 正在云端编译中（约需 2 分钟），请稍后再试");
                        return;
                    }
                    if (statusCode != HttpURLConnection.HTTP_OK) {
                        call.reject("下载失败（HTTP " + statusCode + "），请检查网络或改用浏览器下载");
                        return;
                    }

                    long totalBytes = conn.getContentLengthLong();
                    long downloadedBytes = 0;
                    long lastEmitMs = 0;

                    try (
                        InputStream in = new BufferedInputStream(conn.getInputStream());
                        FileOutputStream out = new FileOutputStream(partFile)
                    ) {
                        byte[] buffer = new byte[16 * 1024];
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            if (cancelRequested.get()) {
                                throw new InterruptedException("已取消下载");
                            }
                            out.write(buffer, 0, read);
                            downloadedBytes += read;

                            long now = System.currentTimeMillis();
                            if (now - lastEmitMs >= 150) {
                                int percent = totalBytes > 0
                                    ? (int) Math.min(99, (downloadedBytes * 100L) / totalBytes)
                                    : -1;
                                emitProgress("downloading", downloadedBytes, totalBytes, percent);
                                lastEmitMs = now;
                            }
                        }
                        out.flush();
                    }

                    if (cancelRequested.get()) {
                        //noinspection ResultOfMethodCallIgnored
                        partFile.delete();
                        call.reject("已取消下载");
                        return;
                    }

                    if (!isValidApkFile(partFile)) {
                        //noinspection ResultOfMethodCallIgnored
                        partFile.delete();
                        call.reject("下载的安装包不完整或格式异常，请重试或改用浏览器下载");
                        return;
                    }

                    if (targetFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        targetFile.delete();
                    }
                    if (!partFile.renameTo(targetFile)) {
                        call.reject("保存安装包失败，请检查手机剩余存储空间");
                        return;
                    }

                    long finalSize = targetFile.length();
                    emitProgress("downloaded", finalSize, finalSize, 100);
                }

                long apkSize = targetFile.length();
                if (!context.getPackageManager().canRequestPackageInstalls()) {
                    JSObject ret = new JSObject();
                    ret.put("status", "permission_required");
                    ret.put("fileName", targetName);
                    ret.put("sizeBytes", apkSize);
                    call.resolve(ret);
                    return;
                }

                if (getActivity() != null) {
                    getActivity().runOnUiThread(() -> launchInstaller(context, targetFile));
                } else {
                    launchInstaller(context, targetFile);
                }

                JSObject ret = new JSObject();
                ret.put("status", "installing");
                ret.put("fileName", targetName);
                ret.put("sizeBytes", apkSize);
                call.resolve(ret);
            } catch (InterruptedException e) {
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                call.reject("已取消下载");
            } catch (Exception e) {
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                if (cancelRequested.get()) {
                    call.reject("已取消下载");
                } else {
                    String msg = e.getMessage();
                    call.reject(
                        msg != null && !msg.trim().isEmpty()
                            ? "下载失败：" + msg
                            : "下载更新包失败，请检查网络或改用浏览器下载"
                    );
                }
            } finally {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                        // ignore
                    }
                }
                activeConnection = null;
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        String fileName = call.getString("fileName", "");
        if (
            fileName == null ||
            fileName.contains("/") ||
            fileName.contains("\\") ||
            fileName.contains("..") ||
            !fileName.endsWith(".apk")
        ) {
            call.reject("安装包文件名不合法");
            return;
        }

        Context context = getContext();
        File apkFile = new File(getUpdatesDir(context), fileName);
        if (!isValidApkFile(apkFile)) {
            call.reject("本地缓存安装包不存在或已清理，请重新下载");
            return;
        }

        if (!context.getPackageManager().canRequestPackageInstalls()) {
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            ret.put("fileName", fileName);
            ret.put("sizeBytes", apkFile.length());
            call.resolve(ret);
            return;
        }

        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> launchInstaller(context, apkFile));
        } else {
            launchInstaller(context, apkFile);
        }

        JSObject ret = new JSObject();
        ret.put("status", "installing");
        ret.put("fileName", fileName);
        ret.put("sizeBytes", apkFile.length());
        call.resolve(ret);
    }
}
