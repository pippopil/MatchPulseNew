package com.matchpulse.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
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
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.List;

@CapacitorPlugin(name = "MatchPulseUpdater")
public class MatchPulseUpdaterPlugin extends Plugin {
    private static final List<String> ALLOWED_HOSTS = Arrays.asList(
            "github.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com"
    );
    private static final int MAX_REDIRECTS = 6;
    private static final long MIN_APK_BYTES = 500L * 1024L;

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = pm.getPackageInfo(ctx.getPackageName(), 0);
            long versionCode = getVersionCode(info);
            boolean canInstall = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                    || pm.canRequestPackageInstalls();

            JSObject ret = new JSObject();
            ret.put("version", info.versionName != null ? info.versionName : "1.0.0");
            ret.put("build", versionCode);
            ret.put("packageName", ctx.getPackageName());
            ret.put("canRequestInstalls", canInstall);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Не удалось получить версию приложения: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Context ctx = getContext();
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Не удалось открыть настройки разрешений: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String urlStr = call.getString("url");
        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("Не указана ссылка для скачивания APK.");
            return;
        }

        if (!isAllowedUrl(urlStr)) {
            call.reject("Недопустимый источник обновления. Разрешены только релизы GitHub.");
            return;
        }

        final Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !ctx.getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                permIntent.setData(Uri.parse("package:" + ctx.getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
            } catch (Exception ignored) {
            }
            JSObject ret = new JSObject();
            ret.put("needsPermission", true);
            call.resolve(ret);
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            File outFile = null;
            try {
                File updatesDir = new File(ctx.getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IllegalStateException("Не удалось создать временную папку обновлений.");
                }
                outFile = new File(updatesDir, "matchpulse-update.apk");
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }

                String currentUrl = urlStr;
                int redirects = 0;
                while (true) {
                    if (!isAllowedUrl(currentUrl)) {
                        throw new SecurityException("Редирект на неразрешённый хост: " + currentUrl);
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "MatchPulse-Android-Updater");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        if (++redirects > MAX_REDIRECTS) {
                            throw new IllegalStateException("Слишком много перенаправлений при загрузке APK.");
                        }
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            throw new IllegalStateException("Пустой адрес перенаправления.");
                        }
                        currentUrl = new URL(new URL(currentUrl), location).toString();
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        throw new IllegalStateException("Ошибка загрузки APK: HTTP " + code);
                    }
                    break;
                }

                long totalBytes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                        ? conn.getContentLengthLong()
                        : conn.getContentLength();
                long receivedBytes = 0;
                int lastPercent = -1;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        receivedBytes += read;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(100, (receivedBytes * 100L) / totalBytes);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                JSObject progress = new JSObject();
                                progress.put("percent", pct);
                                progress.put("receivedBytes", receivedBytes);
                                progress.put("totalBytes", totalBytes);
                                notifyListeners("downloadProgress", progress);
                            }
                        }
                    }
                    out.flush();
                }

                if (outFile.length() < MIN_APK_BYTES || !hasZipSignature(outFile)) {
                    throw new IllegalStateException("Скачанный файл повреждён или не является APK.");
                }

                JSObject doneProgress = new JSObject();
                doneProgress.put("percent", 100);
                doneProgress.put("receivedBytes", outFile.length());
                doneProgress.put("totalBytes", outFile.length());
                notifyListeners("downloadProgress", doneProgress);

                // Pre-flight compatibility check to avoid Android's opaque "App not installed" error
                PackageManager pm = ctx.getPackageManager();
                int sigFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? PackageManager.GET_SIGNING_CERTIFICATES
                        : PackageManager.GET_SIGNATURES;

                PackageInfo installedInfo = pm.getPackageInfo(ctx.getPackageName(), sigFlags);
                PackageInfo downloadedInfo = pm.getPackageArchiveInfo(outFile.getAbsolutePath(), sigFlags);

                if (downloadedInfo == null) {
                    throw new IllegalStateException("Не удалось прочитать пакет APK после загрузки.");
                }

                if (!ctx.getPackageName().equals(downloadedInfo.packageName)) {
                    throw new IllegalStateException("ID пакета обновления не совпадает (" + downloadedInfo.packageName + ").");
                }

                long installedCode = getVersionCode(installedInfo);
                long downloadedCode = getVersionCode(downloadedInfo);
                if (downloadedCode < installedCode) {
                    JSObject ret = new JSObject();
                    ret.put("started", false);
                    ret.put("versionDowngrade", true);
                    ret.put("installedBuild", installedCode);
                    ret.put("downloadedBuild", downloadedCode);
                    call.resolve(ret);
                    return;
                }

                String installedFp = getCertSha256(installedInfo);
                String downloadedFp = getCertSha256(downloadedInfo);
                if (installedFp != null && downloadedFp != null && !installedFp.equals(downloadedFp)) {
                    JSObject ret = new JSObject();
                    ret.put("started", false);
                    ret.put("signatureMismatch", true);
                    ret.put("installedFingerprint", installedFp);
                    ret.put("downloadedFingerprint", downloadedFp);
                    call.resolve(ret);
                    return;
                }

                Uri apkUri = FileProvider.getUriForFile(
                        ctx,
                        ctx.getPackageName() + ".fileprovider",
                        outFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_ACTIVITY_NEW_TASK
                                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                );

                Activity activity = getActivity();
                if (activity != null) {
                    activity.startActivity(installIntent);
                } else {
                    ctx.startActivity(installIntent);
                }

                JSObject ret = new JSObject();
                ret.put("started", true);
                ret.put("needsPermission", false);
                call.resolve(ret);
            } catch (Exception e) {
                if (outFile != null && outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                call.reject("Не удалось обновить приложение: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }).start();
    }

    private long getVersionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        return info.versionCode;
    }

    private String getCertSha256(PackageInfo info) {
        try {
            Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    sigs = signingInfo.hasMultipleSigners()
                            ? signingInfo.getApkContentsSigners()
                            : signingInfo.getSigningCertificateHistory();
                }
            } else {
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length == 0) {
                return null;
            }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < Math.min(8, digest.length); i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format("%02X", digest[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private boolean isAllowedUrl(String rawUrl) {
        try {
            URL url = new URL(rawUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                return false;
            }
            String host = url.getHost().toLowerCase();
            return ALLOWED_HOSTS.contains(host);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean hasZipSignature(File file) {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] header = new byte[2];
            return fis.read(header) == 2 && header[0] == 0x50 && header[1] == 0x4B;
        } catch (Exception e) {
            return false;
        }
    }
}
