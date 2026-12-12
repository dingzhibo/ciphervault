package io.github.dingzhibo.ciphervault;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 原生 Android 离线防回收定时通知插件（免精确闹钟特殊权限，0 后台常驻耗电）。
 */
@CapacitorPlugin(
    name = "NativeReminder",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class NativeReminderPlugin extends Plugin {

    private static final int ALARM_REQUEST_CODE = 41002;

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        );
    }

    private PendingIntent buildAlarmPendingIntent(int dueCount) {
        Intent intent = new Intent(getContext(), ReminderReceiver.class);
        intent.putExtra(ReminderReceiver.EXTRA_DUE_COUNT, dueCount);
        return PendingIntent.getBroadcast(
            getContext(),
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasNotificationPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (hasNotificationPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put(
            "granted",
            getPermissionState("notifications") == PermissionState.GRANTED ||
                hasNotificationPermission()
        );
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleNextReminder(PluginCall call) {
        Long triggerAt = call.getLong("triggerAtEpochMs", 0L);
        Integer dueCount = call.getInt("dueCount", 1);

        if (triggerAt == null || triggerAt <= System.currentTimeMillis()) {
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            call.resolve(ret);
            return;
        }

        ReminderReceiver.ensureChannel(getContext());
        AlarmManager alarmManager = (AlarmManager) getContext().getSystemService(
            Context.ALARM_SERVICE
        );
        if (alarmManager == null) {
            call.reject("系统不支持定时提醒服务");
            return;
        }

        PendingIntent pendingIntent = buildAlarmPendingIntent(dueCount != null ? dueCount : 1);
        alarmManager.cancel(pendingIntent);
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent);

        JSObject ret = new JSObject();
        ret.put("scheduled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelReminder(PluginCall call) {
        AlarmManager alarmManager = (AlarmManager) getContext().getSystemService(
            Context.ALARM_SERVICE
        );
        if (alarmManager != null) {
            alarmManager.cancel(buildAlarmPendingIntent(1));
        }
        call.resolve();
    }
}
