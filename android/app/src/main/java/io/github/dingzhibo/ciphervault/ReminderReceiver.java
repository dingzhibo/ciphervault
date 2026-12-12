package io.github.dingzhibo.ciphervault;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * 接收 AlarmManager 触发的离线防回收提醒广播。
 * 严格隐私原则：通知栏绝不出现任何具体平台名或账号凭据，仅显示需打卡账号数量。
 */
public class ReminderReceiver extends BroadcastReceiver {

    public static final String CHANNEL_ID = "ciphervault_login_reminders";
    public static final String EXTRA_DUE_COUNT = "dueCount";
    private static final int NOTIFICATION_ID = 41001;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return;
        }

        ensureChannel(context);

        int dueCount = intent != null ? intent.getIntExtra(EXTRA_DUE_COUNT, 1) : 1;
        if (dueCount < 1) dueCount = 1;

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String contentText =
            "你有 " + dueCount + " 个账号已到达登录打卡周期，点击进入查看以防忘密或被回收";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("CipherVault 防回收登录提醒")
            .setContentText(contentText)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(contentText))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
            // 权限被系统收回时安全静默跳过
        }
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "账号防回收登录提醒",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("仅提醒已到登录打卡周期的账号数量，绝不泄露具体平台名");
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }
}
