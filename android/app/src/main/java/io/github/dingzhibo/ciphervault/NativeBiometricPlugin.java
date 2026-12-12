package io.github.dingzhibo.ciphervault;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * CipherVault 原生 Android 硬件级指纹/面容插件。
 * 使用 AndroidKeyStore (TEE/StrongBox) 生成受生物识别强制保护的 AES-256-GCM 密钥，
 * 配合系统原生 BiometricPrompt（纯离线，不经过 Google Play Services），实现 0.1 秒秒弹解锁。
 */
@CapacitorPlugin(name = "NativeBiometric")
public class NativeBiometricPlugin extends Plugin {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String PREFS_NAME = "ciphervault_native_biometric_v1";
    private static final String AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_LENGTH_BITS = 128;

    private String keyAliasForScope(String scope) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(scope.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                hex.append(String.format("%02x", hash[i]));
            }
            return "ciphervault_bio_key_v1_" + hex;
        } catch (Exception e) {
            return "ciphervault_bio_key_v1_" + Math.abs(scope.hashCode());
        }
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private String prefKey(String scope, String field) {
        return keyAliasForScope(scope) + "_" + field;
    }

    private SecretKey generateHardwareKey(String alias) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        if (keyStore.containsAlias(alias)) {
            keyStore.deleteEntry(alias);
        }

        KeyGenerator keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        );

        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }

        keyGenerator.init(builder.build());
        return keyGenerator.generateKey();
    }

    private SecretKey loadHardwareKey(String alias) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        if (!keyStore.containsAlias(alias)) {
            return null;
        }
        return (SecretKey) keyStore.getKey(alias, null);
    }

    private void wipeScopeInternal(String scope) {
        String alias = keyAliasForScope(scope);
        getPrefs()
            .edit()
            .remove(prefKey(scope, "iv"))
            .remove(prefKey(scope, "ct"))
            .remove(prefKey(scope, "createdAt"))
            .apply();
        try {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (keyStore.containsAlias(alias)) {
                keyStore.deleteEntry(alias);
            }
        } catch (Exception ignored) {
            // 清理失败不阻断上层流程
        }
    }

    private BiometricPrompt.PromptInfo buildPromptInfo(String title, String subtitle) {
        return new BiometricPrompt.PromptInfo.Builder()
            .setTitle(title != null && !title.isEmpty() ? title : "验证指纹 / 面容")
            .setSubtitle(
                subtitle != null && !subtitle.isEmpty()
                    ? subtitle
                    : "使用手机安全芯片离线解锁 CipherVault"
            )
            .setNegativeButtonText("改用密码")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .build();
    }

    private String mapBiometricError(int errorCode, CharSequence errString) {
        if (
            errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
            errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
            errorCode == BiometricPrompt.ERROR_CANCELED
        ) {
            return "已取消指纹 / 面容验证，可重试或改用密码";
        }
        if (
            errorCode == BiometricPrompt.ERROR_LOCKOUT ||
            errorCode == BiometricPrompt.ERROR_LOCKOUT_PERMANENT
        ) {
            return "指纹尝试次数过多，系统已临时锁定生物识别，请改用密码解锁";
        }
        return errString != null && errString.length() > 0
            ? errString.toString()
            : "指纹 / 面容验证失败，请改用密码";
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        BiometricManager biometricManager = BiometricManager.from(getContext());
        int status = biometricManager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        JSObject result = new JSObject();
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        result.put("statusCode", status);
        call.resolve(result);
    }

    @PluginMethod
    public void hasSecret(PluginCall call) {
        String scope = call.getString("scope", "");
        if (scope == null || scope.trim().isEmpty()) {
            call.reject("缺少作用域参数");
            return;
        }
        SharedPreferences prefs = getPrefs();
        String iv = prefs.getString(prefKey(scope, "iv"), null);
        String ct = prefs.getString(prefKey(scope, "ct"), null);
        String createdAt = prefs.getString(prefKey(scope, "createdAt"), null);

        boolean keyExists = false;
        try {
            keyExists = loadHardwareKey(keyAliasForScope(scope)) != null;
        } catch (Exception ignored) {
            keyExists = false;
        }

        boolean exists = iv != null && ct != null && keyExists;
        JSObject result = new JSObject();
        result.put("exists", exists);
        if (exists && createdAt != null) {
            result.put("createdAt", createdAt);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void saveSecret(PluginCall call) {
        String scope = call.getString("scope", "");
        String secret = call.getString("secret", "");
        String title = call.getString("title", "开启指纹 / 面容一键解锁");
        String subtitle = call.getString("subtitle", "验证一次指纹以在手机安全芯片内加密保存密钥");

        if (scope == null || scope.trim().isEmpty() || secret == null || secret.isEmpty()) {
            call.reject("缺少必要的加密参数");
            return;
        }

        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("无法获取当前应用界面上下文");
            return;
        }

        final String alias = keyAliasForScope(scope);
        final Cipher cipher;
        try {
            SecretKey hardwareKey = generateHardwareKey(alias);
            cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, hardwareKey);
        } catch (Exception e) {
            call.reject("初始化手机安全芯片密钥失败：" + e.getMessage());
            return;
        }

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(
                        @NonNull BiometricPrompt.AuthenticationResult result
                    ) {
                        try {
                            BiometricPrompt.CryptoObject cryptoObj = result.getCryptoObject();
                            Cipher unlockedCipher = cryptoObj != null ? cryptoObj.getCipher() : null;
                            if (unlockedCipher == null) {
                                call.reject("未获取到硬件解锁加密对象");
                                return;
                            }
                            byte[] encryptedBytes = unlockedCipher.doFinal(
                                secret.getBytes(StandardCharsets.UTF_8)
                            );
                            byte[] ivBytes = unlockedCipher.getIV();
                            String createdAt = Instant.now().toString();

                            getPrefs()
                                .edit()
                                .putString(
                                    prefKey(scope, "iv"),
                                    Base64.encodeToString(ivBytes, Base64.NO_WRAP)
                                )
                                .putString(
                                    prefKey(scope, "ct"),
                                    Base64.encodeToString(encryptedBytes, Base64.NO_WRAP)
                                )
                                .putString(prefKey(scope, "createdAt"), createdAt)
                                .apply();

                            JSObject ret = new JSObject();
                            ret.put("createdAt", createdAt);
                            call.resolve(ret);
                        } catch (Exception e) {
                            wipeScopeInternal(scope);
                            call.reject("硬件芯片加密封装失败：" + e.getMessage());
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        wipeScopeInternal(scope);
                        call.reject(mapBiometricError(errorCode, errString));
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // 单次指纹不匹配由系统弹窗提示重试，不立即 reject
                    }
                }
            );

            prompt.authenticate(
                buildPromptInfo(title, subtitle),
                new BiometricPrompt.CryptoObject(cipher)
            );
        });
    }

    @PluginMethod
    public void getSecret(PluginCall call) {
        String scope = call.getString("scope", "");
        String title = call.getString("title", "解锁 CipherVault");
        String subtitle = call.getString("subtitle", "验证指纹 / 面容以极速解开保险箱");

        if (scope == null || scope.trim().isEmpty()) {
            call.reject("缺少作用域参数");
            return;
        }

        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("无法获取当前应用界面上下文");
            return;
        }

        SharedPreferences prefs = getPrefs();
        String ivBase64 = prefs.getString(prefKey(scope, "iv"), null);
        String ctBase64 = prefs.getString(prefKey(scope, "ct"), null);
        if (ivBase64 == null || ctBase64 == null) {
            call.reject("本机尚未绑定指纹解锁，请先用主密码进入并在设置中开启");
            return;
        }

        final byte[] encryptedBytes;
        final Cipher cipher;
        try {
            byte[] ivBytes = Base64.decode(ivBase64, Base64.NO_WRAP);
            encryptedBytes = Base64.decode(ctBase64, Base64.NO_WRAP);
            SecretKey hardwareKey = loadHardwareKey(keyAliasForScope(scope));
            if (hardwareKey == null) {
                wipeScopeInternal(scope);
                call.reject("手机硬件密钥不存在或已失效，请用主密码进入后重新开启指纹");
                return;
            }
            cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, hardwareKey, new GCMParameterSpec(GCM_TAG_LENGTH_BITS, ivBytes));
        } catch (KeyPermanentlyInvalidatedException e) {
            wipeScopeInternal(scope);
            call.reject("检测到手机系统指纹已变更，旧硬件密钥已自动失效，请用主密码进入后重新绑定");
            return;
        } catch (Exception e) {
            call.reject("准备硬件解密失败：" + e.getMessage());
            return;
        }

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(
                        @NonNull BiometricPrompt.AuthenticationResult result
                    ) {
                        try {
                            BiometricPrompt.CryptoObject cryptoObj = result.getCryptoObject();
                            Cipher unlockedCipher = cryptoObj != null ? cryptoObj.getCipher() : null;
                            if (unlockedCipher == null) {
                                call.reject("未获取到硬件解锁解密对象");
                                return;
                            }
                            byte[] plainBytes = unlockedCipher.doFinal(encryptedBytes);
                            JSObject ret = new JSObject();
                            ret.put("secret", new String(plainBytes, StandardCharsets.UTF_8));
                            call.resolve(ret);
                        } catch (Exception e) {
                            call.reject("硬件解密失败，请改用主密码解锁");
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        call.reject(mapBiometricError(errorCode, errString));
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // 单次指纹不匹配由系统弹窗提示重试
                    }
                }
            );

            prompt.authenticate(
                buildPromptInfo(title, subtitle),
                new BiometricPrompt.CryptoObject(cipher)
            );
        });
    }

    @PluginMethod
    public void deleteSecret(PluginCall call) {
        String scope = call.getString("scope", "");
        if (scope != null && !scope.trim().isEmpty()) {
            wipeScopeInternal(scope);
        }
        call.resolve();
    }
}
